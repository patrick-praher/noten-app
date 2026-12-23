package io.github.patrickpraher.notenbank.domain;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.*;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** An ordered list of pieces, played one after another. */
@Entity
@Table(name = "setlist")
public class SetlistEntity extends PanacheEntityBase {

    @Id
    @GeneratedValue
    public UUID id;

    @Version
    public long version;

    @Column(nullable = false)
    public String owner;

    @Column(nullable = false, length = 200)
    public String name;

    @Column(name = "event_date")
    public LocalDate date;

    @OneToMany(mappedBy = "setlist", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("position")
    public List<SetlistEntryEntity> entries = new ArrayList<>();

    @Column(name = "created_at", nullable = false)
    public Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    public Instant updatedAt;

    @PrePersist
    void created() {
        createdAt = updatedAt = Instant.now();
    }

    public void touch() {
        updatedAt = Instant.now();
    }

    /** Writes the list order into the entries' position column. */
    public void renumber() {
        for (int i = 0; i < entries.size(); i++) {
            entries.get(i).position = i;
        }
    }

    public static Optional<SetlistEntity> findByIdAndOwner(UUID id, String owner) {
        return find("id = ?1 and owner = ?2", id, owner).firstResultOptional();
    }

    public static List<SetlistEntity> listByOwner(String owner) {
        return list("owner", owner);
    }
}
