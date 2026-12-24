package io.github.patrickpraher.notenbank.service;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.Optional;
import java.util.zip.ZipException;
import java.util.zip.ZipFile;

/** Supported upload types, detected from the file content (magic bytes), never from the name. */
public enum FileType {
    PDF("application/pdf", new byte[]{'%', 'P', 'D', 'F', '-'}),
    PNG("image/png", new byte[]{(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n'}),
    JPEG("image/jpeg", new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF}),
    /** MusicXML as text (#33) */
    MUSICXML("application/vnd.recordare.musicxml+xml", null),
    /** compressed MusicXML: a ZIP with META-INF/container.xml (#33) */
    MXL("application/vnd.recordare.musicxml", new byte[]{'P', 'K', 3, 4});

    /** MusicXML's root element comes after the XML declaration, the DOCTYPE and maybe comments */
    private static final int XML_HEAD = 16 * 1024;

    public final String mimeType;
    private final byte[] magic;

    FileType(String mimeType, byte[] magic) {
        this.mimeType = mimeType;
        this.magic = magic;
    }

    public boolean isImage() {
        return this == PNG || this == JPEG;
    }

    public boolean isMusicXml() {
        return this == MUSICXML || this == MXL;
    }

    public static boolean isImage(String mimeType) {
        return PNG.mimeType.equals(mimeType) || JPEG.mimeType.equals(mimeType);
    }

    public static boolean isMusicXml(String mimeType) {
        return MUSICXML.mimeType.equals(mimeType) || MXL.mimeType.equals(mimeType);
    }

    public static Optional<FileType> detect(Path file) throws IOException {
        byte[] head;
        try (InputStream in = Files.newInputStream(file)) {
            head = in.readNBytes(XML_HEAD);
        }
        for (FileType t : values()) {
            if (t.magic != null && head.length >= t.magic.length && Arrays.equals(head, 0, t.magic.length, t.magic, 0, t.magic.length)) {
                if (t == MXL && !isMxl(file)) {
                    return Optional.empty(); // some other ZIP
                }
                return Optional.of(t);
            }
        }
        return isMusicXmlText(head) ? Optional.of(MUSICXML) : Optional.empty();
    }

    /** An XML document whose root is score-partwise or score-timewise (UTF-8, or UTF-16 with BOM). */
    static boolean isMusicXmlText(byte[] head) {
        String text;
        if (head.length >= 2 && (head[0] == (byte) 0xFE && head[1] == (byte) 0xFF || head[0] == (byte) 0xFF && head[1] == (byte) 0xFE)) {
            text = new String(head, StandardCharsets.UTF_16);
        } else {
            text = new String(head, StandardCharsets.UTF_8);
        }
        text = text.replace("\uFEFF", "").stripLeading();
        if (!text.startsWith("<")) {
            return false;
        }
        // the first element that is no declaration, DOCTYPE, comment or processing instruction
        int i = 0;
        while (i < text.length()) {
            int open = text.indexOf('<', i);
            if (open < 0 || open + 1 >= text.length()) return false;
            char c = text.charAt(open + 1);
            if (c == '?' || c == '!') {
                int close = text.startsWith("<!--", open) ? text.indexOf("-->", open) : text.indexOf('>', open);
                if (close < 0) return false;
                i = close + 1;
                continue;
            }
            return text.startsWith("<score-partwise", open) || text.startsWith("<score-timewise", open);
        }
        return false;
    }

    private static boolean isMxl(Path file) {
        try (ZipFile zip = new ZipFile(file.toFile())) {
            return zip.getEntry("META-INF/container.xml") != null;
        } catch (ZipException e) {
            return false;
        } catch (IOException e) {
            return false;
        }
    }
}
