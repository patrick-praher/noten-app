package io.github.patrickpraher.notenbank.service;

import io.github.patrickpraher.notenbank.api.model.Piece;
import io.github.patrickpraher.notenbank.api.model.PieceSummary;
import io.github.patrickpraher.notenbank.domain.AppUserEntity;
import io.github.patrickpraher.notenbank.domain.PieceEntity;
import io.github.patrickpraher.notenbank.domain.SetlistEntity;
import io.github.patrickpraher.notenbank.security.CurrentUser;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.persistence.EntityManager;
import jakarta.ws.rs.ForbiddenException;
import jakarta.ws.rs.NotFoundException;

import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Who may do what with pieces and setlists (#34). A piece is the user's own, or shared with them:
 * directly, through a setlist that contains it, or with the owner's whole library. EDIT lets them
 * change it, only the owner deletes and shares. Annotations and view settings are kept per user
 * anyway; favourite and "last played" of shared pieces are kept per user in piece_user_state.
 * Someone without access gets 404, as if the piece did not exist; someone who may only view gets 403.
 */
@ApplicationScoped
public class Access {

    public enum Level { NONE, VIEW, EDIT, OWNER }

    /** SQL condition on piece {@code p}: the user {@code :me} can see it */
    public static final String READABLE = """
            (p.owner = :me or exists (select 1 from share s where s.grantee = :me and (s.piece_id = p.id
                 or (s.piece_id is null and s.setlist_id is null and s.owner = p.owner)
                 or exists (select 1 from setlist_entry e where e.setlist_id = s.setlist_id and e.piece_id = p.id))))""";

    private static final String EDITABLE_SHARE = """
            exists (select 1 from share s where s.grantee = :me and s.permission = 'EDIT' and (s.piece_id = p.id
                 or (s.piece_id is null and s.setlist_id is null and s.owner = p.owner)))""";

    private static final String LEVEL = "case when p.owner = :me then 3 when " + EDITABLE_SHARE + " then 2 when "
            + READABLE + " then 1 else 0 end";

    /** SQL: is the piece {@code p} shared by its owner with anyone */
    private static final String SHARED = """
            exists (select 1 from share s where s.owner = p.owner and (s.piece_id = p.id
                 or (s.piece_id is null and s.setlist_id is null)
                 or exists (select 1 from setlist_entry e where e.setlist_id = s.setlist_id and e.piece_id = p.id)))""";

    private final CurrentUser user;
    private final EntityManager em;

    public Access(CurrentUser user, EntityManager em) {
        this.user = user;
        this.em = em;
    }

    // ---- pieces --------------------------------------------------------------------------

    public Level level(PieceEntity piece) {
        if (piece.owner.equals(user.id())) return Level.OWNER;
        Number n = (Number) em.createNativeQuery("select " + LEVEL + " from piece p where p.id = :id")
                .setParameter("me", user.id()).setParameter("id", piece.id).getSingleResult();
        return Level.values()[n.intValue()];
    }

    /** The piece if the user can see it, else 404 */
    public PieceEntity readable(UUID id) {
        PieceEntity p = PieceEntity.findById(id);
        if (p == null || level(p) == Level.NONE) {
            throw new NotFoundException("Piece " + id + " not found");
        }
        return p;
    }

    /** The piece if the user may change it: 404 without access, 403 when only viewing */
    public PieceEntity editable(UUID id) {
        PieceEntity p = PieceEntity.findById(id);
        Level level = p == null ? Level.NONE : level(p);
        if (level == Level.NONE) throw new NotFoundException("Piece " + id + " not found");
        if (level == Level.VIEW) throw new ForbiddenException("This piece is shared with you to view only");
        return p;
    }

    /** The piece if it is the user's own: 403 when it is only shared with them */
    public PieceEntity owned(UUID id) {
        PieceEntity p = readable(id);
        if (!p.owner.equals(user.id())) {
            throw new ForbiddenException("Only the owner of the piece may do this");
        }
        return p;
    }

    private record Info(Level level, String ownerName, boolean shared, Boolean favourite, Instant lastPlayedAt) {
    }

    @SuppressWarnings("unchecked")
    private Map<UUID, Info> info(Collection<UUID> ids) {
        Map<UUID, Info> result = new HashMap<>();
        if (ids.isEmpty()) return result;
        List<Object[]> rows = em.createNativeQuery("select p.id, " + LEVEL + ", coalesce(u.name, p.owner), " + SHARED
                        + ", st.favourite, st.last_played_at from piece p"
                        + " left join app_user u on u.id = p.owner"
                        + " left join piece_user_state st on st.piece_id = p.id and st.user_id = :me"
                        + " where p.id in (:ids)")
                .setParameter("me", user.id()).setParameter("ids", ids).getResultList();
        for (Object[] r : rows) {
            result.put((UUID) r[0], new Info(Level.values()[((Number) r[1]).intValue()], (String) r[2],
                    Boolean.TRUE.equals(r[3]), (Boolean) r[4], instant(r[5])));
        }
        return result;
    }

    private static Instant instant(Object value) {
        return switch (value) {
            case null -> null;
            case Instant i -> i;
            case java.time.OffsetDateTime o -> o.toInstant();
            case java.sql.Timestamp t -> t.toInstant();
            default -> throw new IllegalStateException("Unexpected timestamp " + value.getClass());
        };
    }

    private static io.github.patrickpraher.notenbank.api.model.Access api(Level level) {
        return switch (level) {
            case OWNER -> io.github.patrickpraher.notenbank.api.model.Access.OWNER;
            case EDIT -> io.github.patrickpraher.notenbank.api.model.Access.EDIT;
            default -> io.github.patrickpraher.notenbank.api.model.Access.VIEW;
        };
    }

    /** Access, owner and the user's own favourite / last played on a piece the user can see */
    public Piece decorate(Piece p) {
        Info i = info(List.of(p.getId())).get(p.getId());
        if (i == null) return p;
        p.setAccess(api(i.level()));
        if (i.level() == Level.OWNER) {
            p.setShared(i.shared());
        } else {
            p.setOwnerName(i.ownerName());
            p.setFavourite(Boolean.TRUE.equals(i.favourite()));
            p.setLastPlayedAt(i.lastPlayedAt() == null ? null : i.lastPlayedAt().atOffset(ZoneOffset.UTC));
        }
        return p;
    }

    public List<PieceSummary> decorate(List<PieceSummary> list) {
        Map<UUID, Info> infos = info(list.stream().map(PieceSummary::getId).toList());
        for (PieceSummary s : list) {
            Info i = infos.get(s.getId());
            if (i == null) continue;
            s.setAccess(api(i.level()));
            if (i.level() == Level.OWNER) {
                s.setShared(i.shared());
            } else {
                s.setOwnerName(i.ownerName());
                s.setFavourite(Boolean.TRUE.equals(i.favourite()));
                s.setLastPlayedAt(i.lastPlayedAt() == null ? null : i.lastPlayedAt().atOffset(ZoneOffset.UTC));
            }
        }
        return list;
    }

    /** Favourite or play of a piece someone else shared: kept for this user only */
    public void saveState(UUID pieceId, Boolean favourite, Instant playedAt) {
        em.createNativeQuery("""
                        insert into piece_user_state (user_id, piece_id, favourite, last_played_at)
                        values (:me, :piece, coalesce(:fav, false), :played)
                        on conflict (user_id, piece_id) do update set
                          favourite = coalesce(:fav, piece_user_state.favourite),
                          last_played_at = coalesce(:played, piece_user_state.last_played_at)""")
                .setParameter("me", user.id()).setParameter("piece", pieceId)
                .setParameter("fav", favourite).setParameter("played", playedAt == null ? null : java.sql.Timestamp.from(playedAt))
                .executeUpdate();
    }

    // ---- setlists ------------------------------------------------------------------------

    public Level level(SetlistEntity s) {
        if (s.owner.equals(user.id())) return Level.OWNER;
        @SuppressWarnings("unchecked")
        List<String> permissions = em.createNativeQuery("select permission from share where setlist_id = :id and grantee = :me")
                .setParameter("id", s.id).setParameter("me", user.id()).getResultList();
        return permissions.contains("EDIT") ? Level.EDIT : permissions.isEmpty() ? Level.NONE : Level.VIEW;
    }

    public SetlistEntity readableSetlist(UUID id) {
        SetlistEntity s = SetlistEntity.findById(id);
        if (s == null || level(s) == Level.NONE) {
            throw new NotFoundException("Setlist " + id + " not found");
        }
        return s;
    }

    public SetlistEntity editableSetlist(UUID id) {
        SetlistEntity s = readableSetlist(id);
        if (level(s) == Level.VIEW) throw new ForbiddenException("This setlist is shared with you to view only");
        return s;
    }

    public SetlistEntity ownedSetlist(UUID id) {
        SetlistEntity s = readableSetlist(id);
        if (!s.owner.equals(user.id())) throw new ForbiddenException("Only the owner of the setlist may do this");
        return s;
    }

    /** Own setlists and those shared with the user */
    public List<SetlistEntity> setlists() {
        return SetlistEntity.list("owner = ?1 or id in (select s.setlistId from ShareEntity s where s.grantee = ?1)", user.id());
    }

    public io.github.patrickpraher.notenbank.api.model.Access api(SetlistEntity s) {
        return api(level(s));
    }

    /** Name of the setlist's owner when it is someone else's, else null */
    public String ownerName(SetlistEntity s) {
        if (s.owner.equals(user.id())) return null;
        return AppUserEntity.nameOf(s.owner);
    }

    public boolean shared(SetlistEntity s) {
        return s.owner.equals(user.id())
                && ((Number) em.createNativeQuery("select count(*) from share where setlist_id = :id")
                .setParameter("id", s.id).getSingleResult()).longValue() > 0;
    }

    public String me() {
        return user.id();
    }
}
