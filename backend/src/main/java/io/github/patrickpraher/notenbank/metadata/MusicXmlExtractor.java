package io.github.patrickpraher.notenbank.metadata;

import io.github.patrickpraher.notenbank.api.model.MetadataField;
import io.github.patrickpraher.notenbank.api.model.SuggestionSource;
import jakarta.enterprise.context.ApplicationScoped;

import java.util.ArrayList;
import java.util.List;

/**
 * What a MusicXML score says about itself (#33): notation programs write title, composer,
 * lyricist and arranger into it, and key, time and tempo are part of the music.
 */
@ApplicationScoped
public class MusicXmlExtractor implements MetadataExtractor {

    private static final SuggestionSource SRC = SuggestionSource.MUSICXML;

    @Override
    public List<Candidate> extract(ExtractionInput in) {
        List<Candidate> out = new ArrayList<>();
        MusicXml x = in.musicXml();
        if (x == null) {
            return out;
        }
        String title = x.title();
        if (title != null) out.add(new Candidate(MetadataField.TITLE, title, 0.9, SRC));
        x.creators("composer").forEach(n -> out.add(new Candidate(MetadataField.COMPOSER, n, 0.9, SRC)));
        x.creators("lyricist").forEach(n -> out.add(new Candidate(MetadataField.LYRICIST, n, 0.9, SRC)));
        x.creators("poet").forEach(n -> out.add(new Candidate(MetadataField.LYRICIST, n, 0.85, SRC)));
        x.creators("arranger").forEach(n -> out.add(new Candidate(MetadataField.ARRANGER, n, 0.9, SRC)));
        String key = x.key();
        if (key != null) out.add(new Candidate(MetadataField.KEY, key, 0.9, SRC));
        String time = x.time();
        if (time != null) out.add(new Candidate(MetadataField.TIME_SIGNATURE, time, 0.9, SRC));
        Integer tempo = x.tempo();
        if (tempo != null) out.add(new Candidate(MetadataField.TEMPO, tempo.toString(), 0.85, SRC));
        return out;
    }
}
