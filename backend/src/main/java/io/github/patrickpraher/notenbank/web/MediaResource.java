package io.github.patrickpraher.notenbank.web;

import io.github.patrickpraher.notenbank.api.model.PieceMedia;
import io.github.patrickpraher.notenbank.api.model.VideoLinkInput;
import io.github.patrickpraher.notenbank.domain.PieceMediaEntity;
import io.github.patrickpraher.notenbank.service.MediaService;
import io.github.patrickpraher.notenbank.storage.FileStore;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.ws.rs.BadRequestException;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.NotFoundException;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Request;
import jakarta.ws.rs.core.Response;
import org.jboss.resteasy.reactive.RestForm;
import org.jboss.resteasy.reactive.multipart.FileUpload;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

/**
 * Play-along media (#31) – hand-written for the multipart upload and the ranged audio stream.
 * Contract: {@code api/openapi.yaml}, tag Media.
 */
@Path("/pieces/{pieceId}/media")
public class MediaResource {

    private final MediaService media;
    private final FileStore store;

    public MediaResource(MediaService media, FileStore store) {
        this.media = media;
        this.store = store;
    }

    @GET
    @Produces(MediaType.APPLICATION_JSON)
    public List<PieceMedia> listMedia(@PathParam("pieceId") UUID pieceId) {
        return media.list(pieceId);
    }

    @POST
    @Consumes(MediaType.MULTIPART_FORM_DATA)
    @Produces(MediaType.APPLICATION_JSON)
    public Response uploadAudio(@PathParam("pieceId") UUID pieceId, @RestForm("file") FileUpload file,
                                @RestForm("title") String title) throws IOException {
        if (file == null) throw new BadRequestException("No file uploaded (form field 'file')");
        if (title != null && title.length() > 200) throw new BadRequestException("title: at most 200 characters");
        PieceMedia m = media.upload(pieceId, file.uploadedFile(), file.fileName(), title);
        return Response.status(Response.Status.CREATED).entity(m).build();
    }

    @POST
    @Path("/links")
    @Consumes(MediaType.APPLICATION_JSON)
    @Produces(MediaType.APPLICATION_JSON)
    public Response addVideoLink(@PathParam("pieceId") UUID pieceId, @Valid @NotNull VideoLinkInput input) {
        return Response.status(Response.Status.CREATED).entity(media.addLink(pieceId, input)).build();
    }

    @DELETE
    @Path("/{mediaId}")
    public void deleteMedia(@PathParam("pieceId") UUID pieceId, @PathParam("mediaId") UUID mediaId) {
        media.delete(pieceId, mediaId);
    }

    @GET
    @Path("/{mediaId}/content")
    public Response streamAudio(@PathParam("pieceId") UUID pieceId, @PathParam("mediaId") UUID mediaId,
                                Request request, @Context HttpHeaders headers) throws IOException {
        PieceMediaEntity m = media.find(pieceId, mediaId);
        if (m.kind != PieceMediaEntity.Kind.AUDIO) throw new NotFoundException("Media " + mediaId + " is not a recording");
        return StoredFiles.send(store, request, headers, m.storageKey, "media-" + m.sha256, m.mimeType, null);
    }
}
