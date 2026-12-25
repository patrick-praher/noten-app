package io.github.patrickpraher.notenbank.metadata;

import io.github.patrickpraher.notenbank.api.model.MetadataField;
import io.github.patrickpraher.notenbank.api.model.SuggestionSource;
import jakarta.enterprise.context.ApplicationScoped;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The key of a song from its chords (#26), for chord sheets without a {key} directive: every
 * major and minor key is scored by how well the chords fit its scale (tonic, subdominant and
 * dominant count most), with extra weight for a song that starts and ends on the tonic.
 * Only a suggestion: a written key is surer and wins.
 */
@ApplicationScoped
public class KeyDetector implements MetadataExtractor {

    private static final Pattern TAB_BLOCK = Pattern.compile(
            "(?ims)^\\s*\\{\\s*(?:start_of_tab|sot)\\b[^}]*}.*?(?:^\\s*\\{\\s*(?:end_of_tab|eot)\\s*}|\\z)");
    private static final Pattern BRACKET = Pattern.compile("\\[([^\\]]+)]");
    private static final Pattern CHORD = Pattern.compile("^([A-H])([#b♯♭]?)([^/\\s]*)(?:/[A-H][#b♯♭]?)?$");

    private static final String[] MAJOR = {"C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"};
    private static final String[] MINOR = {"Cm", "C#m", "Dm", "Ebm", "Em", "Fm", "F#m", "Gm", "G#m", "Am", "Bbm", "Bm"};

    enum Quality { MAJOR, MINOR, DIMINISHED }

    record Chord(int root, Quality quality) { }

    /** Weight of a chord (degree in semitones above the tonic, quality) in a major key. */
    private static double inMajor(int degree, Quality q) {
        return switch (degree) {
            case 0 -> q == Quality.MAJOR ? 3 : -1;
            case 5, 7 -> q == Quality.MAJOR ? 2 : -0.5;
            case 2, 9 -> q == Quality.MINOR ? 1.5 : (degree == 2 && q == Quality.MAJOR ? 0.5 : -0.5); // II as secondary dominant
            case 4 -> q == Quality.MINOR ? 1 : 0.2; // III as dominant of vi
            case 11 -> q == Quality.DIMINISHED ? 0.5 : -1;
            case 10 -> q == Quality.MAJOR ? 0.3 : -1; // bVII, common in rock
            default -> -1;
        };
    }

    /** The same for a minor key (natural and harmonic minor). */
    private static double inMinor(int degree, Quality q) {
        return switch (degree) {
            case 0 -> q == Quality.MINOR ? 3 : -1;
            case 5 -> q == Quality.MINOR ? 2 : -0.5;
            case 7 -> q == Quality.MAJOR || q == Quality.MINOR ? 2 : -0.5;
            case 8, 10, 3 -> q == Quality.MAJOR ? 1.5 : -0.5;
            case 2 -> q == Quality.DIMINISHED ? 0.5 : -1;
            default -> -1;
        };
    }

    @Override
    public List<Candidate> extract(ExtractionInput in) {
        if (in.chordPro() == null) return List.of();
        return detect(in.chordPro())
                .map(k -> List.of(new Candidate(MetadataField.KEY, k.name(), k.confidence(), SuggestionSource.CHORD_ANALYSIS)))
                .orElse(List.of());
    }

    public record Key(String name, double confidence) { }

    /** The most likely key, or empty for too few chords. */
    public static Optional<Key> detect(String chordPro) {
        List<Chord> chords = chords(chordPro);
        if (chords.size() < 3) return Optional.empty();
        Chord first = chords.get(0);
        Chord last = chords.get(chords.size() - 1);
        double best = Double.NEGATIVE_INFINITY;
        double second = Double.NEGATIVE_INFINITY;
        String bestName = null;
        for (int tonic = 0; tonic < 12; tonic++) {
            for (boolean minor : new boolean[] {false, true}) {
                double score = 0;
                for (Chord c : chords) {
                    int degree = Math.floorMod(c.root() - tonic, 12);
                    score += minor ? inMinor(degree, c.quality()) : inMajor(degree, c.quality());
                }
                score /= chords.size();
                Quality tonicQuality = minor ? Quality.MINOR : Quality.MAJOR;
                if (first.root() == tonic && first.quality() == tonicQuality) score += 0.6;
                if (last.root() == tonic && last.quality() == tonicQuality) score += 0.9;
                if (score > best) {
                    second = best;
                    best = score;
                    bestName = minor ? MINOR[tonic] : MAJOR[tonic];
                } else if (score > second) {
                    second = score;
                }
            }
        }
        // a clear lead over the next key and enough chords make it surer; never as sure as a written key
        double margin = Math.min(1, (best - second) / 0.8);
        double amount = Math.min(1, chords.size() / 16.0);
        double confidence = Math.round((0.3 + 0.35 * margin * amount) * 100) / 100.0;
        return best <= 0 ? Optional.empty() : Optional.of(new Key(bestName, confidence));
    }

    static List<Chord> chords(String chordPro) {
        String text = TAB_BLOCK.matcher(chordPro).replaceAll("");
        List<Chord> out = new ArrayList<>();
        Matcher m = BRACKET.matcher(text);
        while (m.find()) {
            parse(m.group(1).trim()).ifPresent(out::add);
        }
        return out;
    }

    static Optional<Chord> parse(String name) {
        Matcher m = CHORD.matcher(name);
        if (!m.matches()) return Optional.empty();
        int root = switch (m.group(1)) {
            case "C" -> 0;
            case "D" -> 2;
            case "E" -> 4;
            case "F" -> 5;
            case "G" -> 7;
            case "A" -> 9;
            default -> 11; // B, and H in German
        };
        String acc = m.group(2);
        if (acc.equals("#") || acc.equals("♯")) root++;
        if (acc.equals("b") || acc.equals("♭")) root--;
        String q = m.group(3);
        Quality quality;
        if (q.startsWith("dim") || q.startsWith("°") || q.startsWith("o") || q.startsWith("m7b5") || q.startsWith("ø")) {
            quality = Quality.DIMINISHED;
        } else if (q.startsWith("m") && !q.startsWith("maj") || q.startsWith("-") || q.startsWith("min")) {
            quality = Quality.MINOR;
        } else {
            quality = Quality.MAJOR; // also 5, sus, aug: counted by their root
        }
        return Optional.of(new Chord(Math.floorMod(root, 12), quality));
    }
}
