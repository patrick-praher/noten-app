package io.github.patrickpraher.notenbank.domain;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;

/** A user who has logged in, so others can pick them when sharing (#34). */
@Entity
@Table(name = "app_user")
public class AppUserEntity extends PanacheEntityBase {

    @Id
    public String id;

    @Column(nullable = false)
    public String name;

    @Column(name = "seen_at", nullable = false)
    public Instant seenAt;

    /** The name to show for a user id; the id itself for someone who never logged in */
    public static String nameOf(String id) {
        AppUserEntity u = findById(id);
        return u == null ? id : u.name;
    }
}
