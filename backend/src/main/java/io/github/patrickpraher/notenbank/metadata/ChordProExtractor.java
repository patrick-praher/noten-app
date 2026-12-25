package io.github.patrickpraher.notenbank.metadata;

import io.github.patrickpraher.notenbank.api.model.MetadataField;
import io.github.patrickpraher.notenbank.api.model.SuggestionSource;
import jakarta.enterprise.context.ApplicationScoped;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * ChordPro directives ({@code {title: …}}, {@code {artist: …}}, {@code {key: G}}, {@code {meta: year 1965}})
 * and the header lines of pasted tabs ({@code Artist: …}, {@code Key: G}, {@code Tempo: 96}).
 */
@ApplicationScoped
public class ChordProExtractor implements MetadataExtractor {

    private static final SuggestionSource SRC = SuggestionSource.CHORDPRO;
    private static final Pattern DIRECTIVE = Pattern.compile("\\{\\s*(?:meta\\s*:\\s*)?([a-zA-Z_]+)\\s*[:\\s]\\s*([^}]*)}");
    private static final Pattern HEADER = Pattern.compile(
            "(?i)^\\s*(title|titel|song|artist|interpret|band|künstler|composer|komponist|music|musik|lyrics|text|key|tonart|tempo|bpm|year|jahr)\\s*:\\s*(.+?)\\s*$");

    @Override
    public List<Candidate> extract(ExtractionInput in) {
        List<Candidate> out = new ArrayList<>();
        if (in.chordPro() == null) {
            return out;
        }
        Matcher m = DIRECTIVE.matcher(in.chordPro());
        while (m.find()) {
            add(m.group(1), m.group(2), 0.9, out);
        }
        in.chordPro().lines().limit(15).forEach(line -> {
            Matcher h = HEADER.matcher(line);
            if (h.matches()) add(h.group(1), h.group(2), 0.75, out);
        });
        return out;
    }

    private static void add(String name, String rawValue, double confidence, List<Candidate> out) {
        String value = Values.clean(rawValue);
        if (value.isEmpty()) return;
        switch (name.toLowerCase(Locale.ROOT)) {
            case "title", "t", "titel", "song" -> out.add(new Candidate(MetadataField.TITLE, value, confidence, SRC));
            case "subtitle", "st" -> out.add(new Candidate(MetadataField.SUBTITLE, value, confidence * 0.95, SRC));
            case "artist", "interpret", "band", "künstler" -> people(MetadataField.ARTIST, value, confidence, out);
            case "composer", "komponist", "music", "musik" -> people(MetadataField.COMPOSER, value, confidence, out);
            case "lyricist", "lyrics", "text" -> people(MetadataField.LYRICIST, value, confidence * 0.95, out);
            case "arranger" -> people(MetadataField.ARRANGER, value, confidence, out);
            case "year", "jahr" -> {
                if (value.matches("\\d{4}")) out.add(new Candidate(MetadataField.YEAR, value, confidence, SRC));
            }
            case "key", "tonart" -> Values.key(value).ifPresent(k -> out.add(new Candidate(MetadataField.KEY, k, confidence, SRC)));
            case "tempo", "bpm" -> {
                String bpm = value.replaceAll("(?i)\\s*bpm$", "");
                if (bpm.matches("\\d{2,3}")) out.add(new Candidate(MetadataField.TEMPO, bpm, confidence, SRC));
            }
            case "time" -> {
                if (value.matches("\\d{1,2}/\\d{1,2}")) out.add(new Candidate(MetadataField.TIME_SIGNATURE, value, confidence, SRC));
            }
            default -> { }
        }
    }

    private static void people(MetadataField field, String value, double confidence, List<Candidate> out) {
        List<String> names = field == MetadataField.ARTIST ? Values.artists(value) : Values.names(value);
        if (names.isEmpty() && value.length() <= 200) {
            names = List.of(value); // bands like "the beatles" or "AC/DC" are not name-like, keep them as written
        }
        for (String n : names) out.add(new Candidate(field, n, confidence, SRC));
    }
}
