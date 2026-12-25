package io.github.patrickpraher.notenbank.web;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;

@QuarkusTest
class AnnotationsTest {

    private static String piece() {
        return given().contentType(ContentType.JSON).body(Map.of("title", "Annotations " + UUID.randomUUID()))
                .post("/api/v1/pieces").then().statusCode(201).extract().path("id");
    }

    private static Map<String, Object> pen(String id, String layer) {
        return Map.of("id", id, "layer", layer, "kind", "PEN", "color", "#d32f2f", "width", 2.5,
                "points", List.of(100, 120, 0.5, 140, 130, 0.7));
    }

    @Test
    void pagesAndLayersAreSavedPerPage() {
        String id = piece();
        String base = "/api/v1/pieces/" + id + "/annotations";
        given().get(base).then().statusCode(200).body("layers", empty()).body("pages", empty());

        given().contentType(ContentType.JSON).body(List.of(
                        Map.of("id", "l1", "name", "Meine", "visible", true),
                        Map.of("id", "l2", "name", "Dirigent", "visible", false)))
                .put(base + "/layers").then().statusCode(200).body("size()", is(2));
        given().contentType(ContentType.JSON).body(Map.of("page", 2, "items", List.of(
                        pen("a", "l1"),
                        Map.of("id", "b", "layer", "l2", "kind", "STAMP", "x", 300, "y", 400, "width", 30, "text", "ff"))))
                .put(base + "/pages/2").then().statusCode(200).body("items.size()", is(2)).body("updatedAt", notNullValue());
        given().contentType(ContentType.JSON).body(Map.of("page", 0, "items", List.of(pen("c", "l1"))))
                .put(base + "/pages/0").then().statusCode(200);

        given().get(base).then()
                .body("layers.name", contains("Meine", "Dirigent")).body("layers[1].visible", is(false))
                .body("pages.page", contains(0, 2))
                .body("pages[1].items.kind", contains("PEN", "STAMP"))
                .body("pages[1].items[0].points", hasSize(6));

        // removing a layer removes its drawings
        given().contentType(ContentType.JSON).body(List.of(Map.of("id", "l1", "name", "Meine", "visible", true)))
                .put(base + "/layers").then().statusCode(200);
        given().get(base).then().body("pages[1].items.id", contains("a"));

        // no items: the page is gone
        given().contentType(ContentType.JSON).body(Map.of("page", 0, "items", List.of()))
                .put(base + "/pages/0").then().statusCode(200);
        given().get(base).then().body("pages.page", contains(2));

        given().delete("/api/v1/pieces/" + id).then().statusCode(204);
        given().get(base).then().statusCode(404);
    }

    @Test
    void validatesDrawings() {
        String base = "/api/v1/pieces/" + piece() + "/annotations";
        // pen points come in threes
        given().contentType(ContentType.JSON).body(Map.of("page", 1, "items", List.of(Map.of("id", "a", "layer", "l1", "kind", "PEN",
                        "points", List.of(1, 2, 0.5, 3)))))
                .put(base + "/pages/1").then().statusCode(400);
        // text needs a text
        given().contentType(ContentType.JSON).body(Map.of("page", 1, "items", List.of(Map.of("id", "a", "layer", "l1", "kind", "TEXT",
                        "x", 1, "y", 2))))
                .put(base + "/pages/1").then().statusCode(400);
        given().contentType(ContentType.JSON).body(Map.of("page", 1, "items", List.of(Map.of("id", "a", "layer", "l1", "kind", "PEN",
                        "color", "red", "points", List.of(1, 2, 0.5)))))
                .put(base + "/pages/1").then().statusCode(400);
        given().contentType(ContentType.JSON).body(Map.of("page", 3, "items", List.of()))
                .put(base + "/pages/1").then().statusCode(400);
        given().contentType(ContentType.JSON).body(List.of(
                        Map.of("id", "l1", "name", "A", "visible", true), Map.of("id", "l1", "name", "B", "visible", true)))
                .put(base + "/layers").then().statusCode(400);
        given().contentType(ContentType.JSON).body(Map.of("page", 1, "items", List.of()))
                .put("/api/v1/pieces/" + UUID.randomUUID() + "/annotations/pages/1").then().statusCode(404);
    }
}
