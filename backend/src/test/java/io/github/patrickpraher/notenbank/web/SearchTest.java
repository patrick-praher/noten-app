package io.github.patrickpraher.notenbank.web;

import io.quarkus.test.junit.QuarkusTest;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;

import java.util.List;
import java.util.Map;

import static io.github.patrickpraher.notenbank.web.PiecesResourceTest.create;
import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;

@QuarkusTest
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class SearchTest {

    @BeforeAll
    void data() {
        create(Map.of("title", "Für Elise", "composers", List.of("Ludwig van Beethoven"),
                "genres", List.of("Klassik"), "tags", List.of("srch"), "instruments", List.of("PIANO"),
                "year", 1810, "key", "Am"));
        create(Map.of("title", "Mondscheinsonate", "subtitle", "Sonata quasi una fantasia",
                "composers", List.of("Ludwig van Beethoven"), "genres", List.of("Klassik"),
                "tags", List.of("srch"), "instruments", List.of("PIANO"), "year", 1801));
        create(Map.of("title", "Wonderwall", "type", "CHORD_SHEET", "artists", List.of("Oasis"),
                "genres", List.of("Britpop"), "tags", List.of("srch"), "instruments", List.of("GUITAR"),
                "year", 1995, "key", "F#m"));
    }

    @Test
    void accentAndTypoTolerantSearch() {
        given().queryParam("q", "Beethofen fur elise").when().get("/api/v1/pieces")
                .then().statusCode(200)
                .body("items.title", contains("Für Elise"));
    }

    @Test
    void prefixSearchWhileTyping() {
        given().queryParam("q", "wonderw").when().get("/api/v1/pieces")
                .then().body("items.title", contains("Wonderwall"));
        given().queryParam("q", "beeth").queryParam("tag", "srch").when().get("/api/v1/pieces")
                .then().body("totalItems", is(2));
    }

    @Test
    void filtersAndSort() {
        given().queryParam("tag", "srch").queryParam("composer", "ludwig van beethoven")
                .queryParam("sort", "YEAR").when().get("/api/v1/pieces")
                .then().body("items.title", contains("Mondscheinsonate", "Für Elise"));
        given().queryParam("tag", "SRCH").queryParam("instrument", "GUITAR").when().get("/api/v1/pieces")
                .then().body("items.title", contains("Wonderwall"))
                .body("items[0].artists", contains("Oasis"))
                .body("items[0].type", is("CHORD_SHEET"));
        given().queryParam("tag", "srch").queryParam("yearFrom", 1805).queryParam("yearTo", 1900)
                .when().get("/api/v1/pieces")
                .then().body("items.title", contains("Für Elise"));
        given().queryParam("tag", "srch").queryParam("key", "F#m").when().get("/api/v1/pieces")
                .then().body("items.title", contains("Wonderwall"));
    }

    @Test
    void paging() {
        given().queryParam("tag", "srch").queryParam("size", 2).queryParam("page", 1)
                .when().get("/api/v1/pieces")
                .then().body("totalItems", is(3)).body("items", hasSize(1)).body("page", is(1));
    }

    @Test
    void facets() {
        given().when().get("/api/v1/facets")
                .then().statusCode(200)
                .body("composers.find { it.value == 'Ludwig van Beethoven' }.count", greaterThanOrEqualTo(2))
                .body("genres.value", hasItems("Klassik", "Britpop"))
                .body("instruments.value", hasItems("PIANO", "GUITAR"))
                .body("years.value", hasItems("1801", "1810", "1995"));
    }
}
