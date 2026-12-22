package io.github.patrickpraher.notenbank.web;

import io.github.patrickpraher.notenbank.api.model.PieceSummary;
import io.github.patrickpraher.notenbank.api.model.SplitPart;
import io.github.patrickpraher.notenbank.api.model.SplitRequest;
import io.github.patrickpraher.notenbank.domain.PieceEntity;
import io.github.patrickpraher.notenbank.domain.SheetFileEntity;
import io.github.patrickpraher.notenbank.service.PieceService;
import io.github.patrickpraher.notenbank.service.SplitService;
import io.github.patrickpraher.notenbank.service.ThumbnailService;
import io.github.patrickpraher.notenbank.storage.FileStore;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.NotFoundException;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.core.CacheControl;
import jakarta.ws.rs.core.EntityTag;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Request;
import jakarta.ws.rs.core.Response;
import org.jboss.resteasy.reactive.common.util.Encode;

import java.io.IOException;
import java.io.InputStream;
import java.util.List;
import java.util.UUID;

/**
 * Per-file operations ({@code downloadFile}, {@code getThumbnail}, {@code getSplitSuggestions},
 * {@code splitFile} in the contract). Files are
 * content-addressed and therefore immutable, so the SHA-256 is a strong ETag.
 */
@Path("/pieces/{pieceId}/files/{fileId}")
public class FilesResource {

    private static final CacheControl CACHE = cacheControl();

    private final PieceService pieces;
    private final FileStore store;
    private final ThumbnailService thumbnails;
    private final SplitService split;

    public FilesResource(PieceService pieces, FileStore store, ThumbnailService thumbnails, SplitService split) {
        this.pieces = pieces;
        this.store = store;
        this.thumbnails = thumbnails;
        this.split = split;
    }

    @GET
    public Response downloadFile(@PathParam("pieceId") UUID pieceId, @PathParam("fileId") UUID fileId,
                                 Request request) throws IOException {
        SheetFileEntity f = find(pieceId, fileId);
        return send(request, f.storageKey, f.sha256, f.mimeType,
                "inline; filename*=UTF-8''" + Encode.encodePath(f.filename));
    }

    @GET
    @Path("/thumbnail")
    public Response getThumbnail(@PathParam("pieceId") UUID pieceId, @PathParam("fileId") UUID fileId,
                                 Request request) throws IOException {
        SheetFileEntity f = find(pieceId, fileId);
        int page = f.isPdf() ? f.fromPage() : 1;
        String key = FileStore.thumbnailKey(f.sha256, page);
        if (!store.exists(key)) {
            if (page == 1) {
                throw new NotFoundException("No thumbnail for file " + fileId);
            }
            // split pieces start inside the document: render that page once and keep it
            try (InputStream pdf = store.open(FileStore.contentKey(f.sha256))) {
                store.put(key, thumbnails.pdfPage(pdf, page));
            }
        }
        return send(request, key, "thumb-" + f.sha256 + "-" + page, "image/png", null);
    }

    /** {@code getSplitSuggestions}: parts suggested by the PDF's bookmarks. */
    @GET
    @Path("/outline")
    @Produces(MediaType.APPLICATION_JSON)
    public List<SplitPart> getSplitSuggestions(@PathParam("pieceId") UUID pieceId, @PathParam("fileId") UUID fileId)
            throws IOException {
        return split.suggestions(pieceId, fileId);
    }

    /** {@code splitFile}: one new piece per part, referencing page ranges of the same file. */
    @POST
    @Path("/split")
    @Consumes(MediaType.APPLICATION_JSON)
    @Produces(MediaType.APPLICATION_JSON)
    public List<PieceSummary> splitFile(@PathParam("pieceId") UUID pieceId, @PathParam("fileId") UUID fileId,
                                        @Valid @NotNull SplitRequest request) {
        return split.split(pieceId, fileId, request);
    }

    private SheetFileEntity find(UUID pieceId, UUID fileId) {
        PieceEntity piece = pieces.get(pieceId);
        return piece.files.stream().filter(f -> f.id.equals(fileId)).findFirst()
                .orElseThrow(() -> new NotFoundException("File " + fileId + " not found"));
    }

    private Response send(Request request, String key, String etag, String mimeType, String disposition)
            throws IOException {
        EntityTag tag = new EntityTag(etag);
        Response.ResponseBuilder notModified = request.evaluatePreconditions(tag);
        if (notModified != null) {
            return notModified.cacheControl(CACHE).build();
        }
        Response.ResponseBuilder ok = Response.ok(store.open(key), mimeType)
                .tag(tag)
                .cacheControl(CACHE)
                .header(HttpHeaders.CONTENT_LENGTH, store.size(key));
        if (disposition != null) {
            ok.header("Content-Disposition", disposition);
        }
        return ok.build();
    }

    private static CacheControl cacheControl() {
        CacheControl cc = new CacheControl();
        cc.setPrivate(true);
        cc.setMaxAge(86400);
        return cc;
    }
}
