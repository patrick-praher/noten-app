package io.github.patrickpraher.notenbank.web;

import io.github.patrickpraher.notenbank.domain.ChordSheetEntity;
import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import org.junit.jupiter.api.Test;

import java.util.Map;
import java.util.UUID;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.notNullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;

@QuarkusTest
class ChordSheetTest {

    private static final String SONG = """
            {title: Testlied}
            {key: G}
            # a comment
            {start_of_verse: Verse 1}
            [G]Zebrafinken [D/F#]singen [Em]leise
            {end_of_verse}
            {start_of_tab}
            e|---0---3---|
            {end_of_tab}
            """;

    @Test
    void lyricsWithoutChordsDirectivesAndTabs() {
        assertEquals("Zebrafinken singen leise", ChordSheetEntity.lyrics(SONG));
        assertEquals("", ChordSheetEntity.lyrics(null));
        // an unclosed tab block runs to the end
        assertEquals("la", ChordSheetEntity.lyrics("[C]la\n{sot}\ne|--0--|"));
    }

    @Test
    void saveLoadAndSearchByLyrics() {
        String marker = "Quokka" + UUID.randomUUID().toString().substring(0, 8);
        String id = given().contentType(ContentType.JSON)
                .body(Map.of("title", "Akkordlied", "type", "CHORD_SHEET"))
                .when().post("/api/v1/pieces").then().statusCode(201).extract().path("id");

        given().get("/api/v1/pieces/" + id + "/chordsheet").then().statusCode(404);

        given().contentType(ContentType.JSON).body(Map.of("source", SONG.replace("Zebrafinken", marker)))
                .when().put("/api/v1/pieces/" + id + "/chordsheet")
                .then().statusCode(200).body("updatedAt", notNullValue());

        given().get("/api/v1/pieces/" + id + "/chordsheet").then().statusCode(200)
                .body("source", is(SONG.replace("Zebrafinken", marker)));

        // the lyrics are searchable, chord names are not
        given().queryParam("q", marker).get("/api/v1/pieces").then().body("items.id", hasItem(id));
        given().queryParam("q", "D/F#").get("/api/v1/pieces").then().body("items.id", not(hasItem(id)));

        // replacing works, and editing metadata keeps the lyrics in the search text
        given().contentType(ContentType.JSON).body(Map.of("source", "[C]Neuer " + marker + " Text"))
                .when().put("/api/v1/pieces/" + id + "/chordsheet").then().statusCode(200);
        given().contentType(ContentType.JSON).header("If-Match", "\"2\"")
                .body(Map.of("title", "Umbenannt", "type", "CHORD_SHEET"))
                .when().put("/api/v1/pieces/" + id).then().statusCode(200);
        given().queryParam("q", marker).get("/api/v1/pieces").then().body("items.id", hasItem(id));

        given().delete("/api/v1/pieces/" + id).then().statusCode(204);
        given().get("/api/v1/pieces/" + id + "/chordsheet").then().statusCode(404);
    }

    @Test
    void emptySourceIsRejected() {
        String id = given().contentType(ContentType.JSON).body(Map.of("title", "Leer"))
                .when().post("/api/v1/pieces").then().extract().path("id");
        given().contentType(ContentType.JSON).body(Map.of("source", ""))
                .when().put("/api/v1/pieces/" + id + "/chordsheet").then().statusCode(400);
    }

    @Test
    void tuningIsStoredPerSongAndKeptWhenTheTextChanges() {
        String id = given().contentType(ContentType.JSON).body(Map.of("title", "Gestimmt", "type", "CHORD_SHEET"))
                .when().post("/api/v1/pieces").then().statusCode(201).extract().path("id");
        given().contentType(ContentType.JSON).body(Map.of("tuning", "DROP_D"))
                .put("/api/v1/pieces/" + id + "/chordsheet/tuning").then().statusCode(404); // no text yet
        given().contentType(ContentType.JSON).body(Map.of("source", "[D]Lied"))
                .put("/api/v1/pieces/" + id + "/chordsheet").then().statusCode(200).body("tuning", is("STANDARD"));
        given().contentType(ContentType.JSON).body(Map.of("tuning", "DROP_D"))
                .put("/api/v1/pieces/" + id + "/chordsheet/tuning").then().statusCode(200).body("tuning", is("DROP_D"));
        given().contentType(ContentType.JSON).body(Map.of("source", "[D]Lied neu"))
                .put("/api/v1/pieces/" + id + "/chordsheet").then().statusCode(200).body("tuning", is("DROP_D"));
        given().contentType(ContentType.JSON).body(Map.of("tuning", "BANJO"))
                .put("/api/v1/pieces/" + id + "/chordsheet/tuning").then().statusCode(400);
    }
}
