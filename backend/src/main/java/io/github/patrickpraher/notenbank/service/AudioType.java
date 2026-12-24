package io.github.patrickpraher.notenbank.service;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Optional;

/** Audio formats a browser plays, detected from the content (#31). */
public enum AudioType {
    MP3("audio/mpeg"),
    MP4("audio/mp4"),
    OGG("audio/ogg"),
    WAV("audio/wav");

    public final String mimeType;

    AudioType(String mimeType) {
        this.mimeType = mimeType;
    }

    public static Optional<AudioType> detect(Path file) throws IOException {
        byte[] h;
        try (InputStream in = Files.newInputStream(file)) {
            h = in.readNBytes(12);
        }
        return detect(h);
    }

    static Optional<AudioType> detect(byte[] h) {
        if (h.length < 4) return Optional.empty();
        String head = new String(h, 0, Math.min(h.length, 12), StandardCharsets.ISO_8859_1);
        if (head.startsWith("ID3")) return Optional.of(MP3);
        // MPEG audio frame: 11 sync bits, layer bits not 00 (00 would be AAC in ADTS)
        if ((h[0] & 0xFF) == 0xFF && (h[1] & 0xE0) == 0xE0 && ((h[1] >> 1) & 0x3) != 0) return Optional.of(MP3);
        if (head.startsWith("OggS")) return Optional.of(OGG);
        if (h.length >= 12 && head.startsWith("RIFF") && head.startsWith("WAVE", 8)) return Optional.of(WAV);
        if (h.length >= 8 && head.startsWith("ftyp", 4)) return Optional.of(MP4);
        return Optional.empty();
    }
}
