package io.github.patrickpraher.notenbank.domain;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/** A piece, a setlist or (both empty) the owner's whole library shared with another user (#34). */
@Entity
@Table(name = "share")
public class ShareEntity extends PanacheEntityBase {

    @Id
    public UUID id;

    @Column(nullable = false)
    public String owner;

    @Column(nullable = false)
    public String grantee;

    @Column(name = "piece_id")
    public UUID pieceId;

    @Column(name = "setlist_id")
    public UUID setlistId;

    /** VIEW or EDIT */
    @Column(nullable = false, length = 4)
    public String permission;

    @Column(name = "created_at", nullable = false)
    public Instant createdAt;
}
