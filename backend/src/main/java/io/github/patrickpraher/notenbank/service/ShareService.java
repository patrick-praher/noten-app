package io.github.patrickpraher.notenbank.service;

import io.github.patrickpraher.notenbank.api.model.ShareGrant;
import io.github.patrickpraher.notenbank.api.model.SharePermission;
import io.github.patrickpraher.notenbank.api.model.UserRef;
import io.github.patrickpraher.notenbank.domain.AppUserEntity;
import io.github.patrickpraher.notenbank.domain.ShareEntity;
import io.github.patrickpraher.notenbank.security.CurrentUser;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.transaction.Transactional;
import jakarta.ws.rs.BadRequestException;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Who a piece, a setlist or the whole library is shared with (#34); only the owner sees and changes it. */
@ApplicationScoped
public class ShareService {

    private final CurrentUser user;
    private final Access access;

    public ShareService(CurrentUser user, Access access) {
        this.user = user;
        this.access = access;
    }

    /** Remembers the user, so others can share with them; called with every {@code GET /me} */
    @Transactional
    public void seen(String name) {
        AppUserEntity u = AppUserEntity.findById(user.id());
        if (u == null) {
            u = new AppUserEntity();
            u.id = user.id();
            u.name = name;
            u.seenAt = Instant.now();
            u.persist();
        } else {
            u.name = name;
            u.seenAt = Instant.now();
        }
    }

    @Transactional
    public List<UserRef> users() {
        return AppUserEntity.<AppUserEntity>list("id <> ?1 order by lower(name)", user.id()).stream()
                .map(u -> new UserRef().id(u.id).name(u.name)).toList();
    }

    @Transactional
    public List<ShareGrant> library() {
        return toApi(ShareEntity.list("owner = ?1 and pieceId is null and setlistId is null", user.id()));
    }

    @Transactional
    public List<ShareGrant> saveLibrary(List<ShareGrant> grants) {
        ShareEntity.delete("owner = ?1 and pieceId is null and setlistId is null", user.id());
        save(grants, null, null);
        return library();
    }

    @Transactional
    public List<ShareGrant> piece(UUID pieceId) {
        access.owned(pieceId);
        return toApi(ShareEntity.list("pieceId", pieceId));
    }

    @Transactional
    public List<ShareGrant> savePiece(UUID pieceId, List<ShareGrant> grants) {
        access.owned(pieceId);
        ShareEntity.delete("pieceId", pieceId);
        save(grants, pieceId, null);
        return piece(pieceId);
    }

    @Transactional
    public List<ShareGrant> setlist(UUID setlistId) {
        access.ownedSetlist(setlistId);
        return toApi(ShareEntity.list("setlistId", setlistId));
    }

    @Transactional
    public List<ShareGrant> saveSetlist(UUID setlistId, List<ShareGrant> grants) {
        access.ownedSetlist(setlistId);
        ShareEntity.delete("setlistId", setlistId);
        save(grants, null, setlistId);
        return setlist(setlistId);
    }

    /** One grant per user (the last wins); only users who have logged in, never oneself */
    private void save(List<ShareGrant> grants, UUID pieceId, UUID setlistId) {
        ShareEntity.getEntityManager().flush(); // the deletes first, for the unique indexes
        Map<String, SharePermission> byUser = new LinkedHashMap<>();
        for (ShareGrant g : grants) {
            if (g.getUserId().equals(user.id())) {
                throw new BadRequestException("You cannot share with yourself");
            }
            if (AppUserEntity.findById(g.getUserId()) == null) {
                throw new BadRequestException("Unknown user " + g.getUserId());
            }
            byUser.put(g.getUserId(), g.getPermission());
        }
        byUser.forEach((grantee, permission) -> {
            ShareEntity s = new ShareEntity();
            s.id = UUID.randomUUID();
            s.owner = user.id();
            s.grantee = grantee;
            s.pieceId = pieceId;
            s.setlistId = setlistId;
            s.permission = permission.toString();
            s.createdAt = Instant.now();
            s.persist();
        });
    }

    private static List<ShareGrant> toApi(List<ShareEntity> shares) {
        return shares.stream()
                .map(s -> new ShareGrant().userId(s.grantee).name(AppUserEntity.nameOf(s.grantee))
                        .permission(SharePermission.fromValue(s.permission)))
                .sorted(java.util.Comparator.comparing(g -> g.getName().toLowerCase(java.util.Locale.ROOT)))
                .toList();
    }
}
