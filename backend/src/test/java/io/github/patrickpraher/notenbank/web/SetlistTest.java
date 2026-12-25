package io.github.patrickpraher.notenbank.web;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import io.restassured.response.ExtractableResponse;
import io.restassured.response.Response;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;

@QuarkusTest
class SetlistTest {

    private static String piece(String title) {
        return given().contentType(ContentType.JSON).body(Map.of("title", title))
                .post("/api/v1/pieces").then().statusCode(201).extract().path("id");
    }

    private static ExtractableResponse<Response> create(Map<String, Object> body) {
        return given().contentType(ContentType.JSON).body(body).post("/api/v1/setlists")
                .then().statusCode(201).header("Location", containsString("/api/v1/setlists/")).extract();
    }

    private static Map<String, Object> entry(String pieceId) {
        return Map.of("pieceId", pieceId);
    }

    @Test
    void createReorderAppendAndDelete() {
        String a = piece("Set A");
        String b = piece("Set B");
        String c = piece("Set C");
        var created = create(Map.of("name", " Hochzeit Huber ", "date", "2027-05-08",
                "entries", List.of(entry(a), entry(b), entry(a))));
        String id = created.path("id");
        assertThat(created.path("name"), "Hochzeit Huber");
        List<String> entryIds = created.path("entries.id");
        given().get("/api/v1/setlists/" + id).then().statusCode(200)
                .body("date", is("2027-05-08"))
                .body("entries.piece.title", contains("Set A", "Set B", "Set A"));

        // reorder, drop the reprise, add a note: kept entries keep their id
        int version = given().get("/api/v1/setlists/" + id).then().extract().path("version");
        given().contentType(ContentType.JSON).header("If-Match", "\"" + version + "\"")
                .body(Map.of("name", "Hochzeit Huber", "entries", List.of(
                        Map.of("id", entryIds.get(1), "pieceId", b, "notes", "nur 2 Strophen"),
                        Map.of("id", entryIds.get(0), "pieceId", a))))
                .put("/api/v1/setlists/" + id).then().statusCode(200)
                .body("entries.id", contains(entryIds.get(1), entryIds.get(0)))
                .body("entries[0].notes", is("nur 2 Strophen"))
                .body("date", nullValue())
                .body("version", greaterThan(version));

        // stale version
        given().contentType(ContentType.JSON).header("If-Match", "\"" + version + "\"").body(Map.of("name", "X"))
                .put("/api/v1/setlists/" + id).then().statusCode(409);

        // append needs no version
        given().contentType(ContentType.JSON).body(Map.of("pieceIds", List.of(c)))
                .post("/api/v1/setlists/" + id + "/entries").then().statusCode(200)
                .body("entries.piece.title", contains("Set B", "Set A", "Set C"));
        int v2 = given().get("/api/v1/setlists/" + id).then().extract().path("version");
        List<String> ids = given().get("/api/v1/setlists/" + id).then().extract().path("entries.id");
        given().contentType(ContentType.JSON).header("If-Match", "\"" + v2 + "\"").body(Map.of("name", "Umbenannt",
                        "entries", List.of(Map.of("id", ids.get(0), "pieceId", b), Map.of("id", ids.get(1), "pieceId", a),
                                Map.of("id", ids.get(2), "pieceId", c))))
                .put("/api/v1/setlists/" + id).then().statusCode(200)
                .body("name", is("Umbenannt")).body("entries.id", is(ids)).body("entries[0].notes", nullValue());

        // deleting a piece removes its entries
        given().delete("/api/v1/pieces/" + c).then().statusCode(204);
        given().get("/api/v1/setlists/" + id).then().body("entries.piece.title", contains("Set B", "Set A"));

        given().get("/api/v1/setlists").then().body("find { it.id == '" + id + "' }.entryCount", is(2));
        given().delete("/api/v1/setlists/" + id).then().statusCode(204);
        given().get("/api/v1/setlists/" + id).then().statusCode(404);
        given().get("/api/v1/pieces/" + a).then().statusCode(200);
    }

    @Test
    void unknownPiecesChangeNothing() {
        String a = piece("Set D");
        String id = create(Map.of("name", "Probe", "entries", List.of(entry(a)))).path("id");
        given().contentType(ContentType.JSON).body(Map.of("pieceIds", List.of(a, UUID.randomUUID().toString())))
                .post("/api/v1/setlists/" + id + "/entries").then().statusCode(404);
        given().get("/api/v1/setlists/" + id).then().body("entries", hasSize(1));
        given().contentType(ContentType.JSON).body(Map.of("name", "", "entries", List.of()))
                .post("/api/v1/setlists").then().statusCode(400);
        given().contentType(ContentType.JSON).body(Map.of("pieceIds", List.of()))
                .post("/api/v1/setlists/" + id + "/entries").then().statusCode(400);
    }

    @Test
    void comingDatesFirstThenUndatedThenPast() {
        String tag = UUID.randomUUID().toString().substring(0, 6);
        LocalDate today = LocalDate.now();
        create(Map.of("name", tag + " past", "date", today.minusDays(3).toString()));
        create(Map.of("name", tag + " b undated"));
        create(Map.of("name", tag + " later", "date", today.plusDays(30).toString()));
        create(Map.of("name", tag + " a undated"));
        create(Map.of("name", tag + " today", "date", today.toString()));
        List<String> names = given().get("/api/v1/setlists").then().statusCode(200).extract().path("name");
        assertThat(names.stream().filter(n -> n.startsWith(tag)).toList(),
                List.of(tag + " today", tag + " later", tag + " a undated", tag + " b undated", tag + " past"));
    }

    private static void assertThat(Object actual, Object expected) {
        org.junit.jupiter.api.Assertions.assertEquals(expected, actual);
    }
}
