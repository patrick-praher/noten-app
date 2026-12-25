package io.github.patrickpraher.notenbank.domain;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.*;

import java.io.Serializable;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/** The drawings of one user on one page of a piece (#19), as JSON. */
@Entity
@Table(name = "annotation_page")
@IdClass(AnnotationPageEntity.Key.class)
public class AnnotationPageEntity extends PanacheEntityBase {

    @Id
    public String owner;

    @Id
    @Column(name = "piece_id")
    public UUID pieceId;

    @Id
    public int page;

    @Column(nullable = false, columnDefinition = "text")
    public String items;

    @Column(name = "updated_at", nullable = false)
    public Instant updatedAt;

    public static List<AnnotationPageEntity> forPiece(String owner, UUID pieceId) {
        return list("owner = ?1 and pieceId = ?2 order by page", owner, pieceId);
    }

    public static Optional<AnnotationPageEntity> find(String owner, UUID pieceId, int page) {
        return find("owner = ?1 and pieceId = ?2 and page = ?3", owner, pieceId, page).firstResultOptional();
    }

    public static class Key implements Serializable {
        public String owner;
        public UUID pieceId;
        public int page;

        @Override
        public boolean equals(Object o) {
            return o instanceof Key k && Objects.equals(owner, k.owner) && Objects.equals(pieceId, k.pieceId) && page == k.page;
        }

        @Override
        public int hashCode() {
            return Objects.hash(owner, pieceId, page);
        }
    }
}
