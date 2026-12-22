package io.github.patrickpraher.notenbank.service;

import io.github.patrickpraher.notenbank.api.model.Piece;
import io.github.patrickpraher.notenbank.api.model.PieceInput;
import io.github.patrickpraher.notenbank.domain.PieceEntity;
import io.github.patrickpraher.notenbank.domain.SheetFileEntity;
import io.github.patrickpraher.notenbank.security.CurrentUser;
import io.github.patrickpraher.notenbank.storage.FileStore;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.persistence.OptimisticLockException;
import jakarta.transaction.Transactional;
import jakarta.ws.rs.NotFoundException;
import org.jboss.logging.Logger;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

@ApplicationScoped
public class PieceService {

    private static final Logger LOG = Logger.getLogger(PieceService.class);

    private final CurrentUser user;
    private final FileStore fileStore;

    public PieceService(CurrentUser user, FileStore fileStore) {
        this.user = user;
        this.fileStore = fileStore;
    }

    public PieceEntity get(UUID id) {
        return PieceEntity.findByIdAndOwner(id, user.id())
                .orElseThrow(() -> new NotFoundException("Piece " + id + " not found"));
    }

    @Transactional
    public Piece find(UUID id) {
        return PieceMapper.toApi(get(id));
    }

    @Transactional
    public Piece create(PieceInput input) {
        PieceEntity e = new PieceEntity();
        e.owner = user.id();
        PieceMapper.apply(input, e);
        e.persist();
        return PieceMapper.toApi(e);
    }

    @Transactional
    public Piece update(UUID id, long expectedVersion, PieceInput input) {
        PieceEntity e = get(id);
        if (e.version != expectedVersion) {
            throw new OptimisticLockException("Piece was changed in the meantime (version "
                    + e.version + ", you sent " + expectedVersion + ")");
        }
        PieceMapper.apply(input, e);
        e.touch();
        PieceEntity.getEntityManager().flush(); // increments version
        return PieceMapper.toApi(e);
    }

    @Transactional
    public void delete(UUID id) {
        PieceEntity e = get(id);
        List<SheetFileEntity> files = List.copyOf(e.files);
        e.delete();
        PieceEntity.getEntityManager().flush();
        for (SheetFileEntity f : files) {
            deleteContentIfUnused(f.sha256, f.pageCount);
        }
    }

    /** Removes stored content once no sheet file references its hash any more. */
    void deleteContentIfUnused(String sha256, Integer pageCount) {
        if (SheetFileEntity.countBySha(sha256) == 0) {
            try {
                fileStore.delete(FileStore.contentKey(sha256));
                for (int page = 1; page <= Math.max(1, pageCount == null ? 1 : pageCount); page++) {
                    fileStore.delete(FileStore.thumbnailKey(sha256, page));
                }
            } catch (IOException ex) {
                LOG.warnf(ex, "Could not delete stored content %s", sha256);
            }
        }
    }
}
