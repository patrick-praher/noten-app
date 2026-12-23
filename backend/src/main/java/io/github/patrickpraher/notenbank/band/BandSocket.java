package io.github.patrickpraher.notenbank.band;

import io.github.patrickpraher.notenbank.security.CurrentUser;
import io.quarkus.security.identity.SecurityIdentity;
import io.quarkus.websockets.next.CloseReason;
import io.quarkus.websockets.next.OnClose;
import io.quarkus.websockets.next.OnOpen;
import io.quarkus.websockets.next.OnTextMessage;
import io.quarkus.websockets.next.WebSocket;
import io.quarkus.websockets.next.WebSocketConnection;
import jakarta.inject.Inject;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

import java.util.Locale;
import java.util.Optional;
import java.util.UUID;

/**
 * The live part of band mode (#35): {@code /api/v1/band/sessions/{code}/live?role=leader|follower|remote}.
 * Only the session's creator may lead. The server passes on only known, checked fields
 * (protocol: docs/BAND.md).
 */
@WebSocket(path = "/api/v1/band/sessions/{code}/live")
public class BandSocket {

    private static final int MAX_MESSAGE = 4096;

    @Inject
    BandSessions sessions;

    @Inject
    SecurityIdentity identity;

    @Inject
    ObjectMapper json;

    @ConfigProperty(name = "notenbank.auth.enabled")
    boolean authEnabled;

    @OnOpen
    public void open(WebSocketConnection connection) {
        Optional<BandSessions.Session> session = sessions.find(connection.pathParam("code"));
        BandSessions.Role role = role(connection.handshakeRequest().query());
        String user = user();
        if (session.isEmpty() || role == null || user == null) {
            connection.sendText("{\"type\":\"ended\"}").subscribe().with(x -> connection.close(new CloseReason(4404, "unknown session")).subscribe().with(y -> { }, e -> { }), e -> { });
            return;
        }
        if (role == BandSessions.Role.LEADER && !session.get().owner.equals(user)) {
            connection.close(new CloseReason(4403, "only the creator leads")).subscribe().with(y -> { }, e -> { });
            return;
        }
        connection.userData().put(io.quarkus.websockets.next.UserData.TypedKey.forString("code"), session.get().code);
        sessions.join(session.get(), new BandSessions.Member(connection, role));
    }

    @OnTextMessage
    public void message(String text, WebSocketConnection connection) {
        String code = connection.userData().get(io.quarkus.websockets.next.UserData.TypedKey.forString("code"));
        if (code == null || text.length() > MAX_MESSAGE) return;
        Optional<BandSessions.Session> session = sessions.find(code);
        Optional<BandSessions.Member> member = session.map(s -> s.members.get(connection.id()));
        if (member.isEmpty()) return;
        JsonNode msg;
        try {
            msg = json.readTree(text);
        } catch (RuntimeException e) {
            return;
        }
        String type = msg.path("type").asString("");
        if (type.equals("state") && member.get().role() == BandSessions.Role.LEADER) {
            state(msg).ifPresent(s -> sessions.state(session.get(), s));
        } else if (type.equals("turn")) {
            String dir = msg.path("direction").asString("");
            if (dir.equals("next") || dir.equals("prev")) {
                sessions.turn(session.get(), "{\"type\":\"turn\",\"direction\":\"" + dir + "\"}");
            }
        }
    }

    @OnClose
    public void close(WebSocketConnection connection) {
        String code = connection.userData().get(io.quarkus.websockets.next.UserData.TypedKey.forString("code"));
        if (code != null) sessions.find(code).ifPresent(s -> sessions.leave(s, connection.id()));
    }

    /** {type: state, pieceId, title, kind, page, pages} with checked values only. */
    private Optional<String> state(JsonNode msg) {
        ObjectNode out = json.createObjectNode().put("type", "state");
        String pieceId = msg.path("pieceId").asString("");
        try {
            out.put("pieceId", UUID.fromString(pieceId).toString());
        } catch (IllegalArgumentException e) {
            return Optional.empty();
        }
        String title = msg.path("title").asString("");
        out.put("title", title.length() > 300 ? title.substring(0, 300) : title);
        String kind = msg.path("kind").asString("SHEET");
        out.put("kind", kind.equals("CHORD_SHEET") ? "CHORD_SHEET" : "SHEET");
        int page = msg.path("page").asInt(0);
        out.put("page", Math.max(0, Math.min(page, 100_000)));
        if (msg.has("scroll")) out.put("scroll", Math.max(0, Math.min(1, msg.path("scroll").asDouble(0))));
        return Optional.of(json.writeValueAsString(out));
    }

    private static BandSessions.Role role(String query) {
        if (query == null) return null;
        for (String part : query.split("&")) {
            if (part.startsWith("role=")) {
                try {
                    return BandSessions.Role.valueOf(part.substring(5).toUpperCase(Locale.ROOT));
                } catch (IllegalArgumentException e) {
                    return null;
                }
            }
        }
        return null;
    }

    private String user() {
        if (identity.isAnonymous()) return authEnabled ? null : CurrentUser.LOCAL_USER;
        return identity.getPrincipal().getName();
    }
}
