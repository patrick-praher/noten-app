package io.github.patrickpraher.notenbank.web;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;

@QuarkusTest
class ExtractTest {

    private record Imported(String pieceId, String fileId) {
    }

    /** 8 pages "<marker> 1" … "<marker> 8", page 5 rotated by 90°. */
    private static Imported importBook(String name, String marker) throws IOException {
        byte[] pdf;
        try (PDDocument doc = Loader.loadPDF(ImportResourceTest.pdf(marker, 8));
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            doc.getPage(4).setRotation(90);
            doc.save(out);
            pdf = out.toByteArray();
        }
        String pieceId = given().multiPart("files", name + ".pdf", pdf, "application/pdf")
                .when().post("/api/v1/pieces/import")
                .then().statusCode(200).extract().path("items[0].pieceId");
        String fileId = given().get("/api/v1/pieces/" + pieceId).then().extract().path("files[0].id");
        return new Imported(pieceId, fileId);
    }

    private static String url(Imported book) {
        return "/api/v1/pieces/" + book.pieceId() + "/files/" + book.fileId() + "/extract";
    }

    @Test
    void selectedPagesBecomeANewPdfAndTheSourceStays() throws IOException {
        String marker = "Seite" + UUID.randomUUID().toString().substring(0, 8);
        Imported book = importBook("Jazz Standards", marker);
        int version = given().get("/api/v1/pieces/" + book.pieceId()).then().extract().path("version");
        given().contentType(ContentType.JSON).body(Map.of("instruments", List.of("PIANO"), "title", "Jazz Standards",
                        "genres", List.of("Jazz"), "artists", List.of("Various")))
                .header("If-Match", "\"" + version + "\"")
                .when().put("/api/v1/pieces/" + book.pieceId())
                .then().statusCode(200);

        // not next to each other, in any order, one twice
        String id = given().contentType(ContentType.JSON)
                .body(Map.of("title", "Blue Bossa", "pages", List.of(7, 2, 5, 2)))
                .when().post(url(book))
                .then().statusCode(200)
                .body("title", is("Blue Bossa"))
                .extract().path("id");

        var piece = given().get("/api/v1/pieces/" + id).then().statusCode(200)
                .body("genres", contains("Jazz"))
                .body("instruments", contains("PIANO"))
                .body("artists", contains("Various"))
                .body("source", is("Jazz Standards"))
                .body("files", hasSize(1))
                .body("files[0].filename", is("Blue Bossa.pdf"))
                .body("files[0].mimeType", is("application/pdf"))
                .body("files[0].pageCount", is(3))
                .body("files[0].firstPage", nullValue())
                .extract().response();

        String fileId = piece.path("files[0].id");
        byte[] extracted = given().get("/api/v1/pieces/" + id + "/files/" + fileId)
                .then().statusCode(200).extract().asByteArray();
        try (PDDocument doc = Loader.loadPDF(extracted)) {
            assertEquals(3, doc.getNumberOfPages());
            List<String> texts = new ArrayList<>();
            PDFTextStripper stripper = new PDFTextStripper();
            for (int i = 1; i <= 3; i++) {
                stripper.setStartPage(i);
                stripper.setEndPage(i);
                texts.add(stripper.getText(doc).replaceAll("\\s", "")); // the rotated page comes out letter by letter
            }
            assertEquals(List.of(marker + "2", marker + "5", marker + "7"), texts);
            assertEquals(90, doc.getPage(1).getRotation(), "rotation is kept");
        }
        given().get("/api/v1/pieces/" + id + "/files/" + fileId + "/thumbnail")
                .then().statusCode(200).contentType("image/png");

        // the source is unchanged
        given().get("/api/v1/pieces/" + book.pieceId()).then().statusCode(200)
                .body("files[0].pageCount", is(8));
    }

    @Test
    void invalidRequests() throws IOException {
        Imported book = importBook("Invalid", "Ungültig" + UUID.randomUUID());
        given().contentType(ContentType.JSON).body(Map.of("title", "Nothing", "pages", List.of()))
                .when().post(url(book)).then().statusCode(400);
        given().contentType(ContentType.JSON).body(Map.of("title", "  ", "pages", List.of(1)))
                .when().post(url(book)).then().statusCode(400);
        given().contentType(ContentType.JSON).body(Map.of("title", "Beyond", "pages", List.of(8, 9)))
                .when().post(url(book)).then().statusCode(400).body("detail", containsString("outside pages 1–8"));
        given().contentType(ContentType.JSON).body(Map.of("title", "Other", "pages", List.of(1)))
                .when().post("/api/v1/pieces/" + book.pieceId() + "/files/" + UUID.randomUUID() + "/extract")
                .then().statusCode(404);
    }
}
