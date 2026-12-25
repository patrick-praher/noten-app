package io.github.patrickpraher.notenbank.service;

import io.github.patrickpraher.notenbank.api.model.ExtractRequest;
import io.github.patrickpraher.notenbank.api.model.PieceSummary;
import io.github.patrickpraher.notenbank.domain.CreditRole;
import io.github.patrickpraher.notenbank.domain.PieceEntity;
import io.github.patrickpraher.notenbank.domain.SheetFileEntity;
import io.github.patrickpraher.notenbank.security.CurrentUser;
import io.github.patrickpraher.notenbank.storage.FileStore;
import io.quarkus.narayana.jta.QuarkusTransaction;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.ws.rs.BadRequestException;
import jakarta.ws.rs.NotFoundException;
import jakarta.ws.rs.NotSupportedException;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.io.RandomAccessReadBuffer;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.jboss.logging.Logger;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Makes a new piece from selected pages of a PDF: the pages are copied into a new PDF, the
 * source piece stays as it is.
 */
@ApplicationScoped
public class ExtractService {

    private static final Logger LOG = Logger.getLogger(ExtractService.class);

    private final JobService jobs;
    private final PieceService pieces;
    private final FileStore store;
    private final ThumbnailService thumbnails;
    private final CurrentUser user;

    public ExtractService(PieceService pieces, FileStore store, ThumbnailService thumbnails, CurrentUser user,
                          JobService jobs) {
        this.jobs = jobs;
        this.pieces = pieces;
        this.store = store;
        this.thumbnails = thumbnails;
        this.user = user;
    }

    private record Source(String key, String filename, int from, int to) {
    }

    public PieceSummary extract(UUID pieceId, UUID fileId, ExtractRequest request) throws IOException {
        String title = request.getTitle() == null ? "" : request.getTitle().strip();
        if (title.isEmpty()) {
            throw new BadRequestException("The new piece needs a title");
        }
        // short transaction for the database part; the PDF is written outside of it
        Source source = QuarkusTransaction.requiringNew().call(() -> {
            SheetFileEntity f = file(pieces.get(pieceId), fileId); // reading is enough: the source stays
            return new Source(f.storageKey, f.filename, f.fromPage(), f.toPage());
        });
        List<Integer> pages = request.getPages().stream().distinct().sorted().toList();
        if (pages.isEmpty()) {
            throw new BadRequestException("Select at least one page");
        }
        for (int page : pages) {
            if (page < source.from() || page > source.to()) {
                throw new BadRequestException("Page " + page + " is outside pages " + source.from() + "–" + source.to());
            }
        }

        Path tmp = Files.createTempFile("notenbank-extract-", ".pdf");
        try {
            write(source.key(), pages, tmp);
            ThumbnailService.PdfInfo info = thumbnails.pdf(tmp);
            String sha = ImportService.sha256(tmp);
            String key = FileStore.contentKey(sha);
            if (!store.exists(key)) {
                store.put(key, tmp);
            }
            if (info.thumbnail() != null) {
                store.put(FileStore.thumbnailKey(sha), info.thumbnail());
            }
            long size = Files.size(tmp);
            return QuarkusTransaction.requiringNew().call(() -> create(pieceId, title, sha, key, size, info.pageCount()));
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    private void write(String key, List<Integer> pages, Path target) throws IOException {
        try (InputStream in = store.open(key);
             PDDocument src = Loader.loadPDF(new RandomAccessReadBuffer(in));
             PDDocument out = new PDDocument()) {
            out.getDocument().setVersion(src.getVersion());
            for (int number : pages) {
                PDPage page = src.getPage(number - 1);
                // inherited from the page tree in the source: set them on the page itself
                page.setMediaBox(page.getMediaBox());
                page.setCropBox(page.getCropBox());
                page.setRotation(page.getRotation());
                page.setResources(page.getResources());
                out.importPage(page);
            }
            out.setAllSecurityToBeRemoved(true);
            out.save(target.toFile());
        }
    }

    private PieceSummary create(UUID sourceId, String title, String sha, String key, long size, int pageCount) {
        PieceEntity source = pieces.get(sourceId);
        PieceEntity piece = new PieceEntity();
        piece.owner = user.id();
        piece.type = source.type;
        piece.title = title.length() > 300 ? title.substring(0, 300) : title;
        piece.setNames(CreditRole.ARTIST, source.names(CreditRole.ARTIST));
        piece.genres.addAll(source.genres);
        piece.tags.addAll(source.tags);
        piece.instruments.addAll(source.instruments);
        piece.language = source.language;
        piece.source = source.source != null ? source.source : source.title;

        SheetFileEntity f = new SheetFileEntity();
        f.piece = piece;
        f.position = 0;
        f.storageKey = key;
        f.sha256 = sha;
        f.filename = filename(piece.title);
        f.mimeType = FileType.PDF.mimeType;
        f.size = size;
        f.pageCount = pageCount;
        f.createdAt = Instant.now();
        piece.files.add(f);
        piece.touch();
        piece.persist();
        jobs.recognizeText(piece); // its pages for the search
        LOG.infof("Extracted %d pages of piece %s into piece %s", pageCount, sourceId, piece.id);
        return PieceMapper.toSummary(piece); // an own piece: no access to add
    }

    static String filename(String title) {
        String name = title.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").strip();
        return (name.isEmpty() ? "Auszug" : name) + ".pdf";
    }

    private static SheetFileEntity file(PieceEntity piece, UUID fileId) {
        SheetFileEntity f = piece.files.stream().filter(x -> x.id.equals(fileId)).findFirst()
                .orElseThrow(() -> new NotFoundException("File " + fileId + " not found"));
        if (!f.isPdf()) {
            throw new NotSupportedException("Pages can only be taken from PDF files");
        }
        return f;
    }
}
