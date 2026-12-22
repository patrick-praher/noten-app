package io.github.patrickpraher.notenbank.service;

import io.github.patrickpraher.notenbank.api.model.MetadataField;
import io.github.patrickpraher.notenbank.metadata.Candidate;
import io.github.patrickpraher.notenbank.metadata.ChordProExtractor;
import io.github.patrickpraher.notenbank.metadata.Composers;
import io.github.patrickpraher.notenbank.metadata.ExtractionInput;
import io.github.patrickpraher.notenbank.metadata.FilenameExtractor;
import io.github.patrickpraher.notenbank.metadata.MetadataExtractor;
import io.github.patrickpraher.notenbank.metadata.PdfInfoExtractor;
import io.github.patrickpraher.notenbank.metadata.SheetPdf;
import io.github.patrickpraher.notenbank.metadata.TextLayerExtractor;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Stream;

import static io.github.patrickpraher.notenbank.api.model.MetadataField.*;
import static io.github.patrickpraher.notenbank.metadata.SheetPdf.Align.CENTER;
import static io.github.patrickpraher.notenbank.metadata.SheetPdf.Align.LEFT;
import static io.github.patrickpraher.notenbank.metadata.SheetPdf.Align.RIGHT;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;


/**
 * Test corpus for FR-11: PDFs laid out like real sheet music exports and scans, with the
 * suggestion expected to rank first per field and whether it is sure enough to be filled in
 * automatically. All extractors run together and are merged as in {@link MetadataService}.
 */
class ExtractionCorpusTest {

    /** best value of a field; auto = confidence ≥ the auto-apply threshold */
    record Expect(MetadataField field, String value, boolean auto) {
    }

    record Case(String name, String filename, SheetPdf pdf, int page, boolean wholeDocument, Set<String> library,
                List<Expect> expected, List<MetadataField> absent) {
        @Override
        public String toString() {
            return name;
        }
    }

    private static final List<MetadataExtractor> EXTRACTORS = List.of(new FilenameExtractor(), new PdfInfoExtractor(),
            new TextLayerExtractor(), new ChordProExtractor());
    private static final List<String> REPORT = new ArrayList<>();

    static Expect auto(MetadataField f, String v) {
        return new Expect(f, v, true);
    }

    static Expect suggest(MetadataField f, String v) {
        return new Expect(f, v, false);
    }

    static Case of(String name, String filename, SheetPdf pdf, List<Expect> expected, MetadataField... absent) {
        return new Case(name, filename, pdf, 1, true, Set.of(), expected, List.of(absent));
    }

    static Stream<Case> corpus() {
        return Stream.of(
                of("MuseScore export with document info", "Fur_Elise.pdf",
                        new SheetPdf().title("Für Elise").author("Ludwig van Beethoven")
                                .text("Für Elise", 24, CENTER, 70).text("Bagatelle in a-Moll, WoO 59", 12, CENTER, 100)
                                .text("Ludwig van Beethoven", 11, RIGHT, 125).text("Poco moto", 10, LEFT, 150).body(1),
                        List.of(auto(TITLE, "Für Elise"), auto(COMPOSER, "Ludwig van Beethoven"))),
                of("Composer - Title file name, abbreviated composer on the page", "Beethoven - Moonlight Sonata.pdf",
                        new SheetPdf().text("Sonata quasi una fantasia", 22, CENTER, 70).text("L. v. Beethoven", 11, RIGHT, 110).body(1),
                        List.of(auto(COMPOSER, "Ludwig van Beethoven"), auto(TITLE, "Moonlight Sonata"))),
                of("Artist - Title (Year), no text layer", "Simon & Garfunkel - The Sound of Silence (1964).pdf",
                        new SheetPdf(),
                        List.of(suggest(ARTIST, "Simon & Garfunkel"), suggest(TITLE, "The Sound of Silence"), auto(YEAR, "1964"))),
                of("Scanner: machine file name and junk info", "IMG_2041.pdf",
                        new SheetPdf().title("Scanned Document").author("admin"),
                        List.of(), TITLE, COMPOSER, ARTIST),
                of("Word export with login name as author", "Hallelujah Akkorde.pdf",
                        new SheetPdf().title("Microsoft Word - Hallelujah Akkorde.docx").author("pabs")
                                .text("Hallelujah", 16, CENTER, 60).text("Words and music by Leonard Cohen", 10, CENTER, 85)
                                .text("[C] I've heard there was a [Am] secret chord", 11, LEFT, 140)
                                .text("That [C] David played and it [Am] pleased the Lord", 11, LEFT, 160),
                        List.of(auto(TITLE, "Hallelujah Akkorde"), auto(COMPOSER, "Leonard Cohen"), auto(LYRICIST, "Leonard Cohen"))),
                of("Lead sheet with music, words, arranger and copyright", "Moon River.pdf",
                        new SheetPdf().text("Moon River", 22, CENTER, 60).text("from the film Breakfast at Tiffany's", 11, CENTER, 88)
                                .text("Music by Henry Mancini", 10, LEFT, 115).text("Words by Johnny Mercer", 10, RIGHT, 115)
                                .text("Arr. Anna Weber", 9, RIGHT, 130).body(1)
                                .text("© 1961 Famous Music Corporation. All rights reserved.", 7, CENTER, 810),
                        List.of(auto(TITLE, "Moon River"), auto(COMPOSER, "Henry Mancini"), auto(LYRICIST, "Johnny Mercer"),
                                auto(ARRANGER, "Anna Weber"), suggest(YEAR, "1961"))),
                of("Hymn with words credit right-aligned", "Amazing Grace.pdf",
                        new SheetPdf().text("Amazing Grace", 20, CENTER, 60).text("Words: John Newton", 10, RIGHT, 95)
                                .text("Traditional American melody", 10, LEFT, 95).body(1),
                        List.of(auto(TITLE, "Amazing Grace"), auto(LYRICIST, "John Newton")), COMPOSER),
                of("German choir setting: Melodie, Text, Satz", "Stille_Nacht_Gruber.pdf",
                        new SheetPdf().text("Stille Nacht, heilige Nacht", 20, CENTER, 60).text("Melodie: Franz Xaver Gruber", 10, RIGHT, 95)
                                .text("Text: Joseph Mohr", 10, LEFT, 95).text("Satz: Clara Fischer", 9, RIGHT, 110).body(1),
                        List.of(auto(TITLE, "Stille Nacht, heilige Nacht"), auto(COMPOSER, "Franz Xaver Gruber"),
                                auto(LYRICIST, "Joseph Mohr"), auto(ARRANGER, "Clara Fischer"))),
                of("Guitar piece: known composer, lifespan, accent only on the page", "Tarrega - Lagrima.pdf",
                        new SheetPdf().text("Lágrima", 22, CENTER, 60).text("Francisco Tárrega (1852–1909)", 10, RIGHT, 95).body(1),
                        List.of(auto(COMPOSER, "Francisco Tárrega"), auto(TITLE, "Lágrima"))),
                of("Track number and two composers in one credit", "01 - Yesterday.pdf",
                        new SheetPdf().text("Yesterday", 20, CENTER, 60)
                                .text("Words and Music by John Lennon and Paul McCartney", 9, RIGHT, 92).body(1),
                        List.of(auto(TITLE, "Yesterday"), auto(COMPOSER, "John Lennon"), auto(COMPOSER, "Paul McCartney"),
                                auto(LYRICIST, "John Lennon"), auto(LYRICIST, "Paul McCartney"))),
                of("Jazz standard: tempo mark, composer without lifespan, copyright", "Blue Bossa.pdf",
                        new SheetPdf().text("Blue Bossa", 20, CENTER, 60).text("Kenny Dorham", 10, RIGHT, 92)
                                .text("Medium Bossa q = 140", 10, LEFT, 110).body(1)
                                .text("Copyright © 1963 Second Floor Music", 7, CENTER, 810),
                        List.of(auto(TITLE, "Blue Bossa"), suggest(COMPOSER, "Kenny Dorham"), suggest(TEMPO, "140"),
                                suggest(YEAR, "1963"))),
                of("XMP only, slug file name with composer", "debussy-clair-de-lune.pdf",
                        new SheetPdf().xmp("Clair de Lune", "Claude Debussy"),
                        List.of(auto(TITLE, "Clair de Lune"), auto(COMPOSER, "Claude Debussy"))),
                of("Title wrapped over two lines", "sonate14.pdf",
                        new SheetPdf().text("Sonate Nr. 14", 24, CENTER, 60).text("cis-Moll", 24, CENTER, 90)
                                .text("Ludwig van Beethoven", 11, RIGHT, 120).body(1),
                        List.of(suggest(TITLE, "Sonate Nr. 14 cis-Moll"), suggest(COMPOSER, "Ludwig van Beethoven"))),
                of("Lyrics sheet without a dominant title", "Liedtext.pdf",
                        new SheetPdf().text("Kein Titel hier, nur Text in einer Zeile", 11, LEFT, 60)
                                .text("Und noch eine Zeile Text ohne Titel", 11, LEFT, 80)
                                .text("Und die dritte Zeile", 11, LEFT, 100),
                        List.of(suggest(TITLE, "Liedtext")), COMPOSER),
                new Case("Part of a split book: book info ignored, page 3 read", "Real Book.pdf",
                        new SheetPdf().pages(3).title("Real Book Vol. 1").author("Various")
                                .text(3, "Autumn Leaves", 20, CENTER, 60).text(3, "Joseph Kosma", 10, RIGHT, 92).body(3),
                        3, false, Set.of(),
                        List.of(auto(TITLE, "Autumn Leaves"), suggest(COMPOSER, "Joseph Kosma")), List.of(SUBTITLE)),
                of("Keywords become tags, subject a subtitle", "O du froehliche.pdf",
                        new SheetPdf().title("O du fröhliche").subject("Weihnachtslied für Chor").keywords("Weihnachten, Chor; SATB"),
                        List.of(auto(TITLE, "O du fröhliche"), suggest(SUBTITLE, "Weihnachtslied für Chor"), suggest(TAG, "Weihnachten"))),
                new Case("Title - Artist with the artist already in the library", "Wonderwall - Oasis.pdf",
                        new SheetPdf(), 1, true, Set.of("oasis"),
                        List.of(auto(TITLE, "Wonderwall"), auto(ARTIST, "Oasis")), List.of()),
                of("Surname in the file name, full name on the page", "Hoffmann - Abendlicht.pdf",
                        new SheetPdf().text("Abendlicht am See", 22, CENTER, 60).text("Music by Greta Hoffmann", 10, LEFT, 95).body(1),
                        List.of(auto(TITLE, "Abendlicht am See"), auto(COMPOSER, "Greta Hoffmann")), ARTIST),
                of("Arranger in the document info", "Greensleeves.pdf",
                        new SheetPdf().title("Greensleeves").author("arr. Greta Koch"),
                        List.of(auto(TITLE, "Greensleeves"), suggest(ARRANGER, "Greta Koch")), COMPOSER));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("corpus")
    void extracts(Case c) throws IOException {
        List<Candidate> merged = run(c);
        StringBuilder line = new StringBuilder(c.name() + "\n");
        merged.forEach(m -> line.append("    %-14s %-34s %.2f %s%n".formatted(m.field(), m.value(), m.confidence(), m.source())));
        REPORT.add(line.toString());

        for (Expect e : c.expected()) {
            Optional<Candidate> best = merged.stream().filter(m -> m.field() == e.field()).findFirst();
            if (best.isEmpty()) fail(c.name() + ": no " + e.field() + " found, expected " + e.value() + "\n" + line);
            // the expected value must rank first; values tied with it (two composers) count as first too
            Candidate found = merged.stream().filter(m -> m.field() == e.field() && m.value().equals(e.value())).findFirst()
                    .orElseThrow(() -> new AssertionError(c.name() + ": " + e.field() + " " + e.value() + " not found\n" + line));
            assertEquals(best.get().confidence(), found.confidence(), 1e-9, c.name() + ": best " + e.field() + "\n" + line);
            assertEquals(e.auto(), found.confidence() >= MetadataService.AUTO_APPLY,
                    c.name() + ": " + e.field() + " " + e.value() + " auto-applied? (" + found.confidence() + ")\n" + line);
        }
        for (MetadataField f : c.absent()) {
            assertTrue(merged.stream().noneMatch(m -> m.field() == f), c.name() + ": unexpected " + f + "\n" + line);
        }
    }

    private static List<Candidate> run(Case c) throws IOException {
        try (PDDocument pdf = c.pdf().load()) {
            ExtractionInput in = new ExtractionInput(c.wholeDocument() ? c.filename() : null, pdf, c.page(), c.wholeDocument(),
                    null, name -> Composers.isKnown(name) || c.library().contains(name.toLowerCase()));
            List<Candidate> all = new ArrayList<>();
            for (MetadataExtractor x : EXTRACTORS) all.addAll(x.extract(in));
            return MetadataService.merge(all);
        }
    }

    @AfterAll
    static void report() {
        System.out.println("---- extraction corpus ----\n" + String.join("", REPORT));
    }
}
