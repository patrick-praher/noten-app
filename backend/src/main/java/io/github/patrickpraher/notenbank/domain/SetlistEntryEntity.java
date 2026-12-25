package io.github.patrickpraher.notenbank.domain;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.*;

import java.util.UUID;

/** One place in a setlist: a piece and an optional note for this performance. */
@Entity
@Table(name = "setlist_entry")
public class SetlistEntryEntity extends PanacheEntityBase {

    @Id
    @GeneratedValue
    public UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "setlist_id")
    public SetlistEntity setlist;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "piece_id")
    public PieceEntity piece;

    @Column(nullable = false)
    public int position;

    @Column(length = 500)
    public String notes;
}
