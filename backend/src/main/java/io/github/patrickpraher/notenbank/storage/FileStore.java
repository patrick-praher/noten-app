package io.github.patrickpraher.notenbank.storage;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Path;

/**
 * Stores binary content (PDFs, images, thumbnails) under string keys.
 * Implementations: local filesystem (default); S3 will follow.
 */
public interface FileStore {

    /** Stores the content of {@code source} under {@code key}, replacing existing content. */
    void put(String key, Path source) throws IOException;

    void put(String key, byte[] content) throws IOException;

    boolean exists(String key);

    InputStream open(String key) throws IOException;

    long size(String key) throws IOException;

    void delete(String key) throws IOException;

    /** Content-addressed key for a file with the given SHA-256 hex hash. */
    static String contentKey(String sha256) {
        return "files/" + sha256.substring(0, 2) + "/" + sha256;
    }

    /** Recordings (#31) are kept apart from sheets so each side cleans up only its own content. */
    static String mediaKey(String sha256) {
        return "media/" + sha256.substring(0, 2) + "/" + sha256;
    }

    static String thumbnailKey(String sha256) {
        return "thumbnails/" + sha256.substring(0, 2) + "/" + sha256 + ".png";
    }

    /** Thumbnail of a page other than the first (1-based), rendered on demand for split pieces. */
    static String thumbnailKey(String sha256, int page) {
        return page <= 1 ? thumbnailKey(sha256)
                : "thumbnails/" + sha256.substring(0, 2) + "/" + sha256 + "-p" + page + ".png";
    }
}
