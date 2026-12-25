package io.github.patrickpraher.notenbank.metadata;

import io.github.patrickpraher.notenbank.api.model.MetadataField;
import io.github.patrickpraher.notenbank.api.model.SuggestionSource;
import jakarta.enterprise.context.ApplicationScoped;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * File name patterns: {@code Artist - Title (Year)}, {@code Title - Artist}, {@code Title_Composer},
 * {@code 01 - Title}, slugs like {@code moon-river}. Which side of " - " is the person is decided by
 * names already in the library or well-known composers; otherwise the music-library convention
 * "Artist - Title" wins, and the swapped reading is kept as a weak alternative.
 */
@ApplicationScoped
public class FilenameExtractor implements MetadataExtractor {

    private static final SuggestionSource SRC = SuggestionSource.FILENAME;
    private static final Pattern EXTENSION = Pattern.compile("\\.[A-Za-z0-9]{1,5}$");
    private static final Pattern TRACK = Pattern.compile("^\\d{1,3}\\s*[-._)]\\s*(?=\\p{L})");
    private static final Pattern YEAR = Pattern.compile("[(\\[]\\s*((?:1[5-9]|20)\\d{2})\\s*[)\\]]");
    private static final Pattern NOISE = Pattern.compile(
            "(?i)\\s*[(\\[][^)\\]]*\\b(?:sheet ?music|noten|score|partitur|pdf|lead ?sheet|free|final|v\\d+|copy|kopie)\\b[^)\\]]*[)\\]]"
                    + "|(?i)\\s*-\\s*(?:sheet ?music|noten|score|partitur)\\s*$");
    private static final Pattern DASH = Pattern.compile("\\s+[-–—]\\s+|__");
    /** Names cameras, scanners and office programs give: no title in them */
    private static final Pattern MACHINE_NAME = Pattern.compile(
            "(?i)^(img|dsc|dscn|pxl|scan|scanned|document|dokument|doc|untitled|unbenannt|file|datei|page|seite)[\\s_-]*\\d*([\\s_-]+\\d+)*$|^[\\d\\s_-]+$");

    @Override
    public List<Candidate> extract(ExtractionInput in) {
        List<Candidate> out = new ArrayList<>();
        if (in.filename() == null) {
            return out;
        }
        String base = EXTENSION.matcher(in.filename().strip()).replaceFirst("");
        base = TRACK.matcher(base).replaceFirst("");
        Matcher year = YEAR.matcher(base);
        if (year.find()) {
            out.add(new Candidate(MetadataField.YEAR, year.group(1), 0.85, SRC));
            base = year.replaceAll(" ");
        }
        base = NOISE.matcher(base).replaceAll(" ").strip();
        if (MACHINE_NAME.matcher(base).matches()) {
            return out;
        }
        if (!base.contains(" ")) {
            // a slug: dashes and dots separate words too ("fur-elise", "moon.river")
            base = base.replaceAll("(?<=\\p{L})[-.](?=\\p{L})", " ");
        }

        String[] halves = DASH.split(base, 2);
        if (halves.length == 2 && !words(halves[0]).isEmpty() && !words(halves[1]).isEmpty()) {
            twoParts(words(halves[0]), words(halves[1]), in, out);
        } else if (base.contains("_")) {
            underscored(base, in, out);
        } else {
            singlePart(words(base), in, out);
        }
        return out;
    }

    private static void twoParts(String left, String right, ExtractionInput in, List<Candidate> out) {
        boolean leftKnown = in.knownPerson().test(left);
        boolean rightKnown = in.knownPerson().test(right);
        if (rightKnown && !leftKnown) {
            title(left, 0.8, out);
            person(right, 0.8, out);
        } else if (leftKnown && !rightKnown) {
            person(left, 0.8, out);
            title(right, 0.8, out);
        } else {
            person(left, 0.55, out);
            title(right, 0.6, out);
            title(left, 0.3, out);
            person(right, 0.3, out);
        }
    }

    /** {@code Title_Composer} or {@code Composer_Title}; otherwise the underscores are spaces. */
    private static void underscored(String base, ExtractionInput in, List<Candidate> out) {
        List<String> parts = Arrays.stream(base.split("_+")).map(FilenameExtractor::words).filter(p -> !p.isEmpty()).toList();
        if (parts.size() >= 2) {
            String last = parts.getLast();
            String first = parts.getFirst();
            if (in.knownPerson().test(last)) {
                title(String.join(" ", parts.subList(0, parts.size() - 1)), 0.7, out);
                person(last, 0.75, out);
                return;
            }
            if (in.knownPerson().test(first)) {
                person(first, 0.75, out);
                title(String.join(" ", parts.subList(1, parts.size())), 0.7, out);
                return;
            }
        }
        title(String.join(" ", parts), 0.5, out);
    }

    /** "debussy clair de lune", "Fur Elise Beethoven": a known composer at either end */
    private static void singlePart(String text, ExtractionInput in, List<Candidate> out) {
        String[] w = text.split(" ");
        if (w.length >= 2 && in.knownPerson().test(w[0])) {
            person(w[0], 0.6, out);
            title(String.join(" ", Arrays.copyOfRange(w, 1, w.length)), 0.55, out);
        } else if (w.length >= 2 && in.knownPerson().test(w[w.length - 1])) {
            title(String.join(" ", Arrays.copyOfRange(w, 0, w.length - 1)), 0.55, out);
            person(w[w.length - 1], 0.6, out);
        } else {
            title(text, 0.5, out);
        }
    }

    private static void title(String text, double confidence, List<Candidate> out) {
        String t = Values.titleCase(Values.clean(text));
        if (!t.isEmpty()) {
            out.add(new Candidate(MetadataField.TITLE, t, confidence, SRC));
        }
    }

    /** A well-known composer becomes a composer with the full name, anyone else an artist. */
    private static void person(String text, double confidence, List<Candidate> out) {
        String name = Values.titleCase(Values.clean(text));
        Optional<String> composer = Composers.fullName(name);
        if (composer.isPresent()) {
            out.add(new Candidate(MetadataField.COMPOSER, composer.get(), confidence, SRC));
            return;
        }
        for (String n : Values.artists(name)) {
            out.add(new Candidate(MetadataField.ARTIST, n, confidence, SRC));
        }
    }

    private static String words(String s) {
        return s.replace('_', ' ').replaceAll("\\s+", " ").strip();
    }
}
