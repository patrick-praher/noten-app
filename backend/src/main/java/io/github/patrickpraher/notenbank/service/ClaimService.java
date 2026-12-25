package io.github.patrickpraher.notenbank.service;

import io.github.patrickpraher.notenbank.domain.PieceEntity;
import io.github.patrickpraher.notenbank.security.CurrentUser;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.persistence.EntityManager;
import jakarta.transaction.Transactional;
import org.jboss.logging.Logger;

/**
 * Moves data created before login was enabled (owner {@link CurrentUser#LOCAL_USER}) to a real user.
 * People with the same name are merged, so the target user's facets stay unique.
 */
@ApplicationScoped
public class ClaimService {

    private static final Logger LOG = Logger.getLogger(ClaimService.class);

    private final EntityManager em;

    public ClaimService(EntityManager em) {
        this.em = em;
    }

    public long unclaimed() {
        return PieceEntity.count("owner", CurrentUser.LOCAL_USER);
    }

    @Transactional
    public long claim(String newOwner) {
        String from = CurrentUser.LOCAL_USER;
        if (from.equals(newOwner)) {
            return 0;
        }
        // persons that already exist for the new owner: re-point credits, then drop the duplicates
        em.createNativeQuery("""
                update piece_credit c set person_id = t.id
                from person l join person t on t.owner = :to and lower(t.name) = lower(l.name)
                where l.owner = :from and c.person_id = l.id""")
                .setParameter("from", from).setParameter("to", newOwner).executeUpdate();
        em.createNativeQuery("""
                delete from person l where l.owner = :from
                and exists (select 1 from person t where t.owner = :to and lower(t.name) = lower(l.name))""")
                .setParameter("from", from).setParameter("to", newOwner).executeUpdate();
        em.createNativeQuery("update person set owner = :to where owner = :from")
                .setParameter("from", from).setParameter("to", newOwner).executeUpdate();
        int pieces = em.createNativeQuery("update piece set owner = :to where owner = :from")
                .setParameter("from", from).setParameter("to", newOwner).executeUpdate();
        // view settings come along unless the user already has their own
        em.createNativeQuery("""
                update piece_settings l set owner = :to where l.owner = :from
                and not exists (select 1 from piece_settings t where t.owner = :to and t.piece_id = l.piece_id)""")
                .setParameter("from", from).setParameter("to", newOwner).executeUpdate();
        em.createNativeQuery("delete from piece_settings where owner = :from").setParameter("from", from).executeUpdate();
        em.createNativeQuery("""
                update user_preferences set owner = :to where owner = :from
                and not exists (select 1 from user_preferences t where t.owner = :to)""")
                .setParameter("from", from).setParameter("to", newOwner).executeUpdate();
        em.createNativeQuery("update setlist set owner = :to where owner = :from")
                .setParameter("from", from).setParameter("to", newOwner).executeUpdate();
        em.clear();
        LOG.infof("User %s took over %d pieces created before login was enabled", newOwner, pieces);
        return pieces;
    }
}
