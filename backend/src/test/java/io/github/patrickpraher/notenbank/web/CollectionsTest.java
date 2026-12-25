package io.github.patrickpraher.notenbank.web;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import org.junit.jupiter.api.Test;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;

/** Favourites, recently played and saved searches (#36). */
@QuarkusTest
class CollectionsTest {

    /** A word only the pieces of one test contain, so they can be searched apart from the others. */
    private static String word() {
        return "zq" + ThreadLocalRandom.current().nextInt(1_000_000, 9_999_999);
    }

    private static String piece(String title) {
        return given().contentType(ContentType.JSON).body(Map.of("title", title))
                .post("/api/v1/pieces").then().statusCode(201).extract().path("id");
    }

    @Test
    void favouritesDoNotChangeTheVersion() {
        String w = word();
        String a = piece("Alpha " + w);
        piece("Beta " + w);
        int version = given().get("/api/v1/pieces/" + a).then().extract().path("version");

        given().put("/api/v1/pieces/" + a + "/favourite").then().statusCode(204);
        given().get("/api/v1/pieces/" + a).then().body("favourite", is(true)).body("version", is(version));
        given().queryParam("q", w).queryParam("favourite", true).get("/api/v1/pieces").then()
                .body("totalItems", is(1)).body("items[0].id", is(a)).body("items[0].favourite", is(true));
        given().queryParam("q", w).get("/api/v1/pieces").then().body("totalItems", is(2));

        given().delete("/api/v1/pieces/" + a + "/favourite").then().statusCode(204);
        given().queryParam("q", w).queryParam("favourite", true).get("/api/v1/pieces").then().body("totalItems", is(0));
        given().put("/api/v1/pieces/" + UUID.randomUUID() + "/favourite").then().statusCode(404);
    }

    @Test
    void recentlyPlayedComeFirst() throws InterruptedException {
        String w = word();
        String a = piece("Alpha " + w);
        String b = piece("Beta " + w);
        piece("Gamma " + w);
        given().post("/api/v1/pieces/" + b + "/played").then().statusCode(204);
        Thread.sleep(5);
        given().post("/api/v1/pieces/" + a + "/played").then().statusCode(204);

        given().queryParam("q", w).queryParam("played", true).queryParam("sort", "LAST_PLAYED").get("/api/v1/pieces").then()
                .body("totalItems", is(2)).body("items.id", contains(a, b)).body("items[0].lastPlayedAt", notNullValue());
        given().post("/api/v1/pieces/" + UUID.randomUUID() + "/played").then().statusCode(404);
    }

    @Test
    void collectionsAreSavedSearches() {
        String name = "Advent " + word();
        Map<String, Object> filter = Map.of("tag", "Advent", "favourite", true, "sort", "TITLE");
        String id = given().contentType(ContentType.JSON).body(Map.of("name", name, "filter", filter))
                .post("/api/v1/collections").then().statusCode(201)
                .body("name", is(name)).body("filter.tag", is("Advent")).body("filter.favourite", is(true))
                .extract().path("id");
        given().get("/api/v1/collections").then().body("find { it.id == '" + id + "' }.filter.sort", is("TITLE"));

        given().contentType(ContentType.JSON).body(Map.of("name", "Weihnachten", "filter", Map.of("q", "stille nacht")))
                .put("/api/v1/collections/" + id).then().statusCode(200)
                .body("name", is("Weihnachten")).body("filter.q", is("stille nacht")).body("filter.tag", nullValue());

        given().delete("/api/v1/collections/" + id).then().statusCode(204);
        given().get("/api/v1/collections").then().body("id", not(hasItem(id)));
        given().delete("/api/v1/collections/" + id).then().statusCode(404);
    }

    @Test
    void collectionsNeedAName() {
        given().contentType(ContentType.JSON).body(Map.of("name", "", "filter", Map.of()))
                .post("/api/v1/collections").then().statusCode(400);
        given().contentType(ContentType.JSON).body(Map.of("name", "x", "filter", Map.of("type", "OPERA")))
                .post("/api/v1/collections").then().statusCode(400);
        given().contentType(ContentType.JSON).body(Map.of("name", "x"))
                .post("/api/v1/collections").then().statusCode(400);
    }
}
