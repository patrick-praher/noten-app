package io.github.patrickpraher.notenbank.security;

import io.github.patrickpraher.notenbank.api.model.PieceType;
import io.github.patrickpraher.notenbank.domain.PieceEntity;
import io.github.patrickpraher.notenbank.domain.PieceSettingsEntity;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.TestProfile;
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.oidc.Claim;
import io.quarkus.test.security.oidc.OidcSecurity;
import io.restassured.http.ContentType;
import org.junit.jupiter.api.Test;

import java.util.Map;
import java.util.UUID;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.matchesPattern;
import static org.hamcrest.Matchers.*;

@QuarkusTest
@TestProfile(AuthEnabledProfile.class)
class AuthEnabledTest {

    @Test
    void apiRequiresLogin() {
        given().when().get("/api/v1/pieces").then().statusCode(401);
        given().when().get("/api/v1/me").then().statusCode(401);
        // logging out works without a session
        given().when().post("/api/v1/auth/logout").then().statusCode(204);
        // health stays public
        given().when().get("/q/health/ready").then().statusCode(200);
    }

    @Test
    @TestSecurity(user = "uid-1026")
    @OidcSecurity(claims = {@Claim(key = "username", value = "patrick"), @Claim(key = "email", value = "p@example.org")})
    void currentUserFromIdToken() {
        given().when().get("/api/v1/me").then().statusCode(200)
                .body("id", is("uid-1026"))
                .body("name", is("patrick"))
                .body("email", is("p@example.org"))
                .body("authEnabled", is(true));
    }

    @Test
    @TestSecurity(user = "alice")
    void piecesAreCreatedForTheUser() {
        String id = given().contentType(ContentType.JSON).body(Map.of("title", "Alice only " + UUID.randomUUID()))
                .when().post("/api/v1/pieces").then().statusCode(201).extract().path("id");
        given().when().get("/api/v1/pieces/" + id).then().statusCode(200);
        QuarkusTransaction.requiringNew().run(() ->
                org.junit.jupiter.api.Assertions.assertEquals("alice",
                        PieceEntity.<PieceEntity>findById(UUID.fromString(id)).owner));
    }

    @Test
    @TestSecurity(user = "bob")
    void usersDoNotSeeEachOthersPieces() {
        UUID foreign = persist("alice", "Alice secret " + UUID.randomUUID());
        given().when().get("/api/v1/pieces/" + foreign).then().statusCode(404);
        given().queryParam("q", "Alice secret").when().get("/api/v1/pieces")
                .then().body("items.id", not(hasItem(foreign.toString())));
        given().contentType(ContentType.JSON).header("If-Match", "\"0\"").body(Map.of("title", "hijack"))
                .when().put("/api/v1/pieces/" + foreign).then().statusCode(404);
        given().when().delete("/api/v1/pieces/" + foreign).then().statusCode(404);
    }

    @Test
    @TestSecurity(user = "carol")
    void claimPiecesFromBeforeLogin() {
        String title = "Before login " + UUID.randomUUID();
        UUID old = persist(CurrentUser.LOCAL_USER, title);
        QuarkusTransaction.requiringNew().run(() -> {
            PieceSettingsEntity settings = new PieceSettingsEntity();
            settings.owner = CurrentUser.LOCAL_USER;
            settings.pieceId = old;
            settings.lastPage = 5;
            settings.updatedAt = java.time.Instant.now();
            settings.persist();
        });

        given().when().get("/api/v1/me").then().body("unclaimedPieces", greaterThanOrEqualTo(1));
        given().when().get("/api/v1/pieces/" + old).then().statusCode(404);

        given().when().post("/api/v1/me/claim-local-data").then().statusCode(200)
                .body("claimed", greaterThanOrEqualTo(1));

        given().when().get("/api/v1/pieces/" + old).then().statusCode(200)
                .body("title", is(title))
                .body("artists", contains("Same Artist"));
        given().when().get("/api/v1/pieces/" + old + "/settings").then().body("lastPage", is(5));
        given().when().get("/api/v1/me").then().body("unclaimedPieces", is(0));
    }

    @Test
    @TestSecurity(user = "dave")
    void loginRedirectsOnlyInsideTheApp() {
        given().redirects().follow(false).queryParam("returnTo", "/pieces/1/play")
                .when().get("/api/v1/auth/login")
                .then().statusCode(303).header("Location", matchesPattern("^https?://[^/]+/pieces/1/play$"));
        given().redirects().follow(false).queryParam("returnTo", "//evil.example.org/x")
                .when().get("/api/v1/auth/login")
                .then().statusCode(303).header("Location", matchesPattern("^https?://[^/]+/$"));
    }

    @Test
    @TestSecurity(user = "erin")
    void repeatedCallbackWithSessionGoesToStartPage() {
        given().redirects().follow(false).queryParam("code", "used-code").queryParam("state", "old-state")
                .when().get("/api/v1/auth/callback")
                .then().statusCode(303).header("Location", matchesPattern("^https?://[^/]+/$"));
    }

    /** Creates a piece directly in the database for another owner. */
    static UUID persist(String owner, String title) {
        return QuarkusTransaction.requiringNew().call(() -> {
            PieceEntity p = new PieceEntity();
            p.owner = owner;
            p.type = PieceType.SHEET;
            p.title = title;
            p.setNames(io.github.patrickpraher.notenbank.domain.CreditRole.ARTIST, java.util.List.of("Same Artist"));
            p.persist();
            return p.id;
        });
    }
}
