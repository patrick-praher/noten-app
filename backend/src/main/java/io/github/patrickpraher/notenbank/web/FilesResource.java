package io.github.patrickpraher.notenbank.web;

import io.github.patrickpraher.notenbank.domain.PieceEntity;
import io.github.patrickpraher.notenbank.domain.SheetFileEntity;
import io.github.patrickpraher.notenbank.service.PieceService;
import io.github.patrickpraher.notenbank.storage.FileStore;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.NotFoundException;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.core.CacheControl;
import jakarta.ws.rs.core.EntityTag;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.Request;
import jakarta.ws.rs.core.Response;
import org.jboss.resteasy.reactive.common.util.Encode;

import java.io.IOException;
import java.util.UUID;

/**
 * Binary downloads ({@code downloadFile}, {@code getThumbnail} in the contract). Files are
 * content-addressed and therefore immutable, so the SHA-256 is a strong ETag.
 */
@Path("/pieces/{pieceId}/files/{fileId}")
public class FilesResource {

    private static final CacheControl CACHE = cacheControl();

    private final PieceService pieces;
    private final FileStore store;

    public FilesResource(PieceService pieces, FileStore store) {
        this.pieces = pieces;
        this.store = store;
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
        String key = FileStore.thumbnailKey(f.sha256);
        if (!store.exists(key)) {
            throw new NotFoundException("No thumbnail for file " + fileId);
        }
        return send(request, key, "thumb-" + f.sha256, "image/png", null);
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
