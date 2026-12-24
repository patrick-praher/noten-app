package io.github.patrickpraher.notenbank.service;

import io.github.patrickpraher.notenbank.api.model.BulkUpdate;
import io.github.patrickpraher.notenbank.api.model.Instrument;
import io.github.patrickpraher.notenbank.api.model.Piece;
import io.github.patrickpraher.notenbank.api.model.PieceInput;
import io.github.patrickpraher.notenbank.domain.CreditRole;
import io.github.patrickpraher.notenbank.domain.PieceEntity;
import io.github.patrickpraher.notenbank.domain.PieceMediaEntity;
import io.github.patrickpraher.notenbank.domain.SheetFileEntity;
import io.github.patrickpraher.notenbank.security.CurrentUser;
import io.github.patrickpraher.notenbank.storage.FileStore;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.persistence.OptimisticLockException;
import jakarta.transaction.Transactional;
import jakarta.ws.rs.NotFoundException;
import org.jboss.logging.Logger;

import java.io.IOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Locale;
import java.util.List;
import java.util.UUID;

@ApplicationScoped
public class PieceService {

    private static final Logger LOG = Logger.getLogger(PieceService.class);

    private final CurrentUser user;
    private final FileStore fileStore;
    private final Access access;

    public PieceService(CurrentUser user, FileStore fileStore, Access access) {
        this.user = user;
        this.fileStore = fileStore;
        this.access = access;
    }

    /** The piece if the user can see it (own or shared, #34), else 404 */
    public PieceEntity get(UUID id) {
        return access.readable(id);
    }

    /** The piece if the user may change it: 404 without access, 403 when shared to view only */
    public PieceEntity editable(UUID id) {
        return access.editable(id);
    }

    /** The user's own piece (deleting, sharing, splitting): 403 when it is only shared */
    public PieceEntity owned(UUID id) {
        return access.owned(id);
    }

    /** The piece for the API, with the user's access, its owner and their own favourite */
    public Piece api(PieceEntity e) {
        return access.decorate(PieceMapper.toApi(e));
    }

    @Transactional
    public Piece find(UUID id) {
        return api(get(id));
    }

    @Transactional
    public Piece create(PieceInput input) {
        PieceEntity e = new PieceEntity();
        e.owner = user.id();
        PieceMapper.apply(input, e);
        e.persist();
        return api(e);
    }

    @Transactional
    public Piece update(UUID id, long expectedVersion, PieceInput input) {
        PieceEntity e = editable(id);
        if (e.version != expectedVersion) {
            throw new OptimisticLockException("Piece was changed in the meantime (version "
                    + e.version + ", you sent " + expectedVersion + ")");
        }
        PieceMapper.apply(input, e);
        e.touch();
        PieceEntity.getEntityManager().flush(); // increments version
        return api(e);
    }

    /**
     * Adds and removes list values on several pieces in one transaction. All pieces must belong
     * to the user, otherwise nothing changes (404).
     *
     * @return the number of pieces that actually changed
     */
    @Transactional
    public int bulkUpdate(BulkUpdate u) {
        List<UUID> ids = u.getPieceIds().stream().distinct().toList();
        List<PieceEntity> list = PieceEntity.list("id in ?1 and owner = ?2", ids, user.id());
        if (list.size() != ids.size()) {
            throw new NotFoundException((ids.size() - list.size()) + " of the pieces do not exist");
        }
        int changed = 0;
        for (PieceEntity p : list) {
            boolean c = names(p, CreditRole.ARTIST, u.getAddArtists(), u.getRemoveArtists());
            c |= names(p, CreditRole.COMPOSER, u.getAddComposers(), u.getRemoveComposers());
            List<String> genres = edit(p.genres, u.getAddGenres(), u.getRemoveGenres());
            if (!genres.equals(p.genres)) {
                p.genres = genres;
                c = true;
            }
            List<String> tags = edit(p.tags, u.getAddTags(), u.getRemoveTags());
            if (!tags.equals(p.tags)) {
                p.tags = tags;
                c = true;
            }
            List<Instrument> instruments = new ArrayList<>(p.instruments);
            if (u.getAddInstruments() != null) u.getAddInstruments().stream().filter(i -> !instruments.contains(i)).forEach(instruments::add);
            if (u.getRemoveInstruments() != null) instruments.removeAll(u.getRemoveInstruments());
            if (!instruments.equals(p.instruments)) {
                p.instruments = instruments;
                c = true;
            }
            if (c) {
                p.touch();
                changed++;
            }
        }
        return changed;
    }

    private static boolean names(PieceEntity p, CreditRole role, List<String> add, List<String> remove) {
        List<String> before = p.names(role);
        List<String> after = edit(before, add, remove);
        if (after.equals(before)) {
            return false;
        }
        p.setNames(role, after);
        return true;
    }

    /** Current values plus {@code add}, minus {@code remove} (case-insensitive), without duplicates. */
    static List<String> edit(List<String> current, List<String> add, List<String> remove) {
        List<String> result = new ArrayList<>(current);
        if (add != null) result.addAll(add);
        result = PieceEntity.cleanList(result);
        if (remove != null) {
            List<String> drop = remove.stream().map(r -> r.strip().toLowerCase(Locale.ROOT)).toList();
            result.removeIf(v -> drop.contains(v.toLowerCase(Locale.ROOT)));
        }
        return result;
    }

    /** Without touching the version: an open editor can still save. Per user for shared pieces. */
    @Transactional
    public void setFavourite(UUID id, boolean favourite) {
        if (PieceEntity.update("favourite = ?1 where id = ?2 and owner = ?3", favourite, id, user.id()) == 0) {
            get(id); // 404 unless shared with the user
            access.saveState(id, favourite, null);
        }
    }

    @Transactional
    public void played(UUID id) {
        Instant now = Instant.now();
        if (PieceEntity.update("lastPlayedAt = ?1 where id = ?2 and owner = ?3", now, id, user.id()) == 0) {
            get(id);
            access.saveState(id, null, now);
        }
    }

    @Transactional
    public void delete(UUID id) {
        PieceEntity e = owned(id);
        List<SheetFileEntity> files = List.copyOf(e.files);
        List<String> recordings = PieceMediaEntity.audioShas(id);
        PieceMediaEntity.delete("pieceId", id);
        e.delete();
        PieceEntity.getEntityManager().flush();
        for (SheetFileEntity f : files) {
            deleteContentIfUnused(f.sha256, f.pageCount);
        }
        for (String sha : recordings) {
            if (PieceMediaEntity.countBySha(sha) == 0) {
                try {
                    fileStore.delete(FileStore.mediaKey(sha));
                } catch (IOException ex) {
                    LOG.warnf(ex, "Could not delete recording %s", sha);
                }
            }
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
