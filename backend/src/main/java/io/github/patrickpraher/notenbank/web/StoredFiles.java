package io.github.patrickpraher.notenbank.web;

import io.github.patrickpraher.notenbank.storage.FileStore;
import jakarta.ws.rs.core.CacheControl;
import jakarta.ws.rs.core.EntityTag;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.Request;
import jakarta.ws.rs.core.Response;

import java.io.IOException;
import java.io.InputStream;
import java.util.Optional;

/**
 * Sends a stored, content-addressed (so immutable) file: strong ETag, conditional requests,
 * single byte ranges for PDF.js and audio seeking.
 */
final class StoredFiles {

    private static final CacheControl CACHE = cacheControl();

    private StoredFiles() {
    }

    static Response send(FileStore store, Request request, HttpHeaders headers, String key, String etag, String mimeType,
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
