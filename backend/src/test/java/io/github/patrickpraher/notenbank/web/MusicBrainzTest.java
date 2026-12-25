package io.github.patrickpraher.notenbank.web;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

@QuarkusTest
class MusicBrainzTest {

    private static String piece(String title, List<String> artists) {
        return given().contentType(ContentType.JSON).body(Map.of("title", title, "artists", artists))
                .post("/api/v1/pieces").then().statusCode(201).extract().path("id");
    }

    @Test
    void searchesWithTitleAndArtistOfThePiece() {
        String id = piece("Abendlicht", List.of("Greta Hoffmann"));
        given().get("/api/v1/pieces/" + id + "/musicbrainz").then().statusCode(200)
                .body("size()", is(3))
                // the original before the compilation with the same score
                .body("[0].recordingId", is(FakeMusicBrainz.RECORDING))
                .body("[1].release", is("Best of"))
                .body("[0].artists", contains("Greta Hoffmann"))
                .body("[0].year", is(1987)).body("[0].release", is("Lieder am See"))
                .body("[0].lengthSeconds", is(201)).body("[0].score", is(100))
                .body("[2].disambiguation", is("live"));
        assertTrue(FakeMusicBrainz.REQUESTS.contains("search recording:\"Abendlicht\" AND artist:\"Greta Hoffmann\""),
                FakeMusicBrainz.REQUESTS.toString());
        assertTrue(FakeMusicBrainz.userAgent.startsWith("Notenbank/"), FakeMusicBrainz.userAgent);

        // answers are cached: the same search does not ask again
        long before = FakeMusicBrainz.REQUESTS.size();
        given().get("/api/v1/pieces/" + id + "/musicbrainz").then().statusCode(200);
        assertEquals(before, FakeMusicBrainz.REQUESTS.size());

        // own words, quotes escaped
        given().queryParam("title", "Nothing \"here\"").get("/api/v1/pieces/" + id + "/musicbrainz").then()
                .statusCode(200).body("size()", is(0));
    }

    @Test
    void pickedRecordingBecomesSuggestions() {
        String id = piece("abendlicht", List.of());
        int version = given().get("/api/v1/pieces/" + id).then().extract().path("version");
        given().post("/api/v1/pieces/" + id + "/musicbrainz/" + FakeMusicBrainz.RECORDING).then().statusCode(200)
                .body("findAll { it.source == 'MUSICBRAINZ' }.field",
                        hasItems("TITLE", "ARTIST", "YEAR", "COMPOSER", "LYRICIST", "GENRE", "TAG"))
                .body("findAll { it.source == 'MUSICBRAINZ' }.status", everyItem(is("PENDING")))
                .body("find { it.field == 'YEAR' }.value", is("1987"))
                .body("find { it.field == 'LYRICIST' }.value", is("Paul Seidl"))
                .body("findAll { it.field == 'GENRE' }.value", containsInAnyOrder("folk", "chanson"))
                // a tag that is also a genre, or has no votes, is left out
                .body("findAll { it.field == 'TAG' }.value", contains("evening"));
        given().get("/api/v1/pieces/" + id).then().body("musicBrainzId", is(FakeMusicBrainz.RECORDING))
                .body("artists", empty()) // nothing is applied without the user
                .body("version", is(version)); // the open editor can still save

        // accepting works as for extracted suggestions
        String year = given().get("/api/v1/pieces/" + id + "/metadata-suggestions").then().extract()
                .path("find { it.field == 'YEAR' }.id");
        given().post("/api/v1/pieces/" + id + "/metadata-suggestions/" + year + "/accept").then().statusCode(200)
                .body("year", is(1987));

        // picking again keeps decisions and adds nothing twice
        given().post("/api/v1/pieces/" + id + "/musicbrainz/" + FakeMusicBrainz.RECORDING).then().statusCode(200)
                .body("findAll { it.field == 'YEAR' }.size()", is(1))
                .body("find { it.field == 'YEAR' }.status", is("ACCEPTED"));
    }

    @Test
    void unknownPiecesAndRecordings() {
        given().get("/api/v1/pieces/" + UUID.randomUUID() + "/musicbrainz").then().statusCode(404);
        String id = piece("Abendlicht", List.of());
        given().post("/api/v1/pieces/" + id + "/musicbrainz/" + UUID.randomUUID()).then().statusCode(404);
        given().post("/api/v1/pieces/" + id + "/musicbrainz/not-a-uuid").then().statusCode(404);
    }
}
