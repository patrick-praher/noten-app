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

    /** First page of the document shown in the piece (1-based); null = 1. */
    @Column(name = "first_page")
    public Integer firstPage;

    /** Last page shown (inclusive); null = last page of the document. */
    @Column(name = "last_page")
    public Integer lastPage;

    @Column(name = "created_at", nullable = false)
    public Instant createdAt;

    public boolean isPdf() {
        return "application/pdf".equals(mimeType);
    }

    public int fromPage() {
        return firstPage != null ? firstPage : 1;
    }

    /** Last page shown; for documents of unknown length the first page. */
    public int toPage() {
        if (lastPage != null) return lastPage;
        return pageCount != null ? pageCount : fromPage();
    }

    public static long countBySha(String sha256) {
        return count("sha256", sha256);
    }
}
