package io.github.patrickpraher.notenbank.web;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.is;

@QuarkusTest
class BulkUpdateTest {

    private static String create(Map<String, Object> body) {
        return given().contentType(ContentType.JSON).body(body).post("/api/v1/pieces").then().statusCode(201).extract().path("id");
    }

    @Test
    void addsAndRemovesOnAllPieces() {
        String a = create(Map.of("title", "Bulk A", "genres", List.of("Pop"), "tags", List.of("Alt", "Probe")));
        String b = create(Map.of("title", "Bulk B", "genres", List.of("jazz"), "artists", List.of("Eva Koch")));

        given().contentType(ContentType.JSON).body(Map.of(
                        "pieceIds", List.of(a, b, a),
                        "addGenres", List.of("Jazz"),
                        "addTags", List.of("Hochzeit"), "removeTags", List.of("alt"),
                        "addArtists", List.of("Eva Koch"),
                        "addInstruments", List.of("PIANO")))
                .post("/api/v1/pieces/bulk-update").then().statusCode(200).body("updated", is(2));

        given().get("/api/v1/pieces/" + a).then()
                .body("genres", contains("Pop", "Jazz"))
                .body("tags", contains("Probe", "Hochzeit"))
                .body("artists", contains("Eva Koch"))
                .body("instruments", contains("PIANO"));
        // existing values are matched case-insensitively and kept as written
        given().get("/api/v1/pieces/" + b).then()
                .body("genres", contains("jazz"))
                .body("artists", contains("Eva Koch"))
                .body("tags", contains("Hochzeit"));

        // nothing left to change
        given().contentType(ContentType.JSON).body(Map.of("pieceIds", List.of(a, b), "addGenres", List.of("JAZZ")))
                .post("/api/v1/pieces/bulk-update").then().statusCode(200).body("updated", is(0));

        given().contentType(ContentType.JSON).body(Map.of("pieceIds", List.of(a), "removeArtists", List.of("eva koch"),
                        "removeInstruments", List.of("PIANO"), "addComposers", List.of("Anna Bauer", "Ben Wolf")))
                .post("/api/v1/pieces/bulk-update").then().statusCode(200).body("updated", is(1));
        given().get("/api/v1/pieces/" + a).then().body("artists", is(List.of())).body("instruments", is(List.of()))
                .body("composers", containsInAnyOrder("Anna Bauer", "Ben Wolf"));
    }

    @Test
    void allOrNothing() {
        String a = create(Map.of("title", "Bulk C"));
        given().contentType(ContentType.JSON).body(Map.of("pieceIds", List.of(a, UUID.randomUUID().toString()),
                        "addTags", List.of("X")))
                .post("/api/v1/pieces/bulk-update").then().statusCode(404);
        given().get("/api/v1/pieces/" + a).then().body("tags", is(List.of()));

        given().contentType(ContentType.JSON).body(Map.of("pieceIds", List.of())).post("/api/v1/pieces/bulk-update")
                .then().statusCode(400);
    }
}
