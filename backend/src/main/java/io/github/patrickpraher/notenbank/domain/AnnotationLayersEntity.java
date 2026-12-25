package io.github.patrickpraher.notenbank.domain;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.*;

import java.io.Serializable;
import java.time.Instant;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/** The annotation layers of one user for one piece (#19), as JSON. */
@Entity
@Table(name = "annotation_layers")
@IdClass(AnnotationLayersEntity.Key.class)
public class AnnotationLayersEntity extends PanacheEntityBase {

    @Id
    public String owner;

    @Id
    @Column(name = "piece_id")
    public UUID pieceId;

    @Column(nullable = false, columnDefinition = "text")
    public String layers;

    @Column(name = "updated_at", nullable = false)
    public Instant updatedAt;

    public static Optional<AnnotationLayersEntity> find(String owner, UUID pieceId) {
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
