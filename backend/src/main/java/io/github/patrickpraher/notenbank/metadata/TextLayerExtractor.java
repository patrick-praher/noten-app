package io.github.patrickpraher.notenbank.metadata;

import io.github.patrickpraher.notenbank.api.model.MetadataField;
import io.github.patrickpraher.notenbank.api.model.SuggestionSource;
import jakarta.enterprise.context.ApplicationScoped;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.pdfbox.text.TextPosition;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Heuristics on the text layer of the first page of a piece, as engraved sheet music is laid out:
 * the title is the largest text near the top, the composer stands right-aligned below it, credit
 * lines say "Words and music by …" or "Arr. …", the copyright notice at the bottom has a year and
 * the tempo mark reads "♩ = 120". Scans without a text layer give nothing (OCR is FR-12).
 */
@ApplicationScoped
public class TextLayerExtractor implements MetadataExtractor {

    private static final SuggestionSource SRC = SuggestionSource.TEXT_LAYER;

    private static final String BY = "\\s*(?:by|von|:|-)?\\s*";
    private static final Pattern WORDS_AND_MUSIC = Pattern.compile("(?i)^(?:words\\s*(?:and|&)\\s*music|music\\s*(?:and|&)\\s*(?:words|lyrics)"
            + "|text\\s*(?:und|&)\\s*musik|worte\\s*und\\s*weise|t\\s*\\+\\s*m|t\\s*&\\s*m)" + BY + "(.+)$");
    private static final Pattern MUSIC = Pattern.compile("(?i)^(?:music|musik|melodie|weise|composed|komponiert|composer|komponist)"
            + "\\s*(?:by|von|:)\\s*(.+)$");
    private static final Pattern LYRICS = Pattern.compile("(?i)^(?:words|lyrics|text|worte|dichtung|lyricist|texter)\\s*(?:by|von|:)\\s*(.+)$");
    private static final Pattern ARRANGER = Pattern.compile("(?i)^(?:arr\\.|arr:|arranged(?:\\s+for\\s+[^:]+?)?\\s+by|arrangement\\s*(?:by|von|:)"
            + "|bearb\\.|bearbeitung\\s*(?:von|:)|satz\\s*(?:von|:)|setting\\s+by)\\s*:?\\s*(.+)$");
    /** "Music by A, lyrics by B" holds two credits */
    private static final Pattern CREDIT_SPLIT = Pattern.compile("(?i)\\s*[,;]\\s*(?=(?:words|lyrics|text|music|musik|arr)\\b)");
    private static final Pattern COPYRIGHT = Pattern.compile("(?i)(?:©|\\(c\\)|copyright|℗)\\s*(?:by\\s*)?((?:1[6-9]|20)\\d{2})");
    private static final Pattern TEMPO = Pattern.compile("(?:[♩𝅘𝅥]|\\bq|\\bJ)\\s*=\\s*(?:c(?:a)?\\.?\\s*)?(\\d{2,3})\\b"
            + "|(?i)\\b(?:tempo|bpm)\\s*[:=]?\\s*(\\d{2,3})\\b");
    private static final Pattern LIFESPAN = Pattern.compile("\\(?\\s*[*†]?\\s*\\d{4}\\s*[-–—]\\s*[†]?\\s*\\d{4}\\s*\\)?");

    /** A run of text on one baseline, with its largest font size and horizontal extent */
    record Line(String text, float size, float xMin, float xMax, float y) {
    }

    @Override
    public List<Candidate> extract(ExtractionInput in) throws IOException {
        List<Candidate> out = new ArrayList<>();
        if (in.pdf() == null || in.page() > in.pdf().getNumberOfPages()) {
            return out;
        }
        PDPage page = in.pdf().getPage(in.page() - 1);
        PDRectangle box = page.getCropBox();
        List<Line> lines = lines(in, box);
        if (lines.isEmpty()) {
            return out;
        }
        analyse(lines, box.getWidth(), box.getHeight(), out);
        return out;
    }

    /** The heuristics on lines found elsewhere (OCR), with the given source */
    static List<Candidate> analyse(List<Line> lines, float width, float height, SuggestionSource source, double factor) {
        List<Candidate> out = new ArrayList<>();
        if (!lines.isEmpty()) {
            analyse(lines, width, height, out);
        }
        return out.stream().map(c -> new Candidate(c.field(), c.value(), c.confidence() * factor, source)).toList();
    }

    static void analyse(List<Line> lines, float width, float height, List<Candidate> out) {
        float median = median(lines);
        List<Line> top = lines.stream().filter(l -> l.y() < height * 0.4f).toList();

        Line title = title(top, median, out);

        boolean copyrightFound = false;
        boolean tempoFound = false;
        for (Line line : lines) {
            for (String part : CREDIT_SPLIT.split(line.text())) {
                credits(Values.clean(part), out);
            }
            Matcher c = COPYRIGHT.matcher(line.text());
            if (!copyrightFound && c.find()) {
                out.add(new Candidate(MetadataField.YEAR, c.group(1), 0.55, SRC));
                copyrightFound = true;
            }
            Matcher t = TEMPO.matcher(line.text());
            if (!tempoFound && line.y() < height * 0.5f && t.find()) {
                out.add(new Candidate(MetadataField.TEMPO, t.group(1) != null ? t.group(1) : t.group(2), 0.6, SRC));
                tempoFound = true;
            }
        }

        // right-aligned name(s) near the top: the composer, as engravers place it
        for (Line line : top) {
            if (line == title || line.xMin() < width * 0.5f || line.xMax() < width * 0.8f || isCredit(line.text())) {
                continue;
            }
            boolean lifespan = LIFESPAN.matcher(line.text()).find();
            String text = Values.clean(LIFESPAN.matcher(line.text()).replaceAll(" "));
            Optional<String> famous = Composers.fullName(text);
            if (famous.isPresent()) {
                out.add(new Candidate(MetadataField.COMPOSER, famous.get(), 0.7, SRC));
            } else if (Values.nameLike(text)) {
                out.add(new Candidate(MetadataField.COMPOSER, text, lifespan ? 0.6 : 0.45, SRC));
            }
        }
    }

    /** The largest line near the top, if clearly larger than the body text; wrapped titles are joined. */
    private static Line title(List<Line> top, float median, List<Candidate> out) {
        Optional<Line> largest = top.stream().filter(l -> l.text().matches(".*\\p{L}{2}.*") && !isCredit(l.text()))
                .max(Comparator.comparingDouble(Line::size));
        if (largest.isEmpty() || largest.get().size() < median * 1.25f) {
            return null;
        }
        Line first = largest.get();
        List<Line> same = top.stream().filter(l -> Math.abs(l.size() - first.size()) < 0.5f)
                .sorted(Comparator.comparingDouble(Line::y)).toList();
        StringBuilder text = new StringBuilder();
        Line previous = null;
        for (Line l : same) {
            if (previous != null && l.y() - previous.y() > first.size() * 1.8f) break;
            if (previous == null && l != same.getFirst()) continue;
            text.append(text.isEmpty() ? "" : " ").append(l.text());
            previous = l;
        }
        String value = Values.titleCase(Values.clean(text.toString()));
        if (value.length() >= 2 && value.length() <= 120) {
            // a title that dominates the page is what engravers do; merely larger text is less certain
            double confidence = first.size() >= median * 1.6f ? 0.78 : 0.65;
            out.add(new Candidate(MetadataField.TITLE, value, same.size() > 1 ? confidence - 0.08 : confidence, SRC));
        }
        return first;
    }

    private static void credits(String text, List<Candidate> out) {
        Matcher m;
        if ((m = WORDS_AND_MUSIC.matcher(text)).matches()) {
            for (String n : Values.names(m.group(1))) {
                out.add(new Candidate(MetadataField.COMPOSER, n, 0.8, SRC));
                out.add(new Candidate(MetadataField.LYRICIST, n, 0.8, SRC));
            }
        } else if ((m = MUSIC.matcher(text)).matches()) {
            for (String n : Values.names(m.group(1))) out.add(new Candidate(MetadataField.COMPOSER, n, 0.8, SRC));
        } else if ((m = LYRICS.matcher(text)).matches()) {
            for (String n : Values.names(m.group(1))) out.add(new Candidate(MetadataField.LYRICIST, n, 0.8, SRC));
        } else if ((m = ARRANGER.matcher(text)).matches()) {
            for (String n : Values.names(m.group(1))) out.add(new Candidate(MetadataField.ARRANGER, n, 0.8, SRC));
        }
    }

    private static boolean isCredit(String text) {
        String t = Values.clean(text);
        return WORDS_AND_MUSIC.matcher(t).matches() || MUSIC.matcher(t).matches() || LYRICS.matcher(t).matches()
                || ARRANGER.matcher(t).matches() || COPYRIGHT.matcher(t).find();
    }

    private static float median(List<Line> lines) {
        List<Float> sizes = lines.stream().map(Line::size).sorted().toList();
        return sizes.get(sizes.size() / 2);
    }

    private static List<Line> lines(ExtractionInput in, PDRectangle box) throws IOException {
        List<Line> words = new ArrayList<>();
        PDFTextStripper stripper = new PDFTextStripper() {
            @Override
            protected void writeString(String text, List<TextPosition> positions) {
                // called once per word
                String t = text.strip();
                if (t.isEmpty() || positions.isEmpty()) return;
                float size = 0;
                for (TextPosition p : positions) size = Math.max(size, p.getFontSizeInPt());
                TextPosition first = positions.getFirst();
                TextPosition last = positions.getLast();
                words.add(new Line(t, size, first.getXDirAdj() - box.getLowerLeftX(),
                        last.getXDirAdj() + last.getWidthDirAdj() - box.getLowerLeftX(), first.getYDirAdj()));
            }
        };
        stripper.setSortByPosition(true);
        stripper.setStartPage(in.page());
        stripper.setEndPage(in.page());
        stripper.getText(in.pdf());
        return group(words);
    }

    /**
     * Joins words on the same baseline into lines; a wide gap starts a new one, so the tempo mark
     * on the left and the composer on the right of the same line stay apart.
     */
    static List<Line> group(List<Line> words) {
        List<Line> sorted = new ArrayList<>(words);
        sorted.sort(Comparator.comparingDouble(Line::y).thenComparingDouble(Line::xMin));
        List<Line> lines = new ArrayList<>();
        Line current = null;
        for (Line w : sorted) {
            float scale = Math.max(1, current == null ? w.size() : Math.max(current.size(), w.size()));
            if (current != null && Math.abs(w.y() - current.y()) < scale * 0.4f
                    && w.xMin() - current.xMax() < scale * 2.5f) {
                current = new Line(current.text() + " " + w.text(), Math.max(current.size(), w.size()),
                        current.xMin(), Math.max(current.xMax(), w.xMax()), current.y());
            } else {
                if (current != null) lines.add(current);
                current = w;
            }
        }
        if (current != null) lines.add(current);
        return lines;
    }
}
