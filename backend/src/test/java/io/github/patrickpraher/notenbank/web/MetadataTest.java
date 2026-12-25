package io.github.patrickpraher.notenbank.web;

import io.github.patrickpraher.notenbank.metadata.SheetPdf;
import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import io.restassured.path.json.JsonPath;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.time.Duration;
import java.util.List;
import java.util.Map;

import static io.github.patrickpraher.notenbank.metadata.SheetPdf.Align.CENTER;
import static io.github.patrickpraher.notenbank.metadata.SheetPdf.Align.LEFT;
import static io.github.patrickpraher.notenbank.metadata.SheetPdf.Align.RIGHT;
import static io.restassured.RestAssured.given;
import static org.awaitility.Awaitility.await;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.notNullValue;

@QuarkusTest
class MetadataTest {

    @Test
    void importExtractsAcceptAndReject() throws IOException {
        byte[] pdf = new SheetPdf().text("Nocturne in Grau", 22, CENTER, 60)
                .text("Music by Ida Klein", 10, LEFT, 95).text("Arr. Jonas Wolf", 9, RIGHT, 95)
                .text("Allegretto q = 108", 10, LEFT, 115).body(1)
                .text("© 2003 Invented Music", 7, CENTER, 810).bytes();
        JsonPath imported = given().multiPart("files", "nocturne_grau_final.pdf", pdf, "application/pdf")
                .when().post("/api/v1/pieces/import").then().statusCode(200)
                .body("items[0].jobId", notNullValue()).extract().jsonPath();
        String pieceId = imported.getString("items[0].pieceId");
        String jobId = imported.getString("items[0].jobId");

        // the import already did it: its job is finished
        given().get("/api/v1/jobs/" + jobId).then().body("status", is("DONE")).body("pieceId", is(pieceId));

        // sure values were filled in, unsure ones wait
        given().get("/api/v1/pieces/" + pieceId).then()
                .body("title", is("Nocturne in Grau"))
                .body("composers", contains("Ida Klein"))
                .body("arrangers", contains("Jonas Wolf"))
                .body("tempo", is((Object) null));
        List<Map<String, Object>> suggestions = given().get("/api/v1/pieces/" + pieceId + "/metadata-suggestions")
                .then().statusCode(200).extract().jsonPath().getList("");
        Map<String, Object> title = find(suggestions, "TITLE", "Nocturne in Grau");
        assert title.get("status").equals("ACCEPTED") && title.get("autoApplied").equals(true) : title;
        Map<String, Object> tempo = find(suggestions, "TEMPO", "108");
        Map<String, Object> year = find(suggestions, "YEAR", "2003");
        assert tempo.get("status").equals("PENDING") && tempo.get("source").equals("TEXT_LAYER") : tempo;

        // accepting writes the value and returns the piece with its new version
        given().post("/api/v1/pieces/" + pieceId + "/metadata-suggestions/" + tempo.get("id") + "/accept")
                .then().statusCode(200).body("tempo", is(108));
        given().post("/api/v1/pieces/" + pieceId + "/metadata-suggestions/" + year.get("id") + "/reject")
                .then().statusCode(204);
        given().get("/api/v1/pieces/" + pieceId).then().body("year", is((Object) null));

        // running it again keeps the decisions
        String again = given().post("/api/v1/pieces/" + pieceId + "/extract")
                .then().statusCode(202).body("status", is("QUEUED")).extract().path("id");
        awaitDone(again);
        given().get("/api/v1/pieces/" + pieceId + "/metadata-suggestions").then()
                .body("findAll { it.field == 'YEAR' }.status", contains("REJECTED"))
                .body("findAll { it.field == 'TEMPO' }.status", contains("ACCEPTED"));

        given().post("/api/v1/pieces/" + pieceId + "/metadata-suggestions/00000000-0000-0000-0000-000000000000/accept")
                .then().statusCode(404);
    }

    @Test
    void userInputIsNeverOverwritten() throws IOException {
        byte[] pdf = new SheetPdf().title("Sommerregen").author("Eva Richter").bytes();
        JsonPath imported = given().multiPart("files", "sommerregen.pdf", pdf, "application/pdf")
                .when().post("/api/v1/pieces/import").then().extract().jsonPath();
        String pieceId = imported.getString("items[0].pieceId");
        int version = given().get("/api/v1/pieces/" + pieceId).then().body("title", is("Sommerregen")).extract().path("version");

        given().contentType(ContentType.JSON).header("If-Match", "\"" + version + "\"")
                .body(Map.of("title", "Mein Titel")).put("/api/v1/pieces/" + pieceId).then().statusCode(200);
        String job = given().post("/api/v1/pieces/" + pieceId + "/extract").then().extract().path("id");
        awaitDone(job);
        given().get("/api/v1/pieces/" + pieceId).then().body("title", is("Mein Titel"));
    }

    @Test
    void chordSheetDirectivesBecomeSuggestions() {
        String pieceId = given().contentType(ContentType.JSON)
                .body(Map.of("title", "Neues Lied", "type", "CHORD_SHEET"))
                .post("/api/v1/pieces").then().statusCode(201).extract().path("id");
        given().contentType(ContentType.JSON)
                .body(Map.of("source", "{title: Neues Lied}\n{artist: Die Laternen}\n{key: D}\n[D]La la [G]la\n"))
                .put("/api/v1/pieces/" + pieceId + "/chordsheet").then().statusCode(200);
        // done when the save returns: no background change that could conflict with the next edit
        given().get("/api/v1/pieces/" + pieceId).then()
                .body("artists", contains("Die Laternen")).body("key", is("D"));
        given().get("/api/v1/pieces/" + pieceId + "/metadata-suggestions").then()
                .body("source", hasItem("CHORDPRO")).body("source", not(hasItem("FILENAME")));
    }

    @Test
    void keyIsSuggestedFromTheChordsWhenNoneIsWritten() {
        String pieceId = given().contentType(ContentType.JSON)
                .body(Map.of("title", "Ohne Tonart", "type", "CHORD_SHEET"))
                .post("/api/v1/pieces").then().statusCode(201).extract().path("id");
        given().contentType(ContentType.JSON)
                .body(Map.of("source", "[Am]Wenn der [Dm]Wind [E7]weht\n[Am]und der [F]Re[G]gen [C]fällt [E] [Am]\n"))
                .put("/api/v1/pieces/" + pieceId + "/chordsheet").then().statusCode(200);
        // a suggestion to confirm, not applied on its own
        given().get("/api/v1/pieces/" + pieceId).then().body("key", is((Object) null));
        given().get("/api/v1/pieces/" + pieceId + "/metadata-suggestions").then()
                .body("find { it.field == 'KEY' }.value", is("Am"))
                .body("find { it.field == 'KEY' }.source", is("CHORD_ANALYSIS"))
                .body("find { it.field == 'KEY' }.status", is("PENDING"));
    }

    @Test
    void unknownJob() {
        given().get("/api/v1/jobs/00000000-0000-0000-0000-000000000000").then().statusCode(404);
    }

    private static void awaitDone(String jobId) {
        await().atMost(Duration.ofSeconds(15)).until(() ->
                given().get("/api/v1/jobs/" + jobId).then().statusCode(200).extract().<String>path("status"),
                s -> s.equals("DONE") || s.equals("FAILED"));
        given().get("/api/v1/jobs/" + jobId).then().body("status", is("DONE")).body("finishedAt", notNullValue());
    }

    private static Map<String, Object> find(List<Map<String, Object>> list, String field, String value) {
        return list.stream().filter(m -> m.get("field").equals(field) && m.get("value").equals(value)).findFirst()
                .orElseThrow(() -> new AssertionError("no " + field + " " + value + " in " + list));
    }
}
