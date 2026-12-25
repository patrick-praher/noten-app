package io.github.patrickpraher.notenbank.domain;

import io.github.patrickpraher.notenbank.api.model.Instrument;
import io.github.patrickpraher.notenbank.api.model.PieceType;
import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.*;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/** A piece of music: sheet music (PDF/images) or a chord sheet, with its metadata. */
@Entity
@Table(name = "piece")
public class PieceEntity extends PanacheEntityBase {

    @Id
    @GeneratedValue
    public UUID id;

    @Version
    public long version;

    @Column(nullable = false)
    public String owner;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    public PieceType type;

    @Column(nullable = false, length = 300)
    public String title;

    @Column(length = 300)
    public String subtitle;

    @Column(name = "release_year")
    public Integer year;

    @Column(name = "musical_key", length = 4)
    public String key;

    public Integer tempo;

    @Column(name = "time_signature", length = 5)
    public String timeSignature;

    public Integer difficulty;

    @Column(length = 35)
    public String language;

    @Column(length = 300)
    public String source;

    @Column(columnDefinition = "text")
    public String notes;

    public Integer rating;

    /** Denormalised text of title, people, genres, tags… used for full-text search. */
    @Column(name = "search_text", nullable = false, columnDefinition = "text")
    public String searchText = "";

    @OneToMany(mappedBy = "piece", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("role, position")
    public List<PieceCreditEntity> credits = new ArrayList<>();

    @ElementCollection
    @CollectionTable(name = "piece_genre", joinColumns = @JoinColumn(name = "piece_id"))
    @OrderColumn(name = "position")
    @Column(name = "name", nullable = false, length = 100)
    public List<String> genres = new ArrayList<>();

    @ElementCollection
    @CollectionTable(name = "piece_tag", joinColumns = @JoinColumn(name = "piece_id"))
    @OrderColumn(name = "position")
    @Column(name = "name", nullable = false, length = 100)
    public List<String> tags = new ArrayList<>();

    @ElementCollection
    @CollectionTable(name = "piece_instrument", joinColumns = @JoinColumn(name = "piece_id"))
    @OrderColumn(name = "position")
    @Enumerated(EnumType.STRING)
    @Column(name = "instrument", nullable = false, length = 20)
    public List<Instrument> instruments = new ArrayList<>();

    @OneToMany(mappedBy = "piece", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("position")
    public List<SheetFileEntity> files = new ArrayList<>();

    @OneToOne(mappedBy = "piece", cascade = CascadeType.ALL, orphanRemoval = true, fetch = FetchType.LAZY)
    public ChordSheetEntity chordSheet;

    @Column(name = "created_at", nullable = false)
    public Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    public Instant updatedAt;

    @Column(name = "last_played_at")
    public Instant lastPlayedAt;

    /** The MusicBrainz recording the metadata was taken from (#24); bulk updates only, like favourite */
    @Column(name = "music_brainz_id")
    public UUID musicBrainzId;

    /** Changed by bulk updates only, so marking does not change the version */
    @Column(nullable = false)
    public boolean favourite;

    public static Optional<PieceEntity> findByIdAndOwner(UUID id, String owner) {
        return find("id = ?1 and owner = ?2", id, owner).firstResultOptional();
    }

    public List<String> names(CreditRole role) {
        return credits.stream().filter(c -> c.role == role).map(c -> c.person.name).toList();
    }

    /** Replaces all credits of a role, re-using existing persons of the owner. */
    public void setNames(CreditRole role, List<String> names) {
        credits.removeIf(c -> c.role == role);
        int pos = 0;
        for (String name : cleanList(names)) {
            PieceCreditEntity c = new PieceCreditEntity();
            c.piece = this;
            c.person = PersonEntity.findOrCreate(owner, name);
            c.role = role;
            c.position = pos++;
            credits.add(c);
        }
    }

    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        createdAt = now;
        updatedAt = now;
        updateSearchText();
    }

    /**
     * Must be called after changing metadata: collections (credits, genres…) do not trigger
     * entity callbacks, so the service updates timestamp and search text explicitly.
     */
    public void touch() {
        updatedAt = Instant.now();
        updateSearchText();
    }

    void updateSearchText() {
        searchText = Stream.of(
                        Stream.of(title, subtitle, source),
                        credits.stream().map(c -> c.person.name),
                        genres.stream(), tags.stream(),
                        Stream.of(year == null ? null : year.toString(), notes),
                        Stream.of(chordSheet == null ? null : ChordSheetEntity.lyrics(chordSheet.source)))
                .flatMap(s -> s)
                .filter(s -> s != null && !s.isBlank())
                .map(s -> s.toLowerCase(Locale.ROOT))
                .collect(Collectors.joining(" "));
    }

    /** Trims entries, drops blanks and case-insensitive duplicates, keeps order. */
    public static List<String> cleanList(List<String> values) {
        if (values == null) {
            return new ArrayList<>();
        }
        List<String> result = new ArrayList<>();
        for (String v : values) {
            if (v == null || v.isBlank()) continue;
            String t = v.strip();
            if (result.stream().noneMatch(r -> r.equalsIgnoreCase(t))) {
                result.add(t);
            }
        }
        return result;
    }
}
