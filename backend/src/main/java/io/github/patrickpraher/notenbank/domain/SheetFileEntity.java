package io.github.patrickpraher.notenbank.domain;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.*;

import java.time.Instant;
import java.util.UUID;

/** A stored PDF or image belonging to a piece. The file content lives in the FileStore. */
@Entity
@Table(name = "sheet_file")
public class SheetFileEntity extends PanacheEntityBase {

    @Id
    @GeneratedValue
    public UUID id;

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(name = "piece_id")
    public PieceEntity piece;

    @Column(nullable = false)
    public int position;

    @Column(name = "storage_key", nullable = false)
    public String storageKey;

    @Column(nullable = false, length = 64)
    public String sha256;

    @Column(nullable = false, length = 500)
    public String filename;

    @Column(name = "mime_type", nullable = false)
    public String mimeType;

    @Column(nullable = false)
    public long size;

    @Column(name = "page_count")
    public Integer pageCount;

    @Column(name = "created_at", nullable = false)
    public Instant createdAt;

    public static long countBySha(String sha256) {
        return count("sha256", sha256);
    }
}
