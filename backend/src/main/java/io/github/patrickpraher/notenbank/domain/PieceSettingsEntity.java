package io.github.patrickpraher.notenbank.domain;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.*;

import java.io.Serializable;
import java.time.Instant;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/** How one user views one piece. Null columns mean "use the default". */
@Entity
@Table(name = "piece_settings")
@IdClass(PieceSettingsEntity.Key.class)
public class PieceSettingsEntity extends PanacheEntityBase {

    @Id
    public String owner;

    @Id
    @Column(name = "piece_id")
    public UUID pieceId;

    public Integer transpose;
    public Integer capo;
    @Column(length = 5)
    public String accidentals;
    @Column(length = 64)
    public String strum;
    @Column(name = "last_page")
    public Integer lastPage;
    @Column(name = "display_mode", length = 6)
    public String displayMode;
    @Column(name = "font_size")
    public Float fontSize;

    @Column(name = "scroll_duration")
    public Integer scrollDuration;

    @Column(name = "half_page")
    public Boolean halfPage;

    public Boolean simplify;

    /** all four or none */
    @Column(name = "crop_top")
    public Float cropTop;

    @Column(name = "crop_right")
    public Float cropRight;

    @Column(name = "crop_bottom")
    public Float cropBottom;

    @Column(name = "crop_left")
    public Float cropLeft;

    /** JSON array of Bookmark */
    public String bookmarks;

    /** JSON array of LinkPoint */
    public String links;

    /** JSON array of PageRotation (#75) */
    public String rotations;

    public Float brightness;
    public Float contrast;

    @Column(name = "updated_at", nullable = false)
    public Instant updatedAt;

    public static Optional<PieceSettingsEntity> find(String owner, UUID pieceId) {
        return find("owner = ?1 and pieceId = ?2", owner, pieceId).firstResultOptional();
    }

    public static class Key implements Serializable {
        public String owner;
        public UUID pieceId;

        @Override
        public boolean equals(Object o) {
            return o instanceof Key k && Objects.equals(owner, k.owner) && Objects.equals(pieceId, k.pieceId);
        }

        @Override
        public int hashCode() {
            return Objects.hash(owner, pieceId);
        }
    }
}
