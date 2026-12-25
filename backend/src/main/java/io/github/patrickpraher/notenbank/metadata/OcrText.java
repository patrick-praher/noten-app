package io.github.patrickpraher.notenbank.metadata;

import io.github.patrickpraher.notenbank.api.model.SuggestionSource;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * What Tesseract recognized on one page, read from its TSV output (one row per word with its
 * box in pixels and a confidence 0–100). Sheet music gives a lot of noise – note heads read as
 * "o", beams as dashes – so only sure words of three and more letters go into the search, and
 * the page heuristics of {@link TextLayerExtractor} get the sure words with their positions.
 */
public final class OcrText {

    /** A word Tesseract found: its box in pixels from the top left */
    public record Word(String text, float confidence, int block, int paragraph, int line,
                       int left, int top, int width, int height) {
    }

    /** Words at least this sure count for the search */
    static final float SEARCH_CONFIDENCE = 60;
    /** … and for the metadata heuristics, which also look at layout */
    static final float LAYOUT_CONFIDENCE = 45;
    /** OCR suggestions are less sure than the same finding in a text layer */
    static final double FACTOR = 0.85;
    private static final Pattern WORD = Pattern.compile("[\\p{L}][\\p{L}'’.-]*[\\p{L}]");

    private final List<Word> words;
    private final int width;
    private final int height;
    private final float dpi;

    private OcrText(List<Word> words, int width, int height, float dpi) {
        this.words = words;
        this.width = width;
        this.height = height;
        this.dpi = dpi;
    }

    /** Parses Tesseract's TSV ({@code tesseract image stdout tsv}) of an image of the given size */
    public static OcrText parse(String tsv, int width, int height, float dpi) {
        List<Word> words = new ArrayList<>();
        for (String row : tsv.split("\\R")) {
            String[] c = row.split("\t", -1);
            // level page block par line word left top width height conf text; level 5 = word
            if (c.length < 12 || !"5".equals(c[0])) continue;
            try {
                // the dotless ı is a common misreading of i, and never meant in German or English
                String text = c[11].strip().replace('ı', 'i');
                if (text.isEmpty()) continue;
                words.add(new Word(text, Float.parseFloat(c[10]), Integer.parseInt(c[2]), Integer.parseInt(c[3]),
                        Integer.parseInt(c[4]), Integer.parseInt(c[6]), Integer.parseInt(c[7]),
                        Integer.parseInt(c[8]), Integer.parseInt(c[9])));
            } catch (NumberFormatException e) {
                // the header row or a broken one
            }
        }
        return new OcrText(words, width, height, dpi);
    }

    public List<Word> words() {
        return words;
    }

    /** Sure words of the page for the search, in reading order */
    public String searchText() {
        return words.stream()
                .filter(w -> w.confidence() >= SEARCH_CONFIDENCE)
                .map(w -> w.text().replaceAll("^[^\\p{L}]+|[^\\p{L}]+$", ""))
                .filter(t -> t.length() >= 3 && WORD.matcher(t).matches())
                .collect(Collectors.joining(" "));
    }

    /** Title, people, year and tempo from the layout of the page, as suggestions from OCR */
    public List<Candidate> metadata() {
        float scale = 72f / dpi; // pixels to points, as the text layer measures
        Map<String, List<Word>> byLine = new LinkedHashMap<>();
        for (Word w : words) {
            if (w.confidence() < LAYOUT_CONFIDENCE) continue;
            byLine.computeIfAbsent(w.block() + "/" + w.paragraph() + "/" + w.line(), k -> new ArrayList<>()).add(w);
        }
        List<TextLayerExtractor.Line> lines = new ArrayList<>();
        for (List<Word> line : byLine.values()) {
            // Tesseract's own lines, in reading order; a wide gap (tempo left, composer right) splits them
            line.sort(java.util.Comparator.comparingInt(Word::left));
            List<Word> run = new ArrayList<>();
            for (Word w : line) {
                Word last = run.isEmpty() ? null : run.getLast();
                int height = Math.max(w.height(), last == null ? 0 : last.height());
                if (last != null && w.left() - (last.left() + last.width()) > height * 2.5) {
                    lines.add(line(run, scale));
                    run = new ArrayList<>();
                }
                run.add(w);
            }
            if (!run.isEmpty()) lines.add(line(run, scale));
        }
        lines.sort(java.util.Comparator.comparingDouble(TextLayerExtractor.Line::y));
        return TextLayerExtractor.analyse(lines, width * scale, height * scale,
                SuggestionSource.OCR, FACTOR);
    }

    /**
     * Words of one line as the text layer gives it: the box of a word is about its cap height
     * (font size ≈ height / 0.7), the line sits on the lowest top plus the tallest height.
     */
    private static TextLayerExtractor.Line line(List<Word> words, float scale) {
        String text = words.stream().map(Word::text).collect(Collectors.joining(" "));
        int height = words.stream().mapToInt(Word::height).max().orElse(0);
        int top = words.stream().mapToInt(Word::top).min().orElse(0);
        Word last = words.getLast();
        return new TextLayerExtractor.Line(text, height * scale / 0.7f, words.getFirst().left() * scale,
                (last.left() + last.width()) * scale, (top + height) * scale);
    }
}
