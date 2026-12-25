package io.github.patrickpraher.notenbank.service;

import io.github.patrickpraher.notenbank.api.model.ImportItem;
import io.github.patrickpraher.notenbank.api.model.PieceType;
import io.github.patrickpraher.notenbank.domain.PieceEntity;
import io.github.patrickpraher.notenbank.domain.SheetFileEntity;
import io.github.patrickpraher.notenbank.security.CurrentUser;
import io.github.patrickpraher.notenbank.metadata.MusicXml;
import io.github.patrickpraher.notenbank.storage.FileStore;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.transaction.Transactional;
import org.jboss.logging.Logger;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Optional;

/**
 * Turns uploaded files into pieces: detects the type, de-duplicates by SHA-256, stores the
 * content, reads the page count and renders a thumbnail.
 * Metadata extraction beyond the file name follows in issue #7.
 */
@ApplicationScoped
public class ImportService {

    private static final Logger LOG = Logger.getLogger(ImportService.class);

    private final FileStore store;
    private final ThumbnailService thumbnails;
    private final CurrentUser user;
    private final JobService jobs;

    public ImportService(FileStore store, ThumbnailService thumbnails, CurrentUser user, JobService jobs) {
        this.store = store;
        this.thumbnails = thumbnails;
        this.user = user;
        this.jobs = jobs;
    }

    @Transactional
    public ImportItem importFile(Path upload, String originalName) throws IOException {
        String filename = safeName(originalName);
        ImportItem item = new ImportItem();
        item.setFilename(filename);

        Optional<FileType> type = FileType.detect(upload);
        if (type.isEmpty()) {
            item.setStatus(ImportItem.StatusEnum.REJECTED);
            item.setMessage("Unsupported file type – only PDF, PNG, JPEG and MusicXML are accepted");
            return item;
        }

        String sha = sha256(upload);
        Optional<SheetFileEntity> duplicate = SheetFileEntity
                .<SheetFileEntity>find("sha256 = ?1 and piece.owner = ?2", sha, user.id()).firstResultOptional();
        if (duplicate.isPresent()) {
            item.setStatus(ImportItem.StatusEnum.DUPLICATE);
            item.setPieceId(duplicate.get().piece.id);
            item.setMessage("Same file already in library: " + duplicate.get().piece.title);
            return item;
        }

        Integer pageCount = null;
        byte[] thumb = null;
        try {
            if (type.get() == FileType.PDF) {
                ThumbnailService.PdfInfo info = thumbnails.pdf(upload);
                pageCount = info.pageCount();
                thumb = info.thumbnail();
            } else if (type.get().isMusicXml()) {
                // checked here, so a broken score is rejected instead of failing in the viewer
                MusicXml score = MusicXml.read(upload);
                pageCount = 1;
                thumb = thumbnails.score(score.title());
            } else {
                pageCount = 1;
                thumb = thumbnails.image(upload);
            }
        } catch (IOException | RuntimeException e) {
            item.setStatus(ImportItem.StatusEnum.REJECTED);
            item.setMessage("File could not be read: " + e.getMessage());
            return item;
        }

        String key = FileStore.contentKey(sha);
        if (!store.exists(key)) {
            store.put(key, upload);
        }
        if (thumb != null) {
            store.put(FileStore.thumbnailKey(sha), thumb);
        }

        PieceEntity piece = new PieceEntity();
        piece.owner = user.id();
        piece.type = PieceType.SHEET;
        piece.title = titleFromFilename(filename);

        SheetFileEntity f = new SheetFileEntity();
        f.piece = piece;
        f.position = 0;
        f.storageKey = key;
        f.sha256 = sha;
        f.filename = filename;
        f.mimeType = type.get().mimeType;
        f.size = Files.size(upload);
        f.pageCount = pageCount;
        f.createdAt = Instant.now();
        piece.files.add(f);
        piece.persist();

        LOG.infof("Imported %s as piece %s", filename, piece.id);
        item.setStatus(ImportItem.StatusEnum.CREATED);
        item.setPieceId(piece.id);
        item.setJobId(jobs.extractMetadataNow(piece).id); // suggestions, sure values filled in
        jobs.recognizeText(piece); // text of all pages for the search, OCR for scans
        return item;
    }

    static String sha256(Path file) throws IOException {
        try (InputStream in = new DigestInputStream(Files.newInputStream(file), MessageDigest.getInstance("SHA-256"))) {
            in.transferTo(java.io.OutputStream.nullOutputStream());
            return HexFormat.of().formatHex(((DigestInputStream) in).getMessageDigest().digest());
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    static String safeName(String name) {
        if (name == null || name.isBlank()) {
            return "upload";
        }
        String base = name.replace('\\', '/');
        base = base.substring(base.lastIndexOf('/') + 1).strip();
        return base.length() > 500 ? base.substring(0, 500) : base;
    }

    /** Minimal title: file name without extension, underscores as spaces. */
    static String titleFromFilename(String filename) {
        String t = filename.replaceFirst("\\.[A-Za-z0-9]{1,5}$", "").replace('_', ' ').strip();
        t = t.replaceAll("\\s+", " ");
        if (t.isEmpty()) t = "Untitled";
        return t.length() > 300 ? t.substring(0, 300) : t;
    }
}
