package io.github.patrickpraher.notenbank.metadata;

import io.github.patrickpraher.notenbank.api.model.MetadataField;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Cleaning and validation of extracted values, shared by the extractors. */
public final class Values {

    private static final Pattern KEY = Pattern.compile(
            "(?i)^\\s*([A-G])\\s*(#|♯|b|♭|is|es|s)?\\s*(m|min|minor|moll|-moll|maj|major|dur|-dur)?\\s*$");
    private static final Pattern LIFESPAN = Pattern.compile("\\(?\\s*[*†]?\\s*\\d{3,4}\\s*[-–—/]\\s*[†]?\\s*\\d{0,4}\\s*\\)?");
    private static final Pattern NAME_SPLIT = Pattern.compile("\\s*(?:,|;|/|&|\\+|\\band\\b|\\bund\\b)\\s*",
            Pattern.CASE_INSENSITIVE);
    /** Lower-case particles allowed inside names: "Ludwig van Beethoven" */
    private static final Set<String> PARTICLES = Set.of("van", "von", "de", "da", "di", "del", "della", "la", "le",
            "der", "den", "du", "dos", "y", "zu", "ter", "bin", "al", "st.", "v.", "d'");

    private Values() {
    }

    /** Trims, collapses whitespace and removes wrapping quotes and trailing punctuation. */
    public static String clean(String s) {
        if (s == null) {
            return "";
        }
        String t = s.replace('\u00a0', ' ').replaceAll("\\s+", " ").strip();
        t = t.replaceAll("^[\"'“„«‚‘]+|[\"'”“»‘’]+$", "").strip();
        t = t.replaceAll("[\\s,;:–—-]+$", "").strip();
        return t;
    }

    /** Title case for values written all in lower or all in upper case ("moon river" → "Moon River"). */
    public static String titleCase(String s) {
        if (s.isEmpty() || !(s.equals(s.toLowerCase(Locale.ROOT)) || s.equals(s.toUpperCase(Locale.ROOT)))) {
            return s;
        }
        StringBuilder b = new StringBuilder();
        for (String w : s.toLowerCase(Locale.ROOT).split(" ")) {
            if (!b.isEmpty()) b.append(' ');
            b.append(w.isEmpty() ? w : Character.toUpperCase(w.charAt(0)) + w.substring(1));
        }
        return b.toString();
    }

    /** "G major", "e-moll", "F♯ min", "Bb" → "G", "Em", "F#m", "Bb"; German "Fis", "Es". */
    public static Optional<String> key(String raw) {
        if (raw == null) {
            return Optional.empty();
        }
        Matcher m = KEY.matcher(raw);
        if (!m.matches()) {
            return Optional.empty();
        }
        String letter = m.group(1);
        String acc = m.group(2) == null ? "" : m.group(2).toLowerCase(Locale.ROOT);
        String mode = m.group(3) == null ? "" : m.group(3).toLowerCase(Locale.ROOT);
        // "m", "min", "minor", "moll"; in German a lower-case letter alone means minor ("e" = e-moll)
        boolean minor = mode.equals("m") || mode.startsWith("min") || mode.contains("moll")
                || (mode.isEmpty() && Character.isLowerCase(letter.charAt(0)));
        String accidental = switch (acc) {
            case "#", "♯", "is" -> "#";
            case "b", "♭", "es", "s" -> "b";
            default -> "";
        };
        return Optional.of(letter.toUpperCase(Locale.ROOT) + accidental + (minor ? "m" : ""));
    }

    /** Names in a credit text: "John Lennon & Paul McCartney" → both; lifespans are removed. */
    public static List<String> names(String raw) {
        List<String> result = new ArrayList<>();
        if (raw == null) {
            return result;
        }
        String text = LIFESPAN.matcher(raw).replaceAll(" ");
        text = text.replaceAll("(?i)\\b(arr\\.?|arranged by|bearb\\.?)$", "").replaceAll("[©℗].*$", "");
        for (String part : NAME_SPLIT.split(text)) {
            String name = clean(part);
            if (nameLike(name) && result.stream().noneMatch(name::equalsIgnoreCase)) {
                result.add(name);
            }
            if (result.size() == 4) break;
        }
        return result;
    }

    /**
     * Performing artists: bands keep their "&" and "/" ("Simon & Garfunkel", "AC/DC"), only
     * "feat." and ";" separate artists.
     */
    public static List<String> artists(String raw) {
        List<String> result = new ArrayList<>();
        if (raw == null) {
            return result;
        }
        for (String part : raw.split("(?i)\\s+(?:feat\\.?|ft\\.|featuring)\\s+|\\s*;\\s*")) {
            String a = clean(part);
            if (a.matches(".*\\p{L}.*") && a.length() <= 200 && result.stream().noneMatch(a::equalsIgnoreCase)) {
                result.add(a);
            }
        }
        return result;
    }

    /** 1–5 words, letters only, every word but particles capitalised: looks like a person or band. */
    public static boolean nameLike(String s) {
        if (s == null || s.length() < 2 || s.length() > 80 || s.matches(".*\\d.*")) {
            return false;
        }
        String[] words = s.split(" ");
        if (words.length > 5) {
            return false;
        }
        for (String w : words) {
            if (PARTICLES.contains(w)) continue;
            if (!w.matches("[\\p{Lu}][\\p{L}'’.\\-]*")) {
                return false;
            }
        }
        return true;
    }

    /** Whether a value fits the field, with the limits of the PieceInput contract. */
    public static boolean valid(MetadataField field, String value) {
        if (value == null || value.isBlank()) {
            return false;
        }
        return switch (field) {
            case TITLE, SUBTITLE -> value.length() <= 300;
            case ARTIST, COMPOSER, ARRANGER, LYRICIST -> value.length() <= 200;
            case GENRE, TAG -> value.length() <= 100;
            case YEAR -> value.matches("\\d{4}") && Integer.parseInt(value) >= 1000 && Integer.parseInt(value) <= 2999;
            case KEY -> value.matches("^[A-G][#b]?m?$");
            case TEMPO -> value.matches("\\d{2,3}") && Integer.parseInt(value) >= 20 && Integer.parseInt(value) <= 400;
            case TIME_SIGNATURE -> value.matches("^\\d{1,2}/\\d{1,2}$");
        };
    }

    /** Comparison key: case and accents ignored ("Lagrima" = "Lágrima"). */
    public static String fold(String s) {
        return Composers.fold(s);
    }

    public static boolean singleValued(MetadataField field) {
        return switch (field) {
            case ARTIST, COMPOSER, ARRANGER, LYRICIST, GENRE, TAG -> false;
            default -> true;
        };
    }
}
