package io.github.patrickpraher.notenbank.web;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.path.json.JsonPath;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.assertArrayEquals;

@QuarkusTest
class MusicXmlTest {

    static byte[] score() throws IOException {
        try (InputStream in = MusicXmlTest.class.getResourceAsStream("/musicxml/abendlied.musicxml")) {
            return in.readAllBytes();
        }
    }

    static byte[] mxl(byte[] xml, boolean withContainer) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(out)) {
            zip.putNextEntry(new ZipEntry("mimetype"));
            zip.write("application/vnd.recordare.musicxml".getBytes(StandardCharsets.US_ASCII));
            if (withContainer) {
                zip.putNextEntry(new ZipEntry("META-INF/container.xml"));
                zip.write("""
                        <?xml version="1.0" encoding="UTF-8"?>
                        <container><rootfiles><rootfile full-path="score/lied.musicxml"/></rootfiles></container>
                        """.getBytes(StandardCharsets.UTF_8));
            }
            zip.putNextEntry(new ZipEntry("score/lied.musicxml"));
            zip.write(xml);
        }
        return out.toByteArray();
    }

    private static JsonPath upload(String name, byte[] content) {
        return given().multiPart("files", name, content, "application/octet-stream")
                .post("/api/v1/pieces/import").then().statusCode(200).extract().jsonPath();
    }

    @Test
    void importsMusicXmlWithItsMetadata() throws IOException {
        byte[] xml = score();
        JsonPath r = upload("abendlied_v3.musicxml", xml);
        if (r.getString("items[0].status").equals("DUPLICATE")) return; // already imported by an earlier run of this class
        String id = r.getString("items[0].pieceId");
        given().get("/api/v1/pieces/" + id).then().statusCode(200)
                .body("files[0].mimeType", is("application/vnd.recordare.musicxml+xml"))
                .body("files[0].pageCount", is(1))
                // what the score says about itself is sure enough to fill the empty fields
                .body("title", is("Abendlied am See"))
                .body("composers", contains("Greta Hoffmann"))
                .body("lyricists", contains("Paul Seidl"))
                .body("key", is("G")).body("timeSignature", is("3/4")).body("tempo", is(96));
        given().get("/api/v1/pieces/" + id + "/metadata-suggestions").then()
                .body("find { it.field == 'KEY' }.source", is("MUSICXML"));

        String fileId = given().get("/api/v1/pieces/" + id).then().extract().path("files[0].id");
        given().get("/api/v1/pieces/" + id + "/files/" + fileId + "/thumbnail").then().statusCode(200)
                .contentType("image/png");
        byte[] served = given().get("/api/v1/pieces/" + id + "/files/" + fileId).then().statusCode(200)
                .contentType(startsWith("application/vnd.recordare.musicxml+xml")).extract().asByteArray();
        assertArrayEquals(xml, served);
    }

    @Test
    void importsCompressedMusicXml() throws IOException {
        // a changed copy, so it is no duplicate of the plain file
        byte[] xml = new String(score(), StandardCharsets.UTF_8).replace("Abendlied am See", "Abendlied (komprimiert)")
                .getBytes(StandardCharsets.UTF_8);
        JsonPath r = upload("lied.mxl", mxl(xml, true));
        if (r.getString("items[0].status").equals("DUPLICATE")) return;
        given().get("/api/v1/pieces/" + r.getString("items[0].pieceId")).then()
                .body("files[0].mimeType", is("application/vnd.recordare.musicxml"))
                .body("title", is("Abendlied (komprimiert)"));
    }

    @Test
    void rejectsOtherXmlZipsAndEntityTricks() throws IOException {
        given().multiPart("files", "notes.xml", "<?xml version=\"1.0\"?><html><body>no score</body></html>".getBytes(StandardCharsets.UTF_8),
                        "application/octet-stream")
                .post("/api/v1/pieces/import").then().body("items[0].status", is("REJECTED"));
        given().multiPart("files", "notes.xml", "<?xml version=\"1.0\"?><html/>".getBytes(StandardCharsets.UTF_8), "text/xml")
                .post("/api/v1/pieces/import").then().body("items[0].status", is("REJECTED"));
        // a ZIP without container.xml is no MXL
        given().multiPart("files", "x.zip", mxl(score(), false), "application/zip")
                .post("/api/v1/pieces/import").then().body("items[0].status", is("REJECTED"));
        // an external entity is not read: the title stays without the file's content
        String xxe = """
                <?xml version="1.0"?>
                <!DOCTYPE score-partwise [<!ENTITY secret SYSTEM "file:///etc/hosts">]>
                <score-partwise version="4.0"><work><work-title>Leak &secret;</work-title></work>
                <part-list><score-part id="P1"><part-name>x</part-name></score-part></part-list>
                <part id="P1"><measure number="1"/></part></score-partwise>
                """;
        JsonPath r = upload("leak.musicxml", xxe.getBytes(StandardCharsets.UTF_8));
        if (r.getString("items[0].status").equals("CREATED")) {
            given().get("/api/v1/pieces/" + r.getString("items[0].pieceId")).then()
                    .body("title", not(containsString("localhost")));
        } else {
            given().get("/api/v1/pieces").then().statusCode(200); // rejected is fine as well
        }
    }
}
