package io.github.patrickpraher.notenbank.service;

import io.github.patrickpraher.notenbank.api.model.MetadataField;
import io.github.patrickpraher.notenbank.api.model.MetadataSuggestion;
import io.github.patrickpraher.notenbank.api.model.Piece;
import io.github.patrickpraher.notenbank.api.model.SuggestionSource;
import io.github.patrickpraher.notenbank.domain.CreditRole;
import io.github.patrickpraher.notenbank.domain.MetadataSuggestionEntity;
import io.github.patrickpraher.notenbank.domain.MetadataSuggestionEntity.Status;
import io.github.patrickpraher.notenbank.domain.PersonEntity;
import io.github.patrickpraher.notenbank.domain.PieceEntity;
import io.github.patrickpraher.notenbank.domain.SheetFileEntity;
import io.github.patrickpraher.notenbank.metadata.Candidate;
import io.github.patrickpraher.notenbank.metadata.Composers;
import io.github.patrickpraher.notenbank.metadata.ExtractionInput;
import io.github.patrickpraher.notenbank.metadata.MetadataExtractor;
import io.github.patrickpraher.notenbank.metadata.MusicXml;
import io.github.patrickpraher.notenbank.metadata.Values;
import io.github.patrickpraher.notenbank.storage.FileStore;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.inject.Instance;
import jakarta.transaction.Transactional;
import jakarta.ws.rs.NotFoundException;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.io.RandomAccessReadBuffer;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.jboss.logging.Logger;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/** Runs the extractors for a piece, keeps their suggestions and applies the ones the user accepts. */
@ApplicationScoped
public class MetadataService {

    /** Suggestions at least this sure fill empty fields without asking */
    static final double AUTO_APPLY = 0.75;
    /** At most this many people per role are filled in automatically */
    private static final int AUTO_PEOPLE = 3;

    private static final Logger LOG = Logger.getLogger(MetadataService.class);

    private final Instance<MetadataExtractor> extractors;
    private final FileStore store;
    private final PieceService pieces;

    public MetadataService(Instance<MetadataExtractor> extractors, FileStore store, PieceService pieces) {
        this.extractors = extractors;
        this.store = store;
        this.pieces = pieces;
    }

    // ---- extraction (runs in a background job, without a request) -----------------------

    /** Extracts suggestions for a piece and fills empty fields with the sure ones. Runs in the caller's transaction. */
    public void extract(UUID pieceId) throws IOException {
        PieceEntity piece = PieceEntity.findById(pieceId);
        if (piece == null) {
            return; // deleted in the meantime
        }
        SheetFileEntity file = piece.files.isEmpty() ? null : piece.files.getFirst();
        boolean part = file != null && file.firstPage != null;
        String filename = file == null || part ? null : file.filename;
        String chordPro = piece.chordSheet == null ? null : piece.chordSheet.source;
        String owner = piece.owner;

        List<Candidate> candidates = new ArrayList<>();
        MusicXml score = null;
        if (file != null && FileType.isMusicXml(file.mimeType)) {
            try (InputStream in = store.open(file.storageKey)) {
                score = MusicXml.read(in);
            }
        }
        try (PDDocument pdf = file != null && file.isPdf() ? load(file) : null) {
            ExtractionInput input = new ExtractionInput(filename, pdf, file == null ? 1 : file.fromPage(), !part, chordPro,
                    name -> Composers.isKnown(name) || PersonEntity.findByName(owner, name).isPresent(), score);
            for (MetadataExtractor extractor : extractors) {
                try {
                    candidates.addAll(extractor.extract(input));
                } catch (IOException | RuntimeException e) {
                    // one broken source must not cost the others
                    LOG.warnf(e, "%s failed for piece %s", extractor.getClass().getSimpleName(), pieceId);
                }
            }
        }
        List<MetadataSuggestionEntity> suggestions = store(piece, merge(candidates));
        autoApply(piece, suggestions, filename);
        piece.touch();
    }

    /**
     * The same value from several sources gets more certain: 1 − Π(1 − cᵢ). The source of the
     * single surest finding is kept. Values that do not fit their field are dropped.
     */
    static List<Candidate> merge(List<Candidate> candidates) {
        Map<String, List<Candidate>> byValue = resolveSurnames(candidates).stream()
                .filter(c -> Values.valid(c.field(), c.value()))
                .collect(Collectors.groupingBy(c -> c.field() + "\u0000" + Values.fold(c.value()),
                        LinkedHashMap::new, Collectors.toList()));
        List<Candidate> merged = new ArrayList<>();
        for (List<Candidate> same : byValue.values()) {
            double doubt = 1;
            for (Candidate c : same) doubt *= 1 - c.confidence();
            Candidate best = same.stream().max(Comparator.comparingDouble(Candidate::confidence)).orElseThrow();
            // spelled with accents beats without ("Lágrima" over "Lagrima"), then mixed case over all-caps
            String value = same.stream()
                    .max(Comparator.comparingLong((Candidate c) -> c.value().chars().filter(ch -> ch > 127).count())
                            .thenComparing(c -> !c.value().equals(c.value().toUpperCase(Locale.ROOT)))
                            .thenComparingDouble(Candidate::confidence))
                    .map(Candidate::value).orElse(best.value());
            merged.add(new Candidate(best.field(), value, Math.min(0.99, 1 - doubt), best.source()));
        }
        merged.sort(Comparator.comparing(Candidate::field).thenComparing(Candidate::confidence, Comparator.reverseOrder()));
        return merged;
    }

    private static final Set<MetadataField> PEOPLE = EnumSet.of(
            MetadataField.ARTIST, MetadataField.COMPOSER, MetadataField.ARRANGER, MetadataField.LYRICIST);

    /**
     * "Hoffmann - Abendlicht.pdf" next to "Music by Greta Hoffmann" on the page: the single name
     * from the file name confirms the full name instead of becoming another artist, and the
     * swapped reading of the file name (title "Hoffmann") is dropped.
     */
    static List<Candidate> resolveSurnames(List<Candidate> candidates) {
        Map<String, Candidate> fullBySurname = new LinkedHashMap<>();
        for (Candidate c : candidates) {
            if (PEOPLE.contains(c.field()) && c.source() != SuggestionSource.FILENAME
                    && c.value().contains(" ")) {
                String surname = c.value().substring(c.value().lastIndexOf(' ') + 1);
                fullBySurname.putIfAbsent(Values.fold(surname), c);
            }
        }
        if (fullBySurname.isEmpty()) {
            return candidates;
        }
        List<Candidate> result = new ArrayList<>();
        boolean confirmed = false;
        for (Candidate c : candidates) {
            Candidate full = c.source() == SuggestionSource.FILENAME
                    && !c.value().contains(" ") ? fullBySurname.get(Values.fold(c.value())) : null;
            if (full != null && PEOPLE.contains(c.field())) {
                result.add(new Candidate(full.field(), full.value(), c.confidence(), c.source()));
                confirmed = true;
            } else if (full == null || c.field() != MetadataField.TITLE) {
                result.add(c);
            }
        }
        if (confirmed) {
            // the reading with person and title swapped is now ruled out
            result.removeIf(c -> c.source() == SuggestionSource.FILENAME
                    && c.confidence() <= 0.3);
        }
        return result;
    }

    /** New values become pending suggestions; known ones keep their status (a rejection stays). */
    static List<MetadataSuggestionEntity> store(PieceEntity piece, List<Candidate> merged) {
        List<MetadataSuggestionEntity> existing = new ArrayList<>(MetadataSuggestionEntity.ofPiece(piece.id));
        for (Candidate c : merged) {
            MetadataSuggestionEntity known = existing.stream()
                    .filter(s -> s.field == c.field() && Values.fold(s.value).equals(Values.fold(c.value()))).findFirst().orElse(null);
            if (known != null) {
                known.confidence = (float) Math.max(known.confidence, c.confidence());
                continue;
            }
            MetadataSuggestionEntity s = new MetadataSuggestionEntity();
            s.id = UUID.randomUUID();
            s.piece = piece;
            s.field = c.field();
            s.value = c.value();
            s.source = c.source();
            s.confidence = (float) c.confidence();
            s.persist();
            existing.add(s);
        }
        return existing;
    }

    /** Fills only what is empty: the user's own input is never overwritten. */
    private static void autoApply(PieceEntity piece, List<MetadataSuggestionEntity> suggestions, String filename) {
        Map<MetadataField, List<MetadataSuggestionEntity>> sure = suggestions.stream()
                .filter(s -> s.status == Status.PENDING && s.confidence >= AUTO_APPLY)
                .sorted(Comparator.comparingDouble((MetadataSuggestionEntity s) -> s.confidence).reversed())
                .collect(Collectors.groupingBy(s -> s.field, LinkedHashMap::new, Collectors.toList()));
        sure.forEach((field, list) -> {
            if (!isEmpty(piece, field, filename)) return;
            List<MetadataSuggestionEntity> chosen = Values.singleValued(field) ? list.subList(0, 1)
                    : list.subList(0, Math.min(AUTO_PEOPLE, list.size()));
            for (MetadataSuggestionEntity s : chosen) {
                apply(piece, s.field, s.value);
                s.status = Status.ACCEPTED;
                s.autoApplied = true;
            }
        });
    }

    /** The title counts as empty while it is still the one made from the file name on import. */
    private static boolean isEmpty(PieceEntity piece, MetadataField field, String filename) {
        return switch (field) {
            case TITLE -> piece.title == null || piece.title.isBlank()
                    || (filename != null && piece.title.equals(ImportService.titleFromFilename(filename)));
            case SUBTITLE -> piece.subtitle == null;
            case YEAR -> piece.year == null;
            case KEY -> piece.key == null;
            case TEMPO -> piece.tempo == null;
            case TIME_SIGNATURE -> piece.timeSignature == null;
            case ARTIST -> piece.names(CreditRole.ARTIST).isEmpty();
            case COMPOSER -> piece.names(CreditRole.COMPOSER).isEmpty();
            case ARRANGER -> piece.names(CreditRole.ARRANGER).isEmpty();
            case LYRICIST -> piece.names(CreditRole.LYRICIST).isEmpty();
            case GENRE -> piece.genres.isEmpty();
            case TAG -> piece.tags.isEmpty();
        };
    }

    static void apply(PieceEntity piece, MetadataField field, String value) {
        switch (field) {
            case TITLE -> piece.title = value;
            case SUBTITLE -> piece.subtitle = value;
            case YEAR -> piece.year = Integer.parseInt(value);
            case KEY -> piece.key = value;
            case TEMPO -> piece.tempo = Integer.parseInt(value);
            case TIME_SIGNATURE -> piece.timeSignature = value;
            case ARTIST -> addName(piece, CreditRole.ARTIST, value);
            case COMPOSER -> addName(piece, CreditRole.COMPOSER, value);
            case ARRANGER -> addName(piece, CreditRole.ARRANGER, value);
            case LYRICIST -> addName(piece, CreditRole.LYRICIST, value);
            case GENRE -> piece.genres = PieceEntity.cleanList(concat(piece.genres, value));
            case TAG -> piece.tags = PieceEntity.cleanList(concat(piece.tags, value));
        }
    }

    private static void addName(PieceEntity piece, CreditRole role, String name) {
        piece.setNames(role, concat(piece.names(role), name));
    }

    private static List<String> concat(List<String> list, String value) {
        List<String> result = new ArrayList<>(list);
        result.add(value);
        return result;
    }

    private PDDocument load(SheetFileEntity file) throws IOException {
        try (InputStream in = store.open(file.storageKey)) {
            return Loader.loadPDF(new RandomAccessReadBuffer(in));
        }
    }

    // ---- user decisions ------------------------------------------------------------------

    @Transactional
    public List<MetadataSuggestion> list(UUID pieceId) {
        pieces.get(pieceId); // owner check
        return MetadataSuggestionEntity.ofPiece(pieceId).stream().map(MetadataService::toApi).toList();
    }

    @Transactional
    public Piece accept(UUID pieceId, UUID suggestionId) {
        PieceEntity piece = pieces.editable(pieceId);
        MetadataSuggestionEntity s = suggestion(pieceId, suggestionId);
        apply(piece, s.field, s.value);
        s.status = Status.ACCEPTED;
        if (Values.singleValued(s.field)) {
            MetadataSuggestionEntity.<MetadataSuggestionEntity>stream("piece.id = ?1 and field = ?2 and status = ?3 and id <> ?4",
                    pieceId, s.field, Status.PENDING, s.id).forEach(other -> other.status = Status.REJECTED);
        }
        piece.touch();
        PieceEntity.getEntityManager().flush(); // increments the version the client needs for its next save
        return pieces.api(piece);
    }

    @Transactional
    public void reject(UUID pieceId, UUID suggestionId) {
        pieces.editable(pieceId);
        suggestion(pieceId, suggestionId).status = Status.REJECTED;
    }

    private static MetadataSuggestionEntity suggestion(UUID pieceId, UUID suggestionId) {
        return MetadataSuggestionEntity.<MetadataSuggestionEntity>find("id = ?1 and piece.id = ?2", suggestionId, pieceId)
                .firstResultOptional()
                .orElseThrow(() -> new NotFoundException("No suggestion " + suggestionId + " for piece " + pieceId));
    }

    static MetadataSuggestion toApi(MetadataSuggestionEntity e) {
        return new MetadataSuggestion().id(e.id).field(e.field).value(e.value).source(e.source)
                .confidence(Math.round(e.confidence * 100) / 100.0)
                .status(MetadataSuggestion.StatusEnum.valueOf(e.status.name()))
                .autoApplied(e.autoApplied);
    }

}
