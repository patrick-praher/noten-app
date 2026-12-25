package io.github.patrickpraher.notenbank.security;

import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.TestProfile;
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.oidc.Claim;
import io.quarkus.test.security.oidc.OidcSecurity;
import io.restassured.http.ContentType;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;

import java.util.List;
import java.util.Map;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;

/**
 * Sharing (#34) between three invented users, one step after the other: Anna shares a piece with
 * Bert to edit, a setlist with Carla to view, then her whole library with Carla to edit.
 */
@QuarkusTest
@TestProfile(AuthEnabledProfile.class)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class SharingTest {

    private static String shared;     // Anna's piece, shared with Bert (EDIT)
    private static String hidden;     // Anna's piece, shared with nobody at first
    private static String inSetlist;  // Anna's piece in the setlist shared with Carla (VIEW)
    private static String setlist;

    private static String create(String title, String genre) {
        return given().contentType(ContentType.JSON).body(Map.of("title", title, "genres", List.of(genre)))
                .post("/api/v1/pieces").then().statusCode(201).extract().path("id");
    }

    private static void share(String path, List<Map<String, String>> grants, int status) {
        given().contentType(ContentType.JSON).body(grants).put(path).then().statusCode(status);
    }

    @Test
    @Order(1)
    @TestSecurity(user = "sh-bert")
    @OidcSecurity(claims = @Claim(key = "username", value = "Bert"))
    void bertLogsIn() {
        given().get("/api/v1/me").then().statusCode(200);
    }

    @Test
    @Order(2)
    @TestSecurity(user = "sh-carla")
    @OidcSecurity(claims = @Claim(key = "username", value = "Carla"))
    void carlaLogsIn() {
        given().get("/api/v1/me").then().statusCode(200);
    }

    @Test
    @Order(3)
    @TestSecurity(user = "sh-anna")
    @OidcSecurity(claims = @Claim(key = "username", value = "Anna"))
    void annaShares() {
        given().get("/api/v1/me").then().statusCode(200);
        given().get("/api/v1/users").then().statusCode(200)
                .body("name", hasItems("Bert", "Carla")).body("name", not(hasItem("Anna")));

        shared = create("Wiesenwalzer", "Volksmusik");
        hidden = create("Tagebuchlied", "Pop");
        inSetlist = create("Brückenmarsch", "Marsch");
        setlist = given().contentType(ContentType.JSON)
                .body(Map.of("name", "Probe Dienstag", "entries", List.of(Map.of("pieceId", inSetlist))))
                .post("/api/v1/setlists").then().statusCode(201).extract().path("id");

        share("/api/v1/pieces/" + shared + "/shares", List.of(Map.of("userId", "sh-bert", "permission", "EDIT")), 200);
        share("/api/v1/setlists/" + setlist + "/shares", List.of(Map.of("userId", "sh-carla", "permission", "VIEW")), 200);
        share("/api/v1/pieces/" + hidden + "/shares", List.of(Map.of("userId", "nobody", "permission", "VIEW")), 400);
        share("/api/v1/pieces/" + hidden + "/shares", List.of(Map.of("userId", "sh-anna", "permission", "VIEW")), 400);

        given().get("/api/v1/pieces/" + shared + "/shares").then().statusCode(200)
                .body("name", contains("Bert")).body("permission", contains("EDIT"));
        given().get("/api/v1/pieces/" + shared).then().body("access", is("OWNER")).body("shared", is(true));
        given().get("/api/v1/pieces/" + hidden).then().body("shared", is(false));
        given().get("/api/v1/pieces/" + inSetlist).then().body("shared", is(true)); // through the setlist
    }

    @Test
    @Order(4)
    @TestSecurity(user = "sh-bert")
    @OidcSecurity(claims = @Claim(key = "username", value = "Bert"))
    void bertEditsTheSharedPiece() {
        given().queryParam("shared", true).get("/api/v1/pieces").then().statusCode(200)
                .body("items.id", contains(shared))
                .body("items[0].access", is("EDIT")).body("items[0].ownerName", is("Anna"));
        given().queryParam("q", "wiesenwalz").get("/api/v1/pieces").then().body("items.id", hasItem(shared));
        given().get("/api/v1/facets").then().body("genres.value", hasItem("Volksmusik")).body("genres.value", not(hasItem("Pop")));

        int version = given().get("/api/v1/pieces/" + shared).then().statusCode(200).extract().path("version");
        given().contentType(ContentType.JSON).header("If-Match", "\"" + version + "\"")
                .body(Map.of("title", "Wiesenwalzer (Bert)", "genres", List.of("Volksmusik")))
                .put("/api/v1/pieces/" + shared).then().statusCode(200).body("access", is("EDIT"));

        // his own favourite and play; the owner's stay untouched
        given().put("/api/v1/pieces/" + shared + "/favourite").then().statusCode(204);
        given().post("/api/v1/pieces/" + shared + "/played").then().statusCode(204);
        given().get("/api/v1/pieces/" + shared).then().body("favourite", is(true)).body("lastPlayedAt", notNullValue());
        given().queryParam("favourite", true).get("/api/v1/pieces").then().body("items.id", contains(shared));

        given().contentType(ContentType.JSON).body(Map.of("pieceIds", List.of(shared), "addTags", List.of("Probe")))
                .post("/api/v1/pieces/bulk-update").then().statusCode(200).body("updated", is(1));
        given().contentType(ContentType.JSON).body(Map.of("pieceIds", List.of(shared, hidden), "addTags", List.of("x")))
                .post("/api/v1/pieces/bulk-update").then().statusCode(404);

        // only the owner deletes and shares; the rest stays invisible
        given().delete("/api/v1/pieces/" + shared).then().statusCode(403);
        given().get("/api/v1/pieces/" + shared + "/shares").then().statusCode(403);
        given().get("/api/v1/pieces/" + hidden).then().statusCode(404);
        given().get("/api/v1/setlists/" + setlist).then().statusCode(404);
    }

    @Test
    @Order(5)
    @TestSecurity(user = "sh-carla")
    @OidcSecurity(claims = @Claim(key = "username", value = "Carla"))
    void carlaViewsTheSetlist() {
        given().get("/api/v1/setlists").then().statusCode(200)
                .body("find { it.id == '" + setlist + "' }.access", is("VIEW"))
                .body("find { it.id == '" + setlist + "' }.ownerName", is("Anna"));
        given().get("/api/v1/setlists/" + setlist).then().statusCode(200)
                .body("entries[0].piece.id", is(inSetlist)).body("entries[0].piece.access", is("VIEW"));
        int version = given().get("/api/v1/pieces/" + inSetlist).then().statusCode(200)
                .body("access", is("VIEW")).extract().path("version");
        given().contentType(ContentType.JSON).header("If-Match", "\"" + version + "\"").body(Map.of("title", "Nein"))
                .put("/api/v1/pieces/" + inSetlist).then().statusCode(403);
        given().contentType(ContentType.JSON).body(Map.of("pieceIds", List.of(inSetlist)))
                .post("/api/v1/setlists/" + setlist + "/entries").then().statusCode(403);
        given().delete("/api/v1/setlists/" + setlist).then().statusCode(403);
        given().contentType(ContentType.JSON).body(Map.of("pieceIds", List.of(inSetlist), "addTags", List.of("x")))
                .post("/api/v1/pieces/bulk-update").then().statusCode(403);
        given().get("/api/v1/pieces/" + shared).then().statusCode(404);
        // her annotations on the piece she can see are her own
        given().get("/api/v1/pieces/" + inSetlist + "/annotations").then().statusCode(200);
    }

    @Test
    @Order(6)
    @TestSecurity(user = "sh-anna")
    @OidcSecurity(claims = @Claim(key = "username", value = "Anna"))
    void annaSeesBertsEditAndSharesHerLibrary() {
        given().get("/api/v1/pieces/" + shared).then()
                .body("title", is("Wiesenwalzer (Bert)"))
                .body("favourite", is(false)).body("lastPlayedAt", nullValue());
        share("/api/v1/shares/library", List.of(Map.of("userId", "sh-carla", "permission", "EDIT")), 200);
        given().get("/api/v1/shares/library").then().body("userId", contains("sh-carla"));
        given().get("/api/v1/pieces/" + hidden).then().body("shared", is(true));
    }

    @Test
    @Order(7)
    @TestSecurity(user = "sh-carla")
    @OidcSecurity(claims = @Claim(key = "username", value = "Carla"))
    void carlaEditsTheWholeLibrary() {
        given().queryParam("shared", true).get("/api/v1/pieces").then()
                .body("items.id", hasItems(shared, hidden, inSetlist));
        given().get("/api/v1/pieces/" + hidden).then().body("access", is("EDIT"));
        given().queryParam("shared", false).get("/api/v1/pieces").then().body("items.id", not(hasItem(hidden)));
        // the setlist itself stays shared to view only
        given().contentType(ContentType.JSON).body(Map.of("pieceIds", List.of(hidden)))
                .post("/api/v1/setlists/" + setlist + "/entries").then().statusCode(403);
    }

    @Test
    @Order(8)
    @TestSecurity(user = "sh-anna")
    @OidcSecurity(claims = @Claim(key = "username", value = "Anna"))
    void annaStopsSharing() {
        share("/api/v1/shares/library", List.of(), 200);
        share("/api/v1/setlists/" + setlist + "/shares", List.of(), 200);
    }

    @Test
    @Order(9)
    @TestSecurity(user = "sh-carla")
    @OidcSecurity(claims = @Claim(key = "username", value = "Carla"))
    void carlaSeesNothingAnyMore() {
        given().get("/api/v1/pieces/" + hidden).then().statusCode(404);
        given().get("/api/v1/setlists/" + setlist).then().statusCode(404);
        given().queryParam("shared", true).get("/api/v1/pieces").then().body("totalItems", is(0));
    }
}
