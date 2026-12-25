package io.github.patrickpraher.notenbank.domain;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.*;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** A recording or YouTube video attached to a piece (#31). Rows go with the piece (on delete cascade). */
@Entity
@Table(name = "piece_media")
public class PieceMediaEntity extends PanacheEntityBase {

    public enum Kind { AUDIO, YOUTUBE }

    @Id
    @GeneratedValue
    public UUID id;

    @Column(name = "piece_id", nullable = false)
    public UUID pieceId;

    @Column(nullable = false)
    public int position;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    public Kind kind;

    @Column(nullable = false, length = 200)
    public String title;

    @Column(name = "storage_key")
    public String storageKey;

    @Column(length = 64)
    public String sha256;

    @Column(name = "mime_type")
    public String mimeType;

    public Long size;

    @Column(name = "video_id", length = 11)
    public String videoId;

    @Column(name = "start_seconds")
    public Integer start;

    @Column(name = "created_at", nullable = false)
    public Instant createdAt;

    public static List<PieceMediaEntity> forPiece(UUID pieceId) {
        return list("pieceId = ?1 order by position, createdAt", pieceId);
    }

    public static long countBySha(String sha256) {
        return count("sha256", sha256);
    }

    /** Hashes of the recordings of a piece, to clean up their content after it is deleted. */
    public static List<String> audioShas(UUID pieceId) {
        return find("select distinct m.sha256 from PieceMediaEntity m where m.pieceId = ?1 and m.sha256 is not null", pieceId)
                .project(String.class).list();
    }
}
