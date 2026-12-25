package io.github.patrickpraher.notenbank.service;

import io.github.patrickpraher.notenbank.api.model.MetadataField;
import io.github.patrickpraher.notenbank.api.model.MetadataSuggestion;
import io.github.patrickpraher.notenbank.api.model.MusicBrainzMatch;
import io.github.patrickpraher.notenbank.api.model.SuggestionSource;
import io.github.patrickpraher.notenbank.domain.CreditRole;
import io.github.patrickpraher.notenbank.domain.MetadataSuggestionEntity;
import io.github.patrickpraher.notenbank.domain.PieceEntity;
import io.github.patrickpraher.notenbank.metadata.Candidate;
import io.github.patrickpraher.notenbank.metadata.MusicBrainzClient;
import io.github.patrickpraher.notenbank.metadata.MusicBrainzClient.Details;
import io.quarkus.narayana.jta.QuarkusTransaction;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.ws.rs.BadRequestException;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Metadata from MusicBrainz (#24): the user searches, picks the recording that is the piece,
 * and its data becomes suggestions like those extracted from the file. The database is only
 * used in short transactions, never while waiting for MusicBrainz.
 */
@ApplicationScoped
public class MusicBrainzService {

    /** The user picked the match, but the data may still not fit the sheet (e.g. a cover's artist). */
    static final double CONFIDENCE = 0.9;

    private final MusicBrainzClient client;
    private final PieceService pieces;

    public MusicBrainzService(MusicBrainzClient client, PieceService pieces) {
        this.client = client;
        this.pieces = pieces;
    }

    public List<MusicBrainzMatch> search(UUID pieceId, String title, String artist) {
        record Query(String title, String artist) {
        }
        Query q = QuarkusTransaction.joiningExisting().call(() -> {
            PieceEntity p = pieces.get(pieceId);
            String a = artist;
            if (a == null) {
                List<String> people = p.names(CreditRole.ARTIST).isEmpty() ? p.names(CreditRole.COMPOSER) : p.names(CreditRole.ARTIST);
                a = people.isEmpty() ? null : people.getFirst();
            }
            return new Query(title == null || title.isBlank() ? p.title : title, a);
        });
        if (q.title() == null || q.title().isBlank()) {
            throw new BadRequestException("A title is needed to search MusicBrainz");
        }
        return client.search(q.title(), q.artist());
    }

    public List<MetadataSuggestion> use(UUID pieceId, UUID recordingId) {
        QuarkusTransaction.joiningExisting().run(() -> pieces.editable(pieceId)); // 404/403 before asking MusicBrainz
        Details d = client.details(recordingId);
        return QuarkusTransaction.requiringNew().call(() -> {
            PieceEntity piece = pieces.editable(pieceId);
            MetadataService.store(piece, candidates(d));
            // a bulk update leaves the version alone: the form open in the editor can still be saved
            PieceEntity.update("musicBrainzId = ?1 where id = ?2", recordingId, pieceId);
            return MetadataSuggestionEntity.ofPiece(pieceId).stream().map(MetadataService::toApi).toList();
        });
    }

    static List<Candidate> candidates(Details d) {
        List<Candidate> list = new ArrayList<>();
        add(list, MetadataField.TITLE, List.of(d.title()));
        add(list, MetadataField.ARTIST, d.artists());
        if (d.year() != null) add(list, MetadataField.YEAR, List.of(d.year().toString()));
        add(list, MetadataField.COMPOSER, d.composers());
        add(list, MetadataField.LYRICIST, d.lyricists());
        add(list, MetadataField.GENRE, d.genres());
        add(list, MetadataField.TAG, d.tags());
        // the same checks as for extracted values (lengths, year range, …)
        return MetadataService.merge(list);
    }

    private static void add(List<Candidate> list, MetadataField field, List<String> values) {
        for (String v : values) {
            if (v != null && !v.isBlank()) list.add(new Candidate(field, v.strip(), CONFIDENCE, SuggestionSource.MUSICBRAINZ));
        }
    }
}
