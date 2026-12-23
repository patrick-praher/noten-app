package io.github.patrickpraher.notenbank.service;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.ObjectMapper;
import io.github.patrickpraher.notenbank.api.model.Collection;
import io.github.patrickpraher.notenbank.api.model.CollectionFilter;
import io.github.patrickpraher.notenbank.api.model.CollectionInput;
import io.github.patrickpraher.notenbank.domain.CollectionEntity;
import io.github.patrickpraher.notenbank.security.CurrentUser;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.transaction.Transactional;
import jakarta.ws.rs.NotFoundException;

import java.util.Comparator;
import java.util.List;
import java.util.UUID;

/** Saved library searches of the current user. */
@ApplicationScoped
public class CollectionService {

    private final CurrentUser user;
    private final ObjectMapper json;

    public CollectionService(CurrentUser user, ObjectMapper json) {
        this.user = user;
        // a filter saved by a newer version may know more fields
        this.json = json.rebuild().disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES).build();
    }

    @Transactional
    public List<Collection> list() {
        return CollectionEntity.<CollectionEntity>list("owner", user.id()).stream()
                .sorted(Comparator.comparing((CollectionEntity c) -> c.name.toLowerCase()).thenComparing(c -> c.createdAt))
                .map(this::toApi)
                .toList();
    }

    @Transactional
    public Collection create(CollectionInput in) {
        CollectionEntity e = new CollectionEntity();
        e.owner = user.id();
        apply(in, e);
        e.persist();
        return toApi(e);
    }

    @Transactional
    public Collection update(UUID id, CollectionInput in) {
        CollectionEntity e = get(id);
        apply(in, e);
        return toApi(e);
    }

    @Transactional
    public void delete(UUID id) {
        get(id).delete();
    }

    private CollectionEntity get(UUID id) {
        return CollectionEntity.findByIdAndOwner(id, user.id())
                .orElseThrow(() -> new NotFoundException("Collection " + id + " not found"));
    }

    private void apply(CollectionInput in, CollectionEntity e) {
        e.name = in.getName().strip();
        e.filter = json.writeValueAsString(in.getFilter());
    }

    private Collection toApi(CollectionEntity e) {
        CollectionFilter filter;
        try {
            filter = json.readValue(e.filter, CollectionFilter.class);
        } catch (JacksonException ex) {
            filter = new CollectionFilter(); // unreadable: an empty search rather than a broken library
        }
        return new Collection().id(e.id).name(e.name).filter(filter);
    }
}
