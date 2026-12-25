package io.github.patrickpraher.notenbank.domain;

import io.github.patrickpraher.notenbank.api.model.Job;
import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.*;

import java.time.Instant;
import java.util.UUID;

/** A unit of background work, kept in the database so it survives a restart. */
@Entity
@Table(name = "job")
public class JobEntity extends PanacheEntityBase {

    @Id
    public UUID id;

    @Column(nullable = false)
    public String owner;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    public Job.TypeEnum type;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    public Job.StatusEnum status = Job.StatusEnum.QUEUED;

    @Column(name = "piece_id")
    public UUID pieceId;

    @Column(columnDefinition = "text")
    public String error;

    @Column(name = "created_at", nullable = false)
    public Instant createdAt = Instant.now();

    @Column(name = "finished_at")
    public Instant finishedAt;
}
