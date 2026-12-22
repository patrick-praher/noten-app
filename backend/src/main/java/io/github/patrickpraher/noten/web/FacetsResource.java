package io.github.patrickpraher.noten.web;

import io.github.patrickpraher.noten.api.FacetsApi;
import io.github.patrickpraher.noten.api.model.Facets;
import io.github.patrickpraher.noten.service.PieceSearch;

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
