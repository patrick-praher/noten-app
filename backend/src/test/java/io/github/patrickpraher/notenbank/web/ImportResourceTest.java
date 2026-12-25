package io.github.patrickpraher.notenbank.web;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.response.Response;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.UUID;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.assertArrayEquals;

@QuarkusTest
class ImportResourceTest {

    static byte[] pdf(String text, int pages) throws IOException {
        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            for (int i = 0; i < pages; i++) {
                PDPage page = new PDPage();
                doc.addPage(page);
                try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                    cs.beginText();
                    cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD), 24);
                    cs.newLineAtOffset(100, 700);
                    cs.showText(text + " " + (i + 1));
                    cs.endText();
                }
            }
            doc.save(out);
            return out.toByteArray();
        }
    }

    @Test
    void importPdfThenDownloadAndThumbnail() throws IOException {
        byte[] content = pdf("Import " + UUID.randomUUID(), 3);

        Response r = given().multiPart("files", "Moon_River.pdf", content, "application/pdf")
                .when().post("/api/v1/pieces/import")
                .then().statusCode(200)
                .body("items", hasSize(1))
                .body("items[0].status", is("CREATED"))
                .body("items[0].filename", is("Moon_River.pdf"))
                .extract().response();
        String pieceId = r.path("items[0].pieceId");

        Response piece = given().when().get("/api/v1/pieces/" + pieceId)
                .then().statusCode(200)
                .body("title", is("Moon River"))
                .body("type", is("SHEET"))
                .body("files", hasSize(1))
                .body("files[0].pageCount", is(3))
                .body("files[0].mimeType", is("application/pdf"))
                .body("files[0].size", is(content.length))
                .extract().response();
        String fileId = piece.path("files[0].id");
        String base = "/api/v1/pieces/" + pieceId + "/files/" + fileId;

        byte[] downloaded = given().when().get(base)
                .then().statusCode(200).contentType("application/pdf")
                .header("ETag", notNullValue())
                .extract().asByteArray();
        assertArrayEquals(content, downloaded);

        String etag = given().when().get(base).then().extract().header("ETag");
        given().header("If-None-Match", etag).when().get(base).then().statusCode(304);

        // byte ranges, as pdf.js requests them for large files
        byte[] part = given().header("Range", "bytes=10-19").when().get(base)
                .then().statusCode(206).header("Accept-Ranges", "bytes")
                .header("Content-Range", "bytes 10-19/" + content.length)
                .extract().asByteArray();
        assertArrayEquals(java.util.Arrays.copyOfRange(content, 10, 20), part);
        byte[] tail = given().header("Range", "bytes=-5").when().get(base).then().statusCode(206).extract().asByteArray();
        assertArrayEquals(java.util.Arrays.copyOfRange(content, content.length - 5, content.length), tail);
        given().header("Range", "bytes=" + content.length + "-").when().get(base)
                .then().statusCode(416).header("Content-Range", "bytes */" + content.length);
        given().header("Range", "bytes=0-9").header("If-Range", "\"outdated\"").when().get(base)
                .then().statusCode(200);
        given().header("Range", "bytes=0-9").header("If-Range", etag).when().get(base).then().statusCode(206);

        given().when().get(base + "/thumbnail")
                .then().statusCode(200).contentType("image/png");

        // the piece shows up in the library with its thumbnail file
        given().queryParam("q", "moon river").when().get("/api/v1/pieces")
                .then().body("items.firstFileId", hasItem(fileId));
    }

    @Test
    void duplicatesAndUnsupportedFiles() throws IOException {
        byte[] content = pdf("Dup " + UUID.randomUUID(), 1);
        String first = given().multiPart("files", "a.pdf", content, "application/pdf")
                .when().post("/api/v1/pieces/import")
                .then().statusCode(200).extract().path("items[0].pieceId");

        given().multiPart("files", "copy.pdf", content, "application/pdf")
                .multiPart("files", "notes.txt", "hello".getBytes(), "application/pdf")
                .when().post("/api/v1/pieces/import")
                .then().statusCode(200)
                .body("items[0].status", is("DUPLICATE"))
                .body("items[0].pieceId", is(first))
                .body("items[1].status", is("REJECTED"));
    }

    @Test
    void deletingPieceRemovesIt() throws IOException {
        String id = given().multiPart("files", "del.pdf", pdf("Del " + UUID.randomUUID(), 1), "application/pdf")
                .when().post("/api/v1/pieces/import").then().extract().path("items[0].pieceId");
        given().when().delete("/api/v1/pieces/" + id).then().statusCode(204);
        given().when().get("/api/v1/pieces/" + id).then().statusCode(404);
    }
}
