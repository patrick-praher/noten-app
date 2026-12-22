package io.github.patrickpraher.notenbank.service;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.Optional;

/** Supported upload types, detected from the file content (magic bytes), never from the name. */
public enum FileType {
    PDF("application/pdf", new byte[]{'%', 'P', 'D', 'F', '-'}),
    PNG("image/png", new byte[]{(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n'}),
    JPEG("image/jpeg", new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF});

    public final String mimeType;
    private final byte[] magic;

    FileType(String mimeType, byte[] magic) {
        this.mimeType = mimeType;
        this.magic = magic;
    }

    public boolean isImage() {
        return this != PDF;
    }

    public static Optional<FileType> detect(Path file) throws IOException {
        byte[] head;
        try (InputStream in = Files.newInputStream(file)) {
            head = in.readNBytes(8);
        }
        for (FileType t : values()) {
            if (head.length >= t.magic.length && Arrays.equals(head, 0, t.magic.length, t.magic, 0, t.magic.length)) {
                return Optional.of(t);
            }
        }
        return Optional.empty();
    }
}
