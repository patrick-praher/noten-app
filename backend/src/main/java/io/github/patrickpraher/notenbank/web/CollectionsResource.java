package io.github.patrickpraher.notenbank.web;

import io.github.patrickpraher.notenbank.api.CollectionsApi;
import io.github.patrickpraher.notenbank.api.model.Collection;
import io.github.patrickpraher.notenbank.api.model.CollectionInput;
import io.github.patrickpraher.notenbank.service.CollectionService;

import java.util.List;
import java.util.UUID;

public class CollectionsResource implements CollectionsApi {

    private final CollectionService collections;

    public CollectionsResource(CollectionService collections) {
        this.collections = collections;
    }

    @Override
    public List<Collection> listCollections() {
        return collections.list();
    }

    @Override
    public Collection createCollection(CollectionInput collectionInput) {
        return collections.create(collectionInput);
    }

    @Override
    public Collection updateCollection(UUID collectionId, CollectionInput collectionInput) {
        return collections.update(collectionId, collectionInput);
    }

    @Override
    public void deleteCollection(UUID collectionId) {
        collections.delete(collectionId);
    }
}
