package io.github.patrickpraher.notenbank.metadata;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class KeyDetectorTest {

    private static String key(String song) {
        return KeyDetector.detect(song).map(KeyDetector.Key::name).orElse(null);
    }

    @Test
    void majorKeysFromTypicalProgressions() {
        assertEquals("G", key("[G]Über die [D/F#]Felder [Em]geht der [C]Weg [G]Sonne [D]Wind [C]Sommer[G]weg [Am7]immer [D7]weiter [G]"));
        assertEquals("C", key("[C]a [Am]b [F]c [G7]d [C]e"));
        assertEquals("D", key("[D]a [G]b [A]c [Bm]d [G]e [A7]f [D]g"));
        assertEquals("Bb", key("[Bb]a [Eb]b [F]c [Gm]d [Bb]e"));
        // rock with bVII
        assertEquals("A", key("[A]a [G]b [D]c [A]d [G]e [D]f [A]"));
    }

    @Test
    void minorKeysWhenTheSongCentresOnTheMinorChord() {
        assertEquals("Am", key("[Am]a [Dm]b [E7]c [Am]d [F]e [G]f [C]g [E]h [Am]"));
        assertEquals("Em", key("[Em]a [C]b [G]c [D]d [Em]e [B7]f [Em]"));
        assertEquals("F#m", key("[F#m]a [D]b [A]c [E]d [F#m]"));
    }

    @Test
    void ignoresTabsAndGarbage() {
        String song = "{start_of_tab}\n[Eb]|---3---|\n{end_of_tab}\n[C]a [F]b [G]c [C]d [N.C.] [x]";
        assertEquals("C", key(song));
        assertNull(key("[C]nur [G]zwei"));
        assertEquals(11, KeyDetector.parse("Hm7").orElseThrow().root());
    }

    @Test
    void confidenceStaysBelowAWrittenKey() {
        var k = KeyDetector.detect("[G]a [C]b [D]c [G]d [Em]e [C]f [D7]g [G]h [C]i [G]j [D]k [G]l [Am]m [D]n [G]o [C]p [G]").orElseThrow();
        assertTrue(k.confidence() >= 0.3 && k.confidence() <= 0.65, "confidence " + k.confidence());
    }
}
