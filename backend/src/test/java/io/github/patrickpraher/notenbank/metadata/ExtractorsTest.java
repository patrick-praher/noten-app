package io.github.patrickpraher.notenbank.metadata;

import io.github.patrickpraher.notenbank.api.model.MetadataField;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Optional;

import static io.github.patrickpraher.notenbank.api.model.MetadataField.*;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ExtractorsTest {

    @Test
    void keys() {
        assertEquals(Optional.of("G"), Values.key("G major"));
        assertEquals(Optional.of("G"), Values.key("G-Dur"));
        assertEquals(Optional.of("Em"), Values.key("e-moll"));
        assertEquals(Optional.of("Em"), Values.key("E minor"));
        assertEquals(Optional.of("F#m"), Values.key("F♯ min"));
        assertEquals(Optional.of("Bb"), Values.key("B♭"));
        assertEquals(Optional.of("F#"), Values.key("Fis"));
        assertEquals(Optional.of("Eb"), Values.key("Es"));
        assertEquals(Optional.of("Am"), Values.key("Am"));
        assertEquals(Optional.of("C"), Values.key("Cmaj"));
        assertEquals(Optional.empty(), Values.key("H7sus4"));
        assertEquals(Optional.empty(), Values.key("Allegro"));
    }

    @Test
    void namesAndArtists() {
        assertEquals(List.of("John Lennon", "Paul McCartney"), Values.names("John Lennon and Paul McCartney"));
        assertEquals(List.of("Ludwig van Beethoven"), Values.names("Ludwig van Beethoven (1770–1827)"));
        assertEquals(List.of("Henry Mancini"), Values.names("Henry Mancini © 1961 Famous Music"));
        assertEquals(List.of(), Values.names("pabs"), "login names are not names");
        assertEquals(List.of("Simon & Garfunkel"), Values.artists("Simon & Garfunkel"));
        assertEquals(List.of("AC/DC"), Values.artists("AC/DC"));
        assertEquals(List.of("Daft Punk", "Pharrell Williams"), Values.artists("Daft Punk feat. Pharrell Williams"));
    }

    @Test
    void validation() {
        assertTrue(Values.valid(YEAR, "1964"));
        assertFalse(Values.valid(YEAR, "964"));
        assertFalse(Values.valid(TEMPO, "999"));
        assertFalse(Values.valid(KEY, "H"));
        assertTrue(Values.valid(TIME_SIGNATURE, "6/8"));
        assertFalse(Values.valid(TITLE, "x".repeat(301)));
    }

    @Test
    void fileNames() {
        assertEquals("99 Luftballons", best(file("99 Luftballons.pdf"), TITLE), "a number that is part of the title stays");
        assertEquals("Yesterday", best(file("01. Yesterday.pdf"), TITLE));
        assertEquals("Moon River", best(file("moon-river.pdf"), TITLE));
        assertEquals("Moon River", best(file("Moon River (sheet music).pdf"), TITLE));
        assertEquals("Für Elise", best(file("Für_Elise_Beethoven.pdf"), TITLE));
        assertEquals("Ludwig van Beethoven", best(file("Für_Elise_Beethoven.pdf"), COMPOSER));
        assertEquals(List.of(), file("DSC_0042.pdf"));
        assertEquals(List.of(), file("Scan 3.pdf"));
    }

    @Test
    void chordPro() {
        List<Candidate> c = new ChordProExtractor().extract(ExtractionInput.ofChordPro("""
                {title: Morning Light}
                {artist: The Lanterns}
                {key: e-moll}
                {tempo: 96}
                {time: 6/8}
                {meta: year 2019}
                [Em]Morning comes so [C]slowly
                """));
        assertEquals("Morning Light", best(c, TITLE));
        assertEquals("The Lanterns", best(c, ARTIST));
        assertEquals("Em", best(c, KEY));
        assertEquals("96", best(c, TEMPO));
        assertEquals("6/8", best(c, TIME_SIGNATURE));
        assertEquals("2019", best(c, YEAR));

        List<Candidate> tab = new ChordProExtractor().extract(ExtractionInput.ofChordPro("""
                Artist: Anna Bauer
                Key: G
                Capo: 2

                G        D
                Some invented words
                """));
        assertEquals("Anna Bauer", best(tab, ARTIST));
        assertEquals("G", best(tab, KEY));
    }

    private static List<Candidate> file(String name) {
        return new FilenameExtractor().extract(ExtractionInput.ofFilename(name));
    }

    private static String best(List<Candidate> candidates, MetadataField field) {
        return candidates.stream().filter(c -> c.field() == field)
                .max((a, b) -> Double.compare(a.confidence(), b.confidence()))
                .map(Candidate::value).orElse(null);
    }
}
