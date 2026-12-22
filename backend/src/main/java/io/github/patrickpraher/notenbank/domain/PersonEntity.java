package io.github.patrickpraher.notenbank.domain;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.*;

import java.util.Optional;
import java.util.UUID;

/** An artist, composer, arranger or lyricist. Names are unique per owner (case-insensitive). */
@Entity
@Table(name = "person")
public class PersonEntity extends PanacheEntityBase {

    @Id
    @GeneratedValue
    public UUID id;

    @Column(nullable = false)
    public String owner;

    @Column(nullable = false, length = 200)
    public String name;

    @Column(name = "sort_name", length = 200)
    public String sortName;

    public UUID mbid;

    public static Optional<PersonEntity> findByName(String owner, String name) {
        return find("owner = ?1 and lower(name) = lower(?2)", owner, name).firstResultOptional();
    }

    /** Returns the existing person with this name or creates a new one. */
    public static PersonEntity findOrCreate(String owner, String name) {
        return findByName(owner, name).orElseGet(() -> {
            PersonEntity p = new PersonEntity();
            p.owner = owner;
            p.name = name;
            p.persist();
            return p;
        });
    }
}
