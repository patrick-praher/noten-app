package io.github.patrickpraher.notenbank.domain;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.*;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/** A saved library search ("smart collection"). */
@Entity
@Table(name = "collection")
public class CollectionEntity extends PanacheEntityBase {

    @Id
    @GeneratedValue
    public UUID id;

    @Column(nullable = false)
    public String owner;

    @Column(nullable = false, length = 100)
    public String name;

    /** The search as JSON (CollectionFilter) */
    @Column(nullable = false)
    public String filter;

    @Column(name = "created_at", nullable = false)
    public Instant createdAt;

    @PrePersist
    void created() {
        createdAt = Instant.now();
    }

    public static Optional<CollectionEntity> findByIdAndOwner(UUID id, String owner) {
        return find("id = ?1 and owner = ?2", id, owner).firstResultOptional();
    }
}
