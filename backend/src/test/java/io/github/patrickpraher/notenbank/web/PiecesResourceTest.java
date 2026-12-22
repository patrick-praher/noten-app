package io.github.patrickpraher.notenbank.web;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import org.junit.jupiter.api.Test;

import java.util.Map;
import java.util.List;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;

@QuarkusTest
class PiecesResourceTest {

    static String create(Map<String, Object> body) {
        return given().contentType(ContentType.JSON).body(body)
                .when().post("/api/v1/pieces")
                .then().statusCode(201).extract().path("id");
    }

    @Test
    void createReadUpdateDelete() {
        String id = create(Map.of(
                "title", "  Hallelujah ",
                "type", "CHORD_SHEET",
                "artists", List.of("Leonard Cohen", "leonard cohen", " "),
                "genres", List.of("Folk"),
                "instruments", List.of("GUITAR", "VOICE"),
                "year", 1984, "key", "C"));

        given().when().get("/api/v1/pieces/" + id)
                .then().statusCode(200)
                .body("title", is("Hallelujah"))
                .body("artists", contains("Leonard Cohen"))
                .body("genres", contains("Folk"))
                .body("instruments", contains("GUITAR", "VOICE"))
                .body("version", is(0))
                .body("files", empty())
                .body("createdAt", notNullValue());

        given().contentType(ContentType.JSON).header("If-Match", "\"0\"")
                .body(Map.of("title", "Hallelujah", "artists", List.of("Jeff Buckley"), "year", 1994))
                .when().put("/api/v1/pieces/" + id)
                .then().statusCode(200)
                .body("artists", contains("Jeff Buckley"))
                .body("year", is(1994))
                .body("type", is("CHORD_SHEET"))
                .body("version", is(1));

        // stale version → 409 problem
        given().contentType(ContentType.JSON).header("If-Match", "\"0\"")
                .body(Map.of("title", "Other"))
                .when().put("/api/v1/pieces/" + id)
                .then().statusCode(409)
                .contentType("application/problem+json")
                .body("status", is(409));

        given().when().delete("/api/v1/pieces/" + id).then().statusCode(204);
        given().when().get("/api/v1/pieces/" + id)
                .then().statusCode(404).contentType("application/problem+json");
    }

    @Test
    void validationErrorsAreProblems() {
        given().contentType(ContentType.JSON).body(Map.of("title", "", "year", 99, "key", "H"))
                .when().post("/api/v1/pieces")
                .then().statusCode(400)
                .contentType("application/problem+json")
                .body("violations.field", hasItems("title", "year", "key"));
    }

    @Test
    void updateWithoutIfMatchIsRejected() {
        String id = create(Map.of("title", "No version"));
        given().contentType(ContentType.JSON).body(Map.of("title", "x"))
                .when().put("/api/v1/pieces/" + id)
                .then().statusCode(400);
    }

    @Test
    void unknownPieceIs404() {
        given().when().get("/api/v1/pieces/00000000-0000-0000-0000-000000000000").then().statusCode(404);
    }

    @Test
    void withoutLoginEverythingBelongsToTheLocalUser() {
        given().when().get("/api/v1/me").then().statusCode(200)
                .body("id", is("local"))
                .body("authEnabled", is(false))
                .body("unclaimedPieces", is(0));
    }

    @Test
    void contractIsServed() {
        given().when().get("/q/openapi")
                .then().statusCode(200)
                .body(containsString("Notenbank API"))
                .body(containsString("importFiles"));
    }
}
