package io.github.patrickpraher.notenbank.service;

import io.github.patrickpraher.notenbank.api.model.Job;
import io.github.patrickpraher.notenbank.domain.JobEntity;
import io.github.patrickpraher.notenbank.domain.PieceEntity;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.runtime.ShutdownEvent;
import io.quarkus.runtime.StartupEvent;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Event;
import jakarta.enterprise.event.Observes;
import jakarta.enterprise.event.TransactionPhase;
import jakarta.transaction.Transactional;
import org.jboss.logging.Logger;

import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Jobs kept in the {@code job} table. Extraction on import and on saving a chord sheet takes
 * milliseconds and runs inside that transaction: a background job would change the piece
 * moments after the user got it and turn their next save into a version conflict. Explicit
 * re-runs and slow work (reading the text of all pages, OCR) run in the background: they start once the
 * creating transaction has committed, and unfinished ones resume after a restart. One worker
 * thread, so PDF parsing does not compete with requests on a small NAS.
 */
@ApplicationScoped
public class JobService {

    private static final Logger LOG = Logger.getLogger(JobService.class);
    private static final Duration KEEP_FINISHED = Duration.ofDays(7);

    /** Fired inside the creating transaction, observed after its commit */
    public record Queued(UUID jobId) {
    }

    private final MetadataService metadata;
    private final TextService text;
    private final Event<Queued> queued;
    private final ExecutorService worker = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "notenbank-jobs");
        t.setDaemon(true);
        return t;
    });

    public JobService(MetadataService metadata, TextService text, Event<Queued> queued) {
        this.metadata = metadata;
        this.text = text;
        this.queued = queued;
    }

    /**
     * Extracts metadata now, inside the caller's transaction, and records it as a finished job.
     * A failure is recorded on the job and does not fail the caller.
     */
    @Transactional(Transactional.TxType.MANDATORY)
    public JobEntity extractMetadataNow(PieceEntity piece) {
        JobEntity job = new JobEntity();
        job.id = UUID.randomUUID();
        job.owner = piece.owner;
        job.type = Job.TypeEnum.EXTRACT_METADATA;
        job.pieceId = piece.id;
        try {
            metadata.extract(piece.id);
            job.status = Job.StatusEnum.DONE;
        } catch (java.io.IOException | RuntimeException e) {
            LOG.warnf(e, "Metadata extraction failed for piece %s", piece.id);
            job.status = Job.StatusEnum.FAILED;
            job.error = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
        }
        job.finishedAt = Instant.now();
        job.persist();
        return job;
    }

    /** Queues metadata extraction for a piece in the background; must run inside a transaction. */
    @Transactional(Transactional.TxType.MANDATORY)
    public JobEntity extractMetadata(PieceEntity piece) {
        JobEntity job = new JobEntity();
        job.id = UUID.randomUUID();
        job.owner = piece.owner;
        job.type = Job.TypeEnum.EXTRACT_METADATA;
        job.pieceId = piece.id;
        job.persist();
        queued.fire(new Queued(job.id));
        return job;
    }

    /**
     * Queues reading the text of all pages (text layer or OCR) for the search; must run inside a
     * transaction. Nothing for pieces without PDF or image files.
     */
    @Transactional(Transactional.TxType.MANDATORY)
    public void recognizeText(PieceEntity piece) {
        if (piece.files.stream().noneMatch(f -> f.isPdf() || FileType.isImage(f.mimeType))) {
            return;
        }
        JobEntity job = new JobEntity();
        job.id = UUID.randomUUID();
        job.owner = piece.owner;
        job.type = Job.TypeEnum.RECOGNIZE_TEXT;
        job.pieceId = piece.id;
        job.persist();
        queued.fire(new Queued(job.id));
    }

    void onCommit(@Observes(during = TransactionPhase.AFTER_SUCCESS) Queued event) {
        worker.submit(() -> run(event.jobId()));
    }

    void onStart(@Observes StartupEvent event) {
        List<UUID> pending = QuarkusTransaction.requiringNew().call(() -> {
            JobEntity.delete("status in ?1 and finishedAt < ?2",
                    List.of(Job.StatusEnum.DONE, Job.StatusEnum.FAILED), Instant.now().minus(KEEP_FINISHED));
            JobEntity.update("status = ?1 where status = ?2", Job.StatusEnum.QUEUED, Job.StatusEnum.RUNNING);
            queueUnreadText();
            return JobEntity.<JobEntity>list("status = ?1 order by createdAt", Job.StatusEnum.QUEUED)
                    .stream().map(j -> j.id).toList();
        });
        if (!pending.isEmpty()) {
            LOG.infof("Resuming %d unfinished job(s)", pending.size());
        }
        pending.forEach(id -> worker.submit(() -> run(id)));
    }

    /** Pieces from before text recognition (or whose job got lost) get one job each */
    @SuppressWarnings("unchecked")
    private static void queueUnreadText() {
        List<Object[]> unread = PieceEntity.getEntityManager().createNativeQuery("""
                select p.id, p.owner from piece p
                where p.text_indexed_at is null
                  and exists (select 1 from sheet_file f where f.piece_id = p.id
                              and f.mime_type in ('application/pdf', 'image/png', 'image/jpeg'))
                  and not exists (select 1 from job j where j.piece_id = p.id and j.type = 'RECOGNIZE_TEXT'
                                  and j.status = 'QUEUED')""").getResultList();
        for (Object[] row : unread) {
            JobEntity job = new JobEntity();
            job.id = UUID.randomUUID();
            job.owner = (String) row[1];
            job.type = Job.TypeEnum.RECOGNIZE_TEXT;
            job.pieceId = (UUID) row[0];
            job.persist();
        }
    }

    void onStop(@Observes ShutdownEvent event) {
        worker.shutdownNow();
    }

    void run(UUID jobId) {
        try {
            JobEntity started = QuarkusTransaction.requiringNew().call(() -> {
                JobEntity job = JobEntity.findById(jobId);
                if (job == null || job.status != Job.StatusEnum.QUEUED) {
                    return null;
                }
                job.status = Job.StatusEnum.RUNNING;
                return job;
            });
            if (started == null || started.pieceId == null) {
                return;
            }
            UUID pieceId = started.pieceId;
            if (started.type == Job.TypeEnum.RECOGNIZE_TEXT) {
                text.recognize(pieceId); // its own short transactions: OCR takes a while
            } else {
                QuarkusTransaction.requiringNew().run(() -> {
                    try {
                        metadata.extract(pieceId);
                    } catch (java.io.IOException e) {
                        throw new java.io.UncheckedIOException(e);
                    }
                });
            }
            finish(jobId, Job.StatusEnum.DONE, null);
        } catch (java.io.IOException | RuntimeException e) {
            LOG.warnf(e, "Job %s failed", jobId);
            finish(jobId, Job.StatusEnum.FAILED, e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage());
        }
    }

    private static void finish(UUID jobId, Job.StatusEnum status, String error) {
        QuarkusTransaction.requiringNew().run(() -> {
            JobEntity job = JobEntity.findById(jobId);
            if (job != null) {
                job.status = status;
                job.error = error;
                job.finishedAt = Instant.now();
            }
        });
    }

    public static Job toApi(JobEntity e) {
        return new Job().id(e.id).type(e.type).status(e.status).pieceId(e.pieceId).error(e.error)
                .createdAt(e.createdAt.atOffset(ZoneOffset.UTC))
                .finishedAt(e.finishedAt == null ? null : e.finishedAt.atOffset(ZoneOffset.UTC));
    }
}
