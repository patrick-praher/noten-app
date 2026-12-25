package io.github.patrickpraher.notenbank.web;

import io.github.patrickpraher.notenbank.api.model.Collection;
import io.github.patrickpraher.notenbank.api.model.Piece;
import io.github.patrickpraher.notenbank.api.model.Setlist;
import jakarta.ws.rs.container.ContainerResponseContext;
import jakarta.ws.rs.container.ResourceInfo;
import jakarta.ws.rs.core.UriInfo;
import org.jboss.resteasy.reactive.server.ServerResponseFilter;

import java.util.Set;

/**
 * Generated interfaces cannot carry a status code, so create operations of the contract
 * are answered with 201 Created and a Location header here, and queued work with 202 Accepted.
 */
public class CreatedStatusFilter {

    private static final Set<String> CREATE_OPERATIONS = Set.of("createPiece", "createSetlist", "createCollection", "createBandSession");
    private static final Set<String> ACCEPTED_OPERATIONS = Set.of("extractMetadata");

    @ServerResponseFilter
    public void created(ContainerResponseContext response, ResourceInfo resource, UriInfo uri) {
        if (response.getStatus() == 200 && resource.getResourceMethod() != null
                && CREATE_OPERATIONS.contains(resource.getResourceMethod().getName())) {
            response.setStatus(201);
            if (response.getEntity() instanceof Piece p) {
                response.getHeaders().putSingle("Location", uri.getAbsolutePathBuilder().path(p.getId().toString()).build());
            } else if (response.getEntity() instanceof Setlist s) {
                response.getHeaders().putSingle("Location", uri.getAbsolutePathBuilder().path(s.getId().toString()).build());
            } else if (response.getEntity() instanceof Collection c) {
                response.getHeaders().putSingle("Location", uri.getAbsolutePathBuilder().path(c.getId().toString()).build());
            }
        } else if (response.getStatus() == 200 && resource.getResourceMethod() != null
                && ACCEPTED_OPERATIONS.contains(resource.getResourceMethod().getName())) {
            response.setStatus(202);
        }
    }
}
