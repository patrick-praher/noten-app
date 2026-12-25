package io.github.patrickpraher.notenbank.web;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import org.junit.jupiter.api.Test;

import java.util.Map;
import java.util.UUID;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;

@QuarkusTest
class SettingsTest {

    private static String piece() {
        return given().contentType(ContentType.JSON).body(Map.of("title", "Settings " + UUID.randomUUID()))
                .post("/api/v1/pieces").then().statusCode(201).extract().path("id");
    }

    @Test
    void pieceSettingsAreEmptyUntilSavedThenReplaced() {
        String id = piece();
        given().get("/api/v1/pieces/" + id + "/settings").then().statusCode(200)
                .body("transpose", nullValue()).body("updatedAt", nullValue());

        given().contentType(ContentType.JSON).body(Map.ofEntries(Map.entry("transpose", -2), Map.entry("capo", 3),
                        Map.entry("accidentals", "flat"), Map.entry("strum", ""), Map.entry("lastPage", 4), Map.entry("displayMode", "double"),
                        Map.entry("fontSize", 1.5), Map.entry("scrollDuration", 210), Map.entry("halfPage", true), Map.entry("simplify", true),
                        Map.entry("crop", Map.of("top", 0.05, "right", 0.1, "bottom", 0, "left", 0.1))))
                .put("/api/v1/pieces/" + id + "/settings").then().statusCode(200)
                .body("updatedAt", notNullValue());
        given().get("/api/v1/pieces/" + id + "/settings").then()
                .body("transpose", is(-2)).body("capo", is(3)).body("accidentals", is("flat"))
                .body("strum", is("")).body("lastPage", is(4)).body("displayMode", is("double"))
                .body("fontSize", is(1.5f))
                .body("scrollDuration", is(210)).body("halfPage", is(true)).body("simplify", is(true))
                .body("crop.top", is(0.05f)).body("crop.right", is(0.1f)).body("crop.bottom", is(0f));

        // PUT replaces: what is missing goes back to the default
        given().contentType(ContentType.JSON).body(Map.of("lastPage", 7))
                .put("/api/v1/pieces/" + id + "/settings").then().statusCode(200)
                .body("lastPage", is(7)).body("transpose", nullValue()).body("strum", nullValue());

        // deleting the piece deletes its settings with it
        given().delete("/api/v1/pieces/" + id).then().statusCode(204);
        given().get("/api/v1/pieces/" + id + "/settings").then().statusCode(404);
    }

    @Test
    void validatesValues() {
        String id = piece();
        given().contentType(ContentType.JSON).body(Map.of("transpose", 12))
                .put("/api/v1/pieces/" + id + "/settings").then().statusCode(400);
        given().contentType(ContentType.JSON).body(Map.of("displayMode", "sideways"))
                .put("/api/v1/pieces/" + id + "/settings").then().statusCode(400);
        given().contentType(ContentType.JSON).body(Map.of("crop", Map.of("top", 0.5, "right", 0, "bottom", 0, "left", 0)))
                .put("/api/v1/pieces/" + id + "/settings").then().statusCode(400);
        given().contentType(ContentType.JSON).body(Map.of())
                .put("/api/v1/pieces/" + UUID.randomUUID() + "/settings").then().statusCode(404);
    }

    @Test
    void rotationBrightnessAndContrast() {
        String id = piece();
        given().contentType(ContentType.JSON).body(Map.of(
                        "rotations", java.util.List.of(Map.of("page", 3, "angle", 90), Map.of("page", 0, "angle", 180),
                                Map.of("page", 3, "angle", 270)),
                        "brightness", 1.2, "contrast", 1.5))
                .put("/api/v1/pieces/" + id + "/settings").then().statusCode(200)
                // one entry per page, the last one wins, sorted by page
                .body("rotations.page", contains(0, 3)).body("rotations.angle", contains(180, 270));
        given().get("/api/v1/pieces/" + id + "/settings").then()
                .body("rotations.angle", contains(180, 270)).body("brightness", is(1.2f)).body("contrast", is(1.5f));

        given().contentType(ContentType.JSON).body(Map.of("rotations", java.util.List.of(Map.of("page", 0, "angle", 135))))
                .put("/api/v1/pieces/" + id + "/settings").then().statusCode(400);
        given().contentType(ContentType.JSON).body(Map.of("brightness", 3))
                .put("/api/v1/pieces/" + id + "/settings").then().statusCode(400);
        given().contentType(ContentType.JSON).body(Map.of("contrast", 0.1))
                .put("/api/v1/pieces/" + id + "/settings").then().statusCode(400);
    }

    @Test
    void bookmarksAndJumpMarks() {
        String id = piece();
        Map<String, Object> link = Map.of("page", 2, "x", 0.9, "y", 0.85, "targetPage", 0, "targetY", 0.3, "label", "D.S.");
        given().contentType(ContentType.JSON).body(Map.of(
                        "bookmarks", java.util.List.of(Map.of("name", "Trio", "page", 3), Map.of("name", "Coda", "page", 5)),
                        "links", java.util.List.of(link)))
                .put("/api/v1/pieces/" + id + "/settings").then().statusCode(200);
        given().get("/api/v1/pieces/" + id + "/settings").then()
                .body("bookmarks.name", contains("Trio", "Coda")).body("bookmarks[1].page", is(5))
                .body("links[0].label", is("D.S.")).body("links[0].targetY", is(0.3f)).body("links[0].page", is(2));

        given().contentType(ContentType.JSON).body(Map.of("links", java.util.List.of(Map.of("page", 0, "x", 2, "y", 0, "targetPage", 0, "targetY", 0))))
                .put("/api/v1/pieces/" + id + "/settings").then().statusCode(400);
        given().contentType(ContentType.JSON).body(Map.of("bookmarks", java.util.List.of(Map.of("name", "", "page", 0))))
                .put("/api/v1/pieces/" + id + "/settings").then().statusCode(400);
    }

    @Test
    void preferences() {
        given().contentType(ContentType.JSON).body(Map.of("displayMode", "width", "autoFullscreen", false,
                        "chordFontSize", 1.35, "chordColumns", 2, "diagrams", "piano", "largeDiagrams", true, "nightMode", true, "leftHanded", true, "easyF", false))
                .put("/api/v1/me/preferences").then().statusCode(200).body("updatedAt", notNullValue());
        given().get("/api/v1/me/preferences").then().statusCode(200)
                .body("displayMode", is("width")).body("autoFullscreen", is(false)).body("chordColumns", is(2))
                .body("diagrams", is("piano")).body("largeDiagrams", is(true)).body("nightMode", is(true)).body("leftHanded", is(true)).body("easyF", is(false));
        given().contentType(ContentType.JSON).body(Map.of("chordColumns", 3))
                .put("/api/v1/me/preferences").then().statusCode(400);
    }
}
