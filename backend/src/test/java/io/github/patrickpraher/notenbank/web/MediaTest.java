package io.github.patrickpraher.notenbank.web;

import io.github.patrickpraher.notenbank.metadata.SheetPdf;
import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Map;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.assertArrayEquals;

@QuarkusTest
class MediaTest {

    /** An "MP3": ID3 header followed by bytes; enough for the type detection. */
    static byte[] mp3(int size, int seed) {
        byte[] b = new byte[size];
        byte[] head = "ID3\u0004\0\0\0\0\0\0".getBytes(StandardCharsets.ISO_8859_1);
        System.arraycopy(head, 0, b, 0, head.length);
        for (int i = head.length; i < size; i++) b[i] = (byte) (i * 31 + seed);
        return b;
    }

    private static String newPiece(String title) {
        return given().contentType(ContentType.JSON).body(Map.of("title", title, "type", "SHEET"))
                .post("/api/v1/pieces").then().statusCode(201).extract().path("id");
    }

    @Test
    void recordingsCanBeUploadedStreamedAndRemoved() {
        String piece = newPiece("Mit Aufnahme");
        byte[] audio = mp3(5000, 1);
        String id = given().multiPart("file", "Probe 3.mp3", audio, "audio/mpeg")
                .post("/api/v1/pieces/" + piece + "/media").then().statusCode(201)
                .body("kind", is("AUDIO")).body("title", is("Probe 3")).body("mimeType", is("audio/mpeg")).body("size", is(5000))
                .extract().path("id");
        given().multiPart("file", "x.mp3", audio, "audio/mpeg").multiPart("title", "Konzertmitschnitt")
                .post("/api/v1/pieces/" + piece + "/media").then().statusCode(201).body("title", is("Konzertmitschnitt"));

        byte[] whole = given().get("/api/v1/pieces/" + piece + "/media/" + id + "/content").then().statusCode(200)
                .contentType("audio/mpeg").header("Accept-Ranges", "bytes").extract().asByteArray();
        assertArrayEquals(audio, whole);
        byte[] part = given().header("Range", "bytes=100-199").get("/api/v1/pieces/" + piece + "/media/" + id + "/content")
                .then().statusCode(206).header("Content-Range", "bytes 100-199/5000").extract().asByteArray();
        assertArrayEquals(Arrays.copyOfRange(audio, 100, 200), part);

        given().get("/api/v1/pieces/" + piece + "/media").then().statusCode(200)
                .body("title", contains("Probe 3", "Konzertmitschnitt"));
        given().delete("/api/v1/pieces/" + piece + "/media/" + id).then().statusCode(204);
        given().get("/api/v1/pieces/" + piece + "/media").then().body("title", contains("Konzertmitschnitt"));
        given().get("/api/v1/pieces/" + piece + "/media/" + id + "/content").then().statusCode(404);
        // the content is shared: the other entry still plays
        String other = given().get("/api/v1/pieces/" + piece + "/media").then().extract().path("[0].id");
        given().get("/api/v1/pieces/" + piece + "/media/" + other + "/content").then().statusCode(200);
        given().delete("/api/v1/pieces/" + piece).then().statusCode(204);
        given().get("/api/v1/pieces/" + piece + "/media").then().statusCode(404);
    }

    @Test
    void onlyAudioIsAccepted() throws IOException {
        String piece = newPiece("Kein Audio");
        given().multiPart("file", "noten.mp3", new SheetPdf().bytes(), "audio/mpeg")
                .post("/api/v1/pieces/" + piece + "/media").then().statusCode(415);
        given().multiPart("file", "a.mp3", mp3(100, 2), "audio/mpeg")
                .post("/api/v1/pieces/00000000-0000-0000-0000-000000000000/media").then().statusCode(404);
    }

    @Test
    void youTubeLinks() {
        String piece = newPiece("Mit Video");
        String id = given().contentType(ContentType.JSON).body(Map.of("url", "https://youtu.be/abcDEF123_-?t=42", "title", "Live"))
                .post("/api/v1/pieces/" + piece + "/media/links").then().statusCode(201)
                .body("kind", is("YOUTUBE")).body("videoId", is("abcDEF123_-")).body("start", is(42)).body("title", is("Live"))
                .extract().path("id");
        given().contentType(ContentType.JSON).body(Map.of("url", "https://example.com/video"))
                .post("/api/v1/pieces/" + piece + "/media/links").then().statusCode(400);
        given().contentType(ContentType.JSON).body(Map.of("url", "x".repeat(501)))
                .post("/api/v1/pieces/" + piece + "/media/links").then().statusCode(400);
        given().get("/api/v1/pieces/" + piece + "/media/" + id + "/content").then().statusCode(404);
    }
}
