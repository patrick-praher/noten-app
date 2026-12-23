package io.github.patrickpraher.notenbank.band;

import io.github.patrickpraher.notenbank.api.model.BandSession;
import io.quarkus.websockets.next.WebSocketConnection;
import jakarta.enterprise.context.ApplicationScoped;
import org.jboss.logging.Logger;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Live band sessions (#35), in memory: they last as long as people play together and do not
 * survive a restart (the app then simply shows "Session beendet").
 */
@ApplicationScoped
public class BandSessions {

    private static final Logger LOG = Logger.getLogger(BandSessions.class);
    /** no 0/O, 1/I/L: codes are read aloud and typed on phones */
    private static final String ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    private static final Duration IDLE = Duration.ofHours(12);
    private final SecureRandom random = new SecureRandom();
    private final Map<String, Session> sessions = new ConcurrentHashMap<>();

    public enum Role { LEADER, FOLLOWER, REMOTE }

    public record Member(WebSocketConnection connection, Role role) { }

    public static final class Session {
        public final String code;
        public final String owner;
        final Map<String, Member> members = new ConcurrentHashMap<>();
        volatile String state;
        volatile Instant lastSeen = Instant.now();

        Session(String code, String owner) {
            this.code = code;
            this.owner = owner;
        }

        long count(Role role) {
            return members.values().stream().filter(m -> m.role() == role).count();
        }
    }

    /** A new session for this user; an earlier one of theirs ends (one band at a time). */
    public Session create(String owner) {
        sweep();
        sessions.values().stream().filter(s -> s.owner.equals(owner)).map(s -> s.code).toList().forEach(this::end);
        while (true) {
            StringBuilder code = new StringBuilder();
            for (int i = 0; i < 6; i++) code.append(ALPHABET.charAt(random.nextInt(ALPHABET.length())));
            Session s = new Session(code.toString(), owner);
            if (sessions.putIfAbsent(s.code, s) == null) return s;
        }
    }

    public Optional<Session> find(String code) {
        return code == null ? Optional.empty() : Optional.ofNullable(sessions.get(code.toUpperCase(Locale.ROOT)));
    }

    public BandSession toApi(Session s, String caller) {
        return new BandSession().code(s.code).mine(s.owner.equals(caller)).leaderOnline(s.count(Role.LEADER) > 0)
                .followers((int) s.count(Role.FOLLOWER)).remotes((int) s.count(Role.REMOTE));
    }

    /** Ends the session: everybody hears "ended" and is disconnected. */
    public void end(String code) {
        Session s = sessions.remove(code);
        if (s == null) return;
        for (Member m : s.members.values()) {
            send(m, "{\"type\":\"ended\"}");
            m.connection().close().subscribe().with(x -> { }, e -> { });
        }
        s.members.clear();
    }

    void join(Session s, Member m) {
        s.members.put(m.connection().id(), m);
        s.lastSeen = Instant.now();
        if (m.role() != Role.LEADER && s.state != null) send(m, s.state);
        announce(s);
    }

    void leave(Session s, String connectionId) {
        if (s.members.remove(connectionId) != null) announce(s);
        s.lastSeen = Instant.now();
    }

    /** The leader's position, kept for people who join later. */
    void state(Session s, String json) {
        s.state = json;
        s.lastSeen = Instant.now();
        s.members.values().stream().filter(m -> m.role() != Role.LEADER).forEach(m -> send(m, json));
    }

    /** A page turn from a phone or follower goes to the leader's tablets. */
    void turn(Session s, String json) {
        s.lastSeen = Instant.now();
        s.members.values().stream().filter(m -> m.role() == Role.LEADER).forEach(m -> send(m, json));
    }

    private void announce(Session s) {
        String json = "{\"type\":\"members\",\"leaderOnline\":" + (s.count(Role.LEADER) > 0)
                + ",\"followers\":" + s.count(Role.FOLLOWER) + ",\"remotes\":" + s.count(Role.REMOTE) + "}";
        s.members.values().forEach(m -> send(m, json));
    }

    private static void send(Member m, String json) {
        if (m.connection().isOpen()) {
            m.connection().sendText(json).subscribe().with(x -> { }, e -> LOG.debugf("band: send failed: %s", e.getMessage()));
        }
    }

    /** Sessions nobody used for a long time. */
    private void sweep() {
        Instant limit = Instant.now().minus(IDLE);
        sessions.values().stream().filter(s -> s.members.isEmpty() && s.lastSeen.isBefore(limit))
                .map(s -> s.code).toList().forEach(sessions::remove);
    }
}
