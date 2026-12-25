package io.github.patrickpraher.notenbank.metadata;

import io.github.patrickpraher.notenbank.api.model.MetadataField;
import io.github.patrickpraher.notenbank.api.model.SuggestionSource;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/** Tesseract TSV as it came for an invented scanned page (A4 at 300 dpi) */
class OcrTextTest {

    private static String tsv(String... words) {
        StringBuilder b = new StringBuilder("level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext\n");
        b.append("1\t1\t0\t0\t0\t0\t0\t0\t2480\t3508\t-1\t\n");
        for (String w : words) {
            String[] c = w.split(" ");
            b.append("5\t1\t").append(c[0]).append("\t1\t1\t1\t").append(c[1]).append('\t').append(c[2]).append('\t')
                    .append(c[3]).append('\t').append(c[4]).append('\t').append(c[5]).append('\t').append(c[6]).append('\n');
        }
        return b.toString();
    }

    private static final String PAGE = tsv(
            "1 737 300 557 110 91.6 Morgenlied", "1 1328 329 142 56 96.7 am", "1 1502 300 243 85 96.9 Bach",
            "2 252 532 100 34 96.7 Text:", "2 370 530 87 36 96.4 Paul", "2 474 530 99 36 96.1 Seidl",
            "2 1747 520 136 36 96.0 Musik:", "2 1902 521 109 35 96.1 Greta", "2 2025 520 205 36 96.0 Hoffmann",
            "3 220 950 140 34 93.0 Früh", "3 380 950 80 34 92.0 am", "3 480 950 220 34 91.0 Morgen",
            "4 300 1400 30 30 31.0 o", "4 400 1400 280 30 52.0 Xylophonia", "4 700 1400 60 30 20.0 ~=#");

    @Test
    void layoutGivesTitleAndCredits() {
        List<Candidate> found = OcrText.parse(PAGE, 2480, 3508, 300).metadata();
        assertTrue(found.stream().allMatch(c -> c.source() == SuggestionSource.OCR));
        assertTrue(found.contains(candidate(found, MetadataField.TITLE, "Morgenlied am Bach")), found.toString());
        assertTrue(found.contains(candidate(found, MetadataField.COMPOSER, "Greta Hoffmann")), found.toString());
        assertTrue(found.contains(candidate(found, MetadataField.LYRICIST, "Paul Seidl")), found.toString());
    }

    @Test
    void searchTextKeepsSureWords() {
        String text = OcrText.parse(PAGE, 2480, 3508, 300).searchText();
        assertTrue(text.contains("Morgenlied") && text.contains("Früh") && text.contains("Hoffmann"), text);
        assertFalse(text.contains("Xylophonia"), "unsure");
        assertFalse(text.contains("~") || text.matches(".*\\bo\\b.*") || text.contains(" am "), text);
    }

    private static Candidate candidate(List<Candidate> found, MetadataField field, String value) {
        return found.stream().filter(c -> c.field() == field && c.value().equals(value)).findFirst().orElse(null);
    }
}
