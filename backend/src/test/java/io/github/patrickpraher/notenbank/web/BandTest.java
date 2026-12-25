package io.github.patrickpraher.notenbank.web;

import io.quarkus.test.common.http.TestHTTPResource;
import io.quarkus.test.junit.QuarkusTest;
import io.vertx.core.Vertx;
import io.vertx.core.http.WebSocket;
import io.vertx.core.http.WebSocketClient;
import jakarta.inject.Inject;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;

@QuarkusTest
class BandTest {

    private static final ObjectMapper JSON = new ObjectMapper();

    @Inject
    Vertx vertx;

    @TestHTTPResource("/")
    URI base;

    private final List<WebSocket> open = new ArrayList<>();
    private WebSocketClient client;

    record Peer(WebSocket ws, BlockingQueue<JsonNode> inbox) {
        JsonNode next(String type) throws InterruptedException {
            while (true) {
                JsonNode m = inbox.poll(5, TimeUnit.SECONDS);
                assertNotNull(m, "no '" + type + "' message");
                if (m.path("type").asString().equals(type)) return m;
            }
        }

        void send(String json) {
            ws.writeTextMessage(json);
        }
    }

    private Peer connect(String code, String role) throws Exception {
        if (client == null) client = vertx.createWebSocketClient();
        BlockingQueue<JsonNode> inbox = new LinkedBlockingQueue<>();
        // The handler is set in the connect callback, on the event loop, so a message the server sends
        // right after the handshake is not lost before the test thread gets the socket.
        WebSocket ws = client.connect(base.getPort(), base.getHost(), "/api/v1/band/sessions/" + code + "/live?role=" + role)
                .onSuccess(s -> s.textMessageHandler(t -> inbox.add(JSON.readTree(t))))
                .toCompletionStage().toCompletableFuture().get(5, TimeUnit.SECONDS);
        open.add(ws);
        return new Peer(ws, inbox);
    }

    @AfterEach
    void closeAll() {
        open.forEach(ws -> ws.close());
        if (client != null) client.close();
    }

    @Test
    void followersSeeTheLeadersPageAndPhonesTurnIt() throws Exception {
        String code = given().post("/api/v1/band/sessions").then().statusCode(201)
                .body("code", matchesPattern("[A-HJKMNP-Z2-9]{6}")).body("mine", is(true)).extract().path("code");
        given().get("/api/v1/band/sessions/" + code.toLowerCase()).then().statusCode(200).body("leaderOnline", is(false));

        Peer leader = connect(code, "leader");
        assertTrue(leader.next("members").path("leaderOnline").asBoolean());
        String piece = UUID.randomUUID().toString();
        leader.send("{\"type\":\"state\",\"pieceId\":\"" + piece + "\",\"title\":\"Marsch\",\"page\":2,\"secret\":\"x\"}");

        Peer follower = connect(code, "follower");
        JsonNode late = follower.next("state"); // who joins later gets the current page
        assertEquals(piece, late.path("pieceId").asString());
        assertEquals(2, late.path("page").asInt());
        assertFalse(late.has("secret"), "only known fields are passed on");
        assertEquals(1, leader.next("members").path("followers").asInt());

        long sent = System.nanoTime();
        leader.send("{\"type\":\"state\",\"pieceId\":\"" + piece + "\",\"title\":\"Marsch\",\"page\":3}");
        while (follower.next("state").path("page").asInt() != 3) {
            // page 2 may come twice when the follower joined while the first state was on its way
        }
        assertTrue((System.nanoTime() - sent) / 1_000_000 < 300, "page turn reaches followers within 300 ms");

        Peer phone = connect(code, "remote");
        phone.send("{\"type\":\"turn\",\"direction\":\"next\"}");
        assertEquals("next", leader.next("turn").path("direction").asString());
        // followers cannot lead
        follower.send("{\"type\":\"state\",\"pieceId\":\"" + UUID.randomUUID() + "\",\"page\":9}");
        phone.send("{\"type\":\"turn\",\"direction\":\"prev\"}");
        assertEquals("prev", leader.next("turn").path("direction").asString());
        assertNull(phone.inbox().stream().filter(m -> m.path("page").asInt() == 9).findAny().orElse(null));

        given().get("/api/v1/band/sessions/" + code).then().body("followers", is(1)).body("remotes", is(1));
        given().delete("/api/v1/band/sessions/" + code).then().statusCode(204);
        follower.next("ended");
        given().get("/api/v1/band/sessions/" + code).then().statusCode(404);
    }

    @Test
    void unknownSessionsAndRoles() throws Exception {
        Peer p = connect("ZZZZZZ", "follower");
        p.next("ended");
        given().get("/api/v1/band/sessions/ZZZZZZ").then().statusCode(404);
        given().get("/api/v1/band/sessions/bad").then().statusCode(400);
        given().delete("/api/v1/band/sessions/ZZZZZZ").then().statusCode(404);
    }
}
