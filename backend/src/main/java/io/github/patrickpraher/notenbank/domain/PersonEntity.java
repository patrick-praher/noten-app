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

    /**
     * Returns the existing person with this name or creates a new one. Safe when several requests
     * create the same person at the same time: the insert waits for a concurrent one and then
     * leaves it alone instead of failing on the unique index.
     */
    public static PersonEntity findOrCreate(String owner, String name) {
        return findByName(owner, name).orElseGet(() -> {
            getEntityManager().createNativeQuery("""
                            insert into person (id, owner, name) values (?1, ?2, ?3)
                            on conflict (owner, (lower(name))) do nothing""")
                    .setParameter(1, UUID.randomUUID())
                    .setParameter(2, owner)
                    .setParameter(3, name)
                    .executeUpdate();
            return findByName(owner, name).orElseThrow();
        });
    }
}
