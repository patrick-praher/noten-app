package io.github.patrickpraher.notenbank.web;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import io.restassured.response.Response;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.destination.PDPageFitDestination;
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.outline.PDDocumentOutline;
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.outline.PDOutlineItem;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.nullValue;

@QuarkusTest
class SplitTest {

    /** 8-page songbook: cover, songs on pages 2, 4 (two bookmarks) and 7, below one book bookmark. */
    static byte[] songbook(String marker) throws IOException {
        try (PDDocument doc = Loader.loadPDF(ImportResourceTest.pdf(marker, 8));
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDDocumentOutline outline = new PDDocumentOutline();
            PDOutlineItem book = item(doc, "Songbook", 1);
            outline.addLast(book);
            book.addLast(item(doc, "Autumn Leaves", 2));
            book.addLast(item(doc, "Blue Bossa", 4));
            book.addLast(item(doc, "Blue Bossa (2nd chorus)", 4));
            book.addLast(item(doc, "Cantaloupe Island", 7));
            doc.getDocumentCatalog().setDocumentOutline(outline);
            doc.save(out);
            return out.toByteArray();
        }
    }

    private static PDOutlineItem item(PDDocument doc, String title, int page) {
        PDPageFitDestination dest = new PDPageFitDestination();
        dest.setPage(doc.getPage(page - 1));
        PDOutlineItem item = new PDOutlineItem();
        item.setTitle(title);
        item.setDestination(dest);
        return item;
    }

    private record Imported(String pieceId, String fileId) {
    }

    private static Imported importBook(String name) throws IOException {
        String pieceId = given().multiPart("files", name + ".pdf", songbook(name + UUID.randomUUID()), "application/pdf")
                .when().post("/api/v1/pieces/import")
                .then().statusCode(200).extract().path("items[0].pieceId");
        String fileId = given().get("/api/v1/pieces/" + pieceId).then().extract().path("files[0].id");
        return new Imported(pieceId, fileId);
    }

    @Test
    void outlineGivesSuggestions() throws IOException {
        Imported book = importBook("Real Book");
        given().when().get("/api/v1/pieces/" + book.pieceId() + "/files/" + book.fileId() + "/outline")
                .then().statusCode(200)
                .body("title", contains("Autumn Leaves", "Blue Bossa", "Cantaloupe Island"))
                .body("firstPage", contains(2, 4, 7))
                .body("lastPage", contains(3, 6, 8));
    }

    @Test
    void splitCreatesPiecesWithPageRangesAndRemovesTheBook() throws IOException {
        Imported book = importBook("Jazz Standards");
        int version = given().get("/api/v1/pieces/" + book.pieceId()).then().extract().path("version");
        given().contentType(ContentType.JSON).body(Map.of("instruments", List.of("PIANO"), "title", "Jazz Standards",
                        "genres", List.of("Jazz"), "artists", List.of("Various")))
                .header("If-Match", "\"" + version + "\"")
                .when().put("/api/v1/pieces/" + book.pieceId())
                .then().statusCode(200);

        Response created = given().contentType(ContentType.JSON)
                .body(Map.of("parts", List.of(
                        Map.of("title", "Blue Bossa", "firstPage", 4, "lastPage", 6),
                        Map.of("title", "Autumn Leaves", "firstPage", 2, "lastPage", 3))))
                .when().post("/api/v1/pieces/" + book.pieceId() + "/files/" + book.fileId() + "/split")
                .then().statusCode(200)
                .body("title", contains("Autumn Leaves", "Blue Bossa"))
                .extract().response();

        String blueBossa = created.path("[1].id");
        Response piece = given().get("/api/v1/pieces/" + blueBossa).then().statusCode(200)
                .body("genres", contains("Jazz"))
                .body("instruments", contains("PIANO"))
                .body("artists", contains("Various"))
                .body("source", is("Jazz Standards"))
                .body("files", hasSize(1))
                .body("files[0].firstPage", is(4))
                .body("files[0].lastPage", is(6))
                .body("files[0].pageCount", is(8))
                .extract().response();

        // the book itself is gone, the file is shared and still downloadable
        given().get("/api/v1/pieces/" + book.pieceId()).then().statusCode(404);
        String fileId = piece.path("files[0].id");
        given().get("/api/v1/pieces/" + blueBossa + "/files/" + fileId).then().statusCode(200);
        given().get("/api/v1/pieces/" + blueBossa + "/files/" + fileId + "/thumbnail")
                .then().statusCode(200).contentType("image/png");

        // a split piece can be split further, but only inside its own pages
        given().contentType(ContentType.JSON)
                .body(Map.of("parts", List.of(Map.of("title", "Too far", "firstPage", 6, "lastPage", 7))))
                .when().post("/api/v1/pieces/" + blueBossa + "/files/" + fileId + "/split")
                .then().statusCode(400).body("detail", containsString("outside pages 4–6"));

        // deleting one part keeps the content for the other
        given().delete("/api/v1/pieces/" + blueBossa).then().statusCode(204);
        String autumn = created.path("[0].id");
        String autumnFile = given().get("/api/v1/pieces/" + autumn).then().extract().path("files[0].id");
        given().get("/api/v1/pieces/" + autumn + "/files/" + autumnFile).then().statusCode(200);
    }

    @Test
    void keepOriginal() throws IOException {
        Imported book = importBook("Keep Me");
        given().contentType(ContentType.JSON)
                .body(Map.of("keepOriginal", true,
                        "parts", List.of(Map.of("title", "Part", "firstPage", 1, "lastPage", 8))))
                .when().post("/api/v1/pieces/" + book.pieceId() + "/files/" + book.fileId() + "/split")
                .then().statusCode(200);
        given().get("/api/v1/pieces/" + book.pieceId()).then().statusCode(200)
                .body("files[0].firstPage", nullValue());
    }

    @Test
    void invalidParts() throws IOException {
        Imported book = importBook("Invalid");
        String url = "/api/v1/pieces/" + book.pieceId() + "/files/" + book.fileId() + "/split";
        given().contentType(ContentType.JSON).body(Map.of("parts", List.of()))
                .when().post(url).then().statusCode(400);
        given().contentType(ContentType.JSON)
                .body(Map.of("parts", List.of(Map.of("title", "Backwards", "firstPage", 5, "lastPage", 3))))
                .when().post(url).then().statusCode(400);
        given().contentType(ContentType.JSON)
                .body(Map.of("parts", List.of(Map.of("title", "Beyond", "firstPage", 8, "lastPage", 9))))
                .when().post(url).then().statusCode(400);
        // nothing was deleted
        given().get("/api/v1/pieces/" + book.pieceId()).then().statusCode(200);
    }
}
