package io.github.patrickpraher.notenbank.domain;

import jakarta.persistence.*;

import java.util.UUID;

/** Links a person to a piece in a role, keeping the order given by the user. */
@Entity
@Table(name = "piece_credit")
public class PieceCreditEntity {

    @Id
    @GeneratedValue
    public UUID id;

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(name = "piece_id")
    public PieceEntity piece;

    @ManyToOne(optional = false)
    @JoinColumn(name = "person_id")
    public PersonEntity person;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    public CreditRole role;

    @Column(nullable = false)
    public int position;
}
