package io.github.patrickpraher.notenbank.domain;

import io.github.patrickpraher.notenbank.api.model.MetadataField;
import io.github.patrickpraher.notenbank.api.model.SuggestionSource;
import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.*;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Entity
@Table(name = "metadata_suggestion")
public class MetadataSuggestionEntity extends PanacheEntityBase {

    public enum Status { PENDING, ACCEPTED, REJECTED }

    @Id
    public UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "piece_id")
    public PieceEntity piece;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    public MetadataField field;

    @Column(nullable = false, length = 300)
    public String value;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    public SuggestionSource source;

    @Column(nullable = false)
    public float confidence;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    public Status status = Status.PENDING;

    @Column(name = "auto_applied", nullable = false)
    public boolean autoApplied;

    @Column(name = "created_at", nullable = false)
    public Instant createdAt = Instant.now();

    public static List<MetadataSuggestionEntity> ofPiece(UUID pieceId) {
        return list("piece.id = ?1 order by field, confidence desc, value", pieceId);
    }
}
