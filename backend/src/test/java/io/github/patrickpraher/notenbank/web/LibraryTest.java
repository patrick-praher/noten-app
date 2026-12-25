package io.github.patrickpraher.notenbank.web;

import io.github.patrickpraher.notenbank.metadata.SheetPdf;
import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

@QuarkusTest
class LibraryTest {

    private static final ObjectMapper JSON = new ObjectMapper();

    @Test
    void exportThenImportGivesTheSameLibrary() throws IOException {
        String marker = UUID.randomUUID().toString().substring(0, 8);
        // a PDF piece with metadata, favourite, settings, annotations
        byte[] pdf = new SheetPdf().title("Backup " + marker).pages(3).bytes();
        String sheet = given().multiPart("files", "Backup_" + marker + ".pdf", pdf, "application/pdf")
                .post("/api/v1/pieces/import").then().statusCode(200).extract().path("items[0].pieceId");
        int version = given().get("/api/v1/pieces/" + sheet).then().extract().path("version");
        given().contentType(ContentType.JSON).header("If-Match", "\"" + version + "\"")
                .body(Map.of("title", "Backup " + marker, "type", "SHEET", "composers", List.of("Ida Klein"), "key", "D", "tempo", 96,
                        "tags", List.of("Probe")))
                .put("/api/v1/pieces/" + sheet).then().statusCode(200);
        given().put("/api/v1/pieces/" + sheet + "/favourite").then().statusCode(204);
        given().contentType(ContentType.JSON).body(Map.of("lastPage", 2, "halfPage", true,
                        "links", List.of(Map.of("page", 2, "x", 0.9, "y", 0.8, "targetPage", 0, "targetY", 0.2, "label", "D.S."))))
                .put("/api/v1/pieces/" + sheet + "/settings").then().statusCode(200);
        given().contentType(ContentType.JSON).body(List.of(Map.of("id", "main", "name", "Meine", "visible", true)))
                .put("/api/v1/pieces/" + sheet + "/annotations/layers").then().statusCode(200);
        given().contentType(ContentType.JSON).body(Map.of("page", 1, "items", List.of(Map.of("id", "a", "layer", "main", "kind", "STAMP",
                        "x", 300, "y", 200, "text", "ff"))))
                .put("/api/v1/pieces/" + sheet + "/annotations/pages/1").then().statusCode(200);
        // a chord sheet with a tuning
        String song = given().contentType(ContentType.JSON).body(Map.of("title", "Lied " + marker, "type", "CHORD_SHEET"))
                .post("/api/v1/pieces").then().statusCode(201).extract().path("id");
        given().contentType(ContentType.JSON).body(Map.of("source", "[G]Text " + marker + " [C]mehr [D]Text [G]"))
                .put("/api/v1/pieces/" + song + "/chordsheet").then().statusCode(200);
        given().contentType(ContentType.JSON).body(Map.of("tuning", "DROP_D"))
                .put("/api/v1/pieces/" + song + "/chordsheet/tuning").then().statusCode(200);
        // a recording and a video
        given().multiPart("file", "Probe.mp3", MediaTest.mp3(3000, 7), "audio/mpeg").post("/api/v1/pieces/" + sheet + "/media")
                .then().statusCode(201);
        given().contentType(ContentType.JSON).body(Map.of("url", "https://youtu.be/abcDEF123_-?t=10", "title", "Vorbild"))
                .post("/api/v1/pieces/" + song + "/media/links").then().statusCode(201);
        // a setlist and a saved search
        given().contentType(ContentType.JSON).body(Map.of("name", "Konzert " + marker, "date", "2027-01-15",
                        "entries", List.of(Map.of("pieceId", song, "notes", "Capo 2"), Map.of("pieceId", sheet))))
                .post("/api/v1/setlists").then().statusCode(201);
        given().contentType(ContentType.JSON).body(Map.of("name", "Probe " + marker, "filter", Map.of("tag", "Probe")))
                .post("/api/v1/collections").then().statusCode(201);

        JsonNode before = normalized(JSON.readTree(given().get("/api/v1/library/manifest").then().log().ifValidationFails().statusCode(200).extract().asByteArray()));
        byte[] zip = given().get("/api/v1/library/export").then().statusCode(200)
                .contentType("application/zip").header("Content-Disposition", startsWith("attachment; filename=\"notenbank-"))
                .extract().asByteArray();
        Map<String, byte[]> entries = unzip(zip);
        assertTrue(entries.containsKey("notenbank-export.json"));
        assertTrue(entries.keySet().stream().anyMatch(k -> k.startsWith("files/")), "the sheet files are in the ZIP");

        deleteEverything();
        given().get("/api/v1/pieces").then().body("totalItems", is(0));

        int pieces = before.get("pieces").size();
        given().multiPart("file", "backup.zip", zip, "application/zip").post("/api/v1/library/import").then().statusCode(200)
                .body("pieces", is(pieces)).body("skippedPieces", is(0)).body("warnings", empty())
                .body("setlists", is(before.get("setlists").size())).body("collections", is(before.get("collections").size()));

        JsonNode after = normalized(JSON.readTree(given().get("/api/v1/library/manifest").then().extract().asByteArray()));
        assertEquals(before, after);
        String restored = given().queryParam("q", "Backup " + marker).get("/api/v1/pieces").then().extract().path("items[0].id");
        String media = given().get("/api/v1/pieces/" + restored + "/media").then().body("title", contains("Probe")).extract().path("[0].id");
        assertArrayEquals(MediaTest.mp3(3000, 7),
                given().get("/api/v1/pieces/" + restored + "/media/" + media + "/content").then().statusCode(200).extract().asByteArray());

        // importing the same file again adds nothing
        given().multiPart("file", "backup.zip", zip, "application/zip").post("/api/v1/library/import").then().statusCode(200)
                .body("pieces", is(0)).body("skippedPieces", is(pieces)).body("setlists", is(0)).body("collections", is(0));
    }

    @Test
    void rejectsWhatIsNotAnExport() throws IOException {
        given().multiPart("file", "x.zip", "kein zip".getBytes(), "application/zip").post("/api/v1/library/import").then().statusCode(400);
        given().multiPart("file", "x.zip", zipOf(Map.of("readme.txt", "hallo".getBytes())), "application/zip")
                .post("/api/v1/library/import").then().statusCode(400).body("detail", containsString("notenbank-export.json"));
        given().multiPart("file", "x.zip", zipOf(Map.of("notenbank-export.json",
                        "{\"format\":\"notenbank-library\",\"version\":2,\"exportedAt\":\"2027-01-01T00:00:00Z\",\"pieces\":[],\"setlists\":[],\"collections\":[]}".getBytes())),
                "application/zip").post("/api/v1/library/import").then().statusCode(400);
        // a file whose content does not match its hash is reported, the rest goes on
        String sha = "0".repeat(64);
        String manifest = "{\"format\":\"notenbank-library\",\"version\":1,\"exportedAt\":\"2027-01-01T00:00:00Z\",\"setlists\":[],\"collections\":[],"
                + "\"pieces\":[{\"id\":\"" + UUID.randomUUID() + "\",\"title\":\"Kaputt\",\"type\":\"SHEET\",\"files\":[{\"sha256\":\"" + sha
                + "\",\"filename\":\"k.pdf\",\"mimeType\":\"application/pdf\"}]}]}";
        given().multiPart("file", "x.zip", zipOf(Map.of("notenbank-export.json", manifest.getBytes(), "files/" + sha, new SheetPdf().bytes())),
                "application/zip").post("/api/v1/library/import").then().statusCode(200)
                .body("pieces", is(0)).body("warnings[0]", containsString("damaged"));
    }

    /** Ids and times differ after an import; what they link stays the same. */
    private static JsonNode normalized(JsonNode manifest) {
        ObjectNode m = (ObjectNode) manifest.deepCopy();
        m.remove("exportedAt");
        m.remove("preferences"); // not replaced when there are some already
        Map<String, String> keys = new HashMap<>();
        List<JsonNode> pieces = new ArrayList<>();
        for (JsonNode p : m.get("pieces")) {
            ObjectNode copy = (ObjectNode) p.deepCopy();
            String id = copy.remove("id").asString();
            keys.put(id, copy.toString());
            pieces.add(copy);
        }
        pieces.sort(Comparator.comparing(JsonNode::toString));
        ArrayNode sortedPieces = m.putArray("pieces");
        pieces.forEach(sortedPieces::add);
        for (JsonNode s : m.get("setlists")) {
            for (JsonNode e : s.get("entries")) ((ObjectNode) e).put("pieceId", keys.get(e.get("pieceId").asString()));
        }
        return m;
    }

    private static void deleteEverything() {
        List<String> ids;
        while (!(ids = given().queryParam("size", 200).get("/api/v1/pieces").then().extract().jsonPath().getList("items.id")).isEmpty()) {
            for (String id : ids) given().delete("/api/v1/pieces/" + id).then().statusCode(204);
        }
        for (String id : given().get("/api/v1/setlists").then().extract().jsonPath().<String>getList("id")) {
            given().delete("/api/v1/setlists/" + id).then().statusCode(204);
        }
        for (String id : given().get("/api/v1/collections").then().extract().jsonPath().<String>getList("id")) {
            given().delete("/api/v1/collections/" + id).then().statusCode(204);
        }
    }

    private static Map<String, byte[]> unzip(byte[] zip) throws IOException {
        Map<String, byte[]> out = new HashMap<>();
        try (ZipInputStream in = new ZipInputStream(new ByteArrayInputStream(zip))) {
            ZipEntry e;
            while ((e = in.getNextEntry()) != null) out.put(e.getName(), in.readAllBytes());
        }
        return out;
    }

    private static byte[] zipOf(Map<String, byte[]> files) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes)) {
            for (var f : files.entrySet()) {
                zip.putNextEntry(new ZipEntry(f.getKey()));
                zip.write(f.getValue());
                zip.closeEntry();
            }
        }
        return bytes.toByteArray();
    }
}
