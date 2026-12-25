package io.github.patrickpraher.notenbank.web;

import io.quarkus.test.junit.QuarkusTest;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;

/** Text of all pages in the search, OCR for scans (#23), with a stand-in for Tesseract (fake-tesseract.sh). */
@QuarkusTest
class OcrTest {

    private static final Random RANDOM = new Random();

    /** A "scan": pages with only a drawing, no text layer */
    static byte[] scan(int pages) throws IOException {
        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            for (int i = 0; i < pages; i++) {
                PDPage page = new PDPage();
                doc.addPage(page);
                try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                    cs.addRect(50 + RANDOM.nextInt(400), 50 + RANDOM.nextInt(600), 40, 20); // unique content
                    cs.fill();
                }
            }
            doc.save(out);
            return out.toByteArray();
        }
    }

    static String importFile(String name, byte[] content, String type) {
        return given().multiPart("files", name, content, type)
                .when().post("/api/v1/pieces/import")
                .then().statusCode(200).extract().path("items[0].pieceId");
    }

    /** Waits for the background job: the piece turns up when searching for the word */
    static void awaitFound(String word, String pieceId) throws InterruptedException {
        for (int i = 0; i < 100; i++) {
            List<String> ids = given().queryParam("q", word).queryParam("size", 100).get("/api/v1/pieces")
                    .then().statusCode(200).extract().path("items.id");
            if (ids.contains(pieceId)) return;
            Thread.sleep(100);
        }
        fail("\"" + word + "\" did not find piece " + pieceId);
    }

    private static List<String> found(String word) {
        return given().queryParam("q", word).queryParam("size", 100).get("/api/v1/pieces")
                .then().statusCode(200).extract().path("items.id");
    }

    @Test
    void scannedPdfIsSearchableAndGivesSuggestions() throws Exception {
        String pieceId = importFile("scan-" + UUID.randomUUID() + ".pdf", scan(2), "application/pdf");
        int version = given().get("/api/v1/pieces/" + pieceId).then().extract().path("version");

        awaitFound("waldrand", pieceId);
        assertTrue(found("sonnenunterg").contains(pieceId), "prefix of a recognized word");
        // unsure words and noise stay out of the search
        assertFalse(found("xylophonia").contains(pieceId));

        // the scanned first page gives suggestions that wait for the user, the piece is unchanged
        List<Map<String, Object>> suggestions = given().get("/api/v1/pieces/" + pieceId + "/metadata-suggestions")
                .then().statusCode(200).extract().path("");
        assertTrue(suggestions.stream().anyMatch(s -> "TITLE".equals(s.get("field")) && "Abendlicht".equals(s.get("value"))
                && "OCR".equals(s.get("source")) && "PENDING".equals(s.get("status"))), suggestions.toString());
        assertTrue(suggestions.stream().anyMatch(s -> "COMPOSER".equals(s.get("field")) && "Greta Hoffmann".equals(s.get("value"))
                && "OCR".equals(s.get("source"))), suggestions.toString());
        given().get("/api/v1/pieces/" + pieceId).then()
                .body("version", is(version))
                .body("title", startsWith("scan-"));
    }

    @Test
    void textLayerOfAllPagesIsSearchable() throws Exception {
        String word = randomWord();
        byte[] pdf = ImportResourceTest.pdf("Strophe " + word, 3);
        String pieceId = importFile("liederbuch-" + UUID.randomUUID() + ".pdf", pdf, "application/pdf");
        awaitFound(word, pieceId);
        given().get("/api/v1/pieces/" + pieceId + "/metadata-suggestions").then()
                .body("source", not(hasItem("OCR")));
    }

    @Test
    void scannedImageIsRecognized() throws Exception {
        BufferedImage image = new BufferedImage(200, 280, BufferedImage.TYPE_BYTE_GRAY);
        image.setRGB(RANDOM.nextInt(200), RANDOM.nextInt(280), 0xffffff);
        ByteArrayOutputStream png = new ByteArrayOutputStream();
        ImageIO.write(image, "png", png);
        String pieceId = importFile("foto-" + UUID.randomUUID() + ".png", png.toByteArray(), "image/png");
        awaitFound("abendlicht", pieceId);
    }

    private static String randomWord() {
        StringBuilder b = new StringBuilder("kuckuck");
        for (int i = 0; i < 8; i++) b.append((char) ('a' + RANDOM.nextInt(26)));
        return b.toString();
    }
}
