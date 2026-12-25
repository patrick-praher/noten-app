package io.github.patrickpraher.notenbank.service;

import io.github.patrickpraher.notenbank.api.model.Setlist;
import io.github.patrickpraher.notenbank.api.model.SetlistEntry;
import io.github.patrickpraher.notenbank.api.model.SetlistEntryInput;
import io.github.patrickpraher.notenbank.api.model.SetlistInput;
import io.github.patrickpraher.notenbank.api.model.SetlistSummary;
import io.github.patrickpraher.notenbank.domain.PieceEntity;
import io.github.patrickpraher.notenbank.domain.SetlistEntity;
import io.github.patrickpraher.notenbank.domain.SetlistEntryEntity;
import io.github.patrickpraher.notenbank.security.CurrentUser;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.persistence.OptimisticLockException;
import jakarta.transaction.Transactional;
import jakarta.ws.rs.NotFoundException;

import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Setlists of the current user and those shared with them (#34). Pieces in a setlist must be
 * ones the user can see; everyone the setlist is shared with can then see them too.
 */
@ApplicationScoped
public class SetlistService {

    private final CurrentUser user;
    private final Access access;

    public SetlistService(CurrentUser user, Access access) {
        this.user = user;
        this.access = access;
    }

    /** Coming dates first (soonest first), then undated ones by name, then past dates (latest first). */
    @Transactional
    public List<SetlistSummary> list() {
        LocalDate today = LocalDate.now();
        Comparator<SetlistEntity> order = Comparator
                .<SetlistEntity>comparingInt(s -> s.date == null ? 1 : s.date.isBefore(today) ? 2 : 0)
                .thenComparing((a, b) -> {
                    if (a.date == null || b.date == null) return 0;
                    return a.date.isBefore(today) ? b.date.compareTo(a.date) : a.date.compareTo(b.date);
                })
                .thenComparing(s -> s.name.toLowerCase());
        return access.setlists().stream().sorted(order).map(this::toSummary).toList();
    }

    public SetlistEntity get(UUID id) {
        return access.readableSetlist(id);
    }

    @Transactional
    public Setlist find(UUID id) {
        return toApi(get(id));
    }

    @Transactional
    public Setlist create(SetlistInput input) {
        SetlistEntity s = new SetlistEntity();
        s.owner = user.id();
        s.name = input.getName().strip();
        s.date = input.getDate();
        replaceEntries(s, input.getEntries() == null ? List.of() : input.getEntries());
        s.persist();
        return toApi(s);
    }

    @Transactional
    public Setlist update(UUID id, long expectedVersion, SetlistInput input) {
        SetlistEntity s = access.editableSetlist(id);
        if (s.version != expectedVersion) {
            throw new OptimisticLockException("Setlist was changed in the meantime (version "
                    + s.version + ", you sent " + expectedVersion + ")");
        }
        s.name = input.getName().strip();
        s.date = input.getDate();
        replaceEntries(s, input.getEntries() == null ? List.of() : input.getEntries());
        s.touch();
        SetlistEntity.getEntityManager().flush(); // increments version
        return toApi(s);
    }

    @Transactional
    public Setlist append(UUID id, List<UUID> pieceIds) {
        SetlistEntity s = access.editableSetlist(id);
        Map<UUID, PieceEntity> pieces = ownPieces(pieceIds, s);
        for (UUID pieceId : pieceIds) {
            s.entries.add(newEntry(s, pieces.get(pieceId), null));
        }
        s.renumber();
        s.touch();
        SetlistEntity.getEntityManager().flush();
        return toApi(s);
    }

    @Transactional
    public void delete(UUID id) {
        access.ownedSetlist(id).delete();
    }

    /** Entries sent with an id of this setlist keep their identity; all others are new. */
    private void replaceEntries(SetlistEntity s, List<SetlistEntryInput> inputs) {
        Map<UUID, PieceEntity> pieces = ownPieces(inputs.stream().map(SetlistEntryInput::getPieceId).toList(), s);
        Map<UUID, SetlistEntryEntity> existing = s.entries.stream()
                .collect(Collectors.toMap(e -> e.id, Function.identity()));
        Set<UUID> reused = new HashSet<>();
        List<SetlistEntryEntity> next = inputs.stream().map(in -> {
            SetlistEntryEntity e = in.getId() == null ? null : existing.get(in.getId());
            if (e == null || !e.piece.id.equals(in.getPieceId()) || !reused.add(e.id)) {
                return newEntry(s, pieces.get(in.getPieceId()), in.getNotes());
            }
            e.notes = blankToNull(in.getNotes());
            return e;
        }).toList();
        s.entries.clear();
        s.entries.addAll(next);
        s.renumber();
    }

    private static SetlistEntryEntity newEntry(SetlistEntity s, PieceEntity piece, String notes) {
        SetlistEntryEntity e = new SetlistEntryEntity();
        e.setlist = s;
        e.piece = piece;
        e.notes = blankToNull(notes);
        return e;
    }

    /**
     * All pieces by id, or 404 when one is missing or not visible to the user: then nothing
     * changes. Pieces already in the setlist stay allowed (someone it is shared with may reorder
     * pieces they only see through it).
     */
    private Map<UUID, PieceEntity> ownPieces(Collection<UUID> ids, SetlistEntity setlist) {
        Set<UUID> distinct = new HashSet<>(ids);
        if (distinct.isEmpty()) return Map.of();
        Map<UUID, PieceEntity> found = new HashMap<>();
        if (setlist != null) {
            setlist.entries.stream().map(e -> e.piece).filter(p -> distinct.contains(p.id)).forEach(p -> found.put(p.id, p));
        }
        for (UUID id : distinct) {
            if (!found.containsKey(id)) found.put(id, access.readable(id));
        }
        return found;
    }

    SetlistSummary toSummary(SetlistEntity s) {
        return new SetlistSummary()
                .id(s.id).name(s.name).date(s.date).entryCount(s.entries.size()).version(s.version)
                .updatedAt(s.updatedAt.atOffset(ZoneOffset.UTC))
                .access(access.api(s)).ownerName(access.ownerName(s)).shared(access.shared(s));
    }

    Setlist toApi(SetlistEntity s) {
        List<SetlistEntry> entries = s.entries.stream()
                .map(e -> new SetlistEntry().id(e.id).piece(PieceMapper.toSummary(e.piece)).notes(e.notes))
                .toList();
        access.decorate(entries.stream().map(SetlistEntry::getPiece).toList());
        return new Setlist()
                .id(s.id).name(s.name).date(s.date).version(s.version)
                .updatedAt(s.updatedAt.atOffset(ZoneOffset.UTC))
                .access(access.api(s)).ownerName(access.ownerName(s)).shared(access.shared(s))
                .entries(entries);
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }
}
