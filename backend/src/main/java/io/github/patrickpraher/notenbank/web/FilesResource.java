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
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.EntityTag;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Request;
import jakarta.ws.rs.core.Response;
import org.jboss.resteasy.reactive.common.util.Encode;

import java.io.IOException;
import java.io.InputStream;
import java.util.List;
import java.util.Optional;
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
                                 Request request, @Context HttpHeaders headers) throws IOException {
        SheetFileEntity f = find(pieceId, fileId);
        return send(request, headers, f.storageKey, f.sha256, f.mimeType,
                "inline; filename*=UTF-8''" + Encode.encodePath(f.filename));
    }

    @GET
    @Path("/thumbnail")
    public Response getThumbnail(@PathParam("pieceId") UUID pieceId, @PathParam("fileId") UUID fileId,
                                 Request request, @Context HttpHeaders headers) throws IOException {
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
        return send(request, headers, key, "thumb-" + f.sha256 + "-" + page, "image/png", null);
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

    private Response send(Request request, HttpHeaders headers, String key, String etag, String mimeType,
                          String disposition) throws IOException {
        EntityTag tag = new EntityTag(etag);
        Response.ResponseBuilder notModified = request.evaluatePreconditions(tag);
        if (notModified != null) {
            return notModified.cacheControl(CACHE).build();
        }
        long size = store.size(key);
        Optional<ByteRange> range;
        try {
            range = rangeFor(headers, tag, size);
        } catch (ByteRange.Unsatisfiable e) {
            return Response.status(Response.Status.REQUESTED_RANGE_NOT_SATISFIABLE)
                    .header("Content-Range", "bytes */" + size).header("Accept-Ranges", "bytes").build();
        }
        Response.ResponseBuilder ok;
        if (range.isPresent()) {
            ByteRange r = range.get();
            InputStream in = store.open(key);
            in.skipNBytes(r.first());
            ok = Response.status(Response.Status.PARTIAL_CONTENT).entity(new BoundedInputStream(in, r.length()))
                    .type(mimeType)
                    .header("Content-Range", r.contentRange(size))
                    .header(HttpHeaders.CONTENT_LENGTH, r.length());
        } else {
            ok = Response.ok(store.open(key), mimeType).header(HttpHeaders.CONTENT_LENGTH, size);
        }
        ok.tag(tag).cacheControl(CACHE).header("Accept-Ranges", "bytes");
        if (disposition != null) {
            ok.header("Content-Disposition", disposition);
        }
        return ok.build();
    }

    /** The requested range, unless an {@code If-Range} names another version of the file. */
    private static Optional<ByteRange> rangeFor(HttpHeaders headers, EntityTag tag, long size)
            throws ByteRange.Unsatisfiable {
        String ifRange = headers.getHeaderString("If-Range");
        if (ifRange != null && !ifRange.equals("\"" + tag.getValue() + "\"")) {
            return Optional.empty();
        }
        return ByteRange.parse(headers.getHeaderString("Range"), size);
    }

    /** Reads at most {@code remaining} bytes of the wrapped stream. */
    private static final class BoundedInputStream extends java.io.FilterInputStream {
        private long remaining;

        BoundedInputStream(InputStream in, long length) {
            super(in);
            this.remaining = length;
        }

        @Override
        public int read() throws IOException {
            if (remaining <= 0) {
                return -1;
            }
            int b = super.read();
            if (b >= 0) {
                remaining--;
            }
            return b;
        }

        @Override
        public int read(byte[] buf, int off, int len) throws IOException {
            if (remaining <= 0) {
                return -1;
            }
            int n = super.read(buf, off, (int) Math.min(len, remaining));
            if (n > 0) {
                remaining -= n;
            }
            return n;
        }
    }

    private static CacheControl cacheControl() {
        CacheControl cc = new CacheControl();
        cc.setPrivate(true);
        cc.setMaxAge(86400);
        return cc;
    }
}
