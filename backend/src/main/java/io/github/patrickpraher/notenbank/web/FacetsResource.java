package io.github.patrickpraher.notenbank.web;

import io.github.patrickpraher.notenbank.api.FacetsApi;
import io.github.patrickpraher.notenbank.api.model.Facets;
import io.github.patrickpraher.notenbank.service.PieceSearch;

public class FacetsResource implements FacetsApi {

    private final PieceSearch search;

    public FacetsResource(PieceSearch search) {
        this.search = search;
    }

    @Override
    public Facets getFacets() {
        return search.facets();
    }
}
