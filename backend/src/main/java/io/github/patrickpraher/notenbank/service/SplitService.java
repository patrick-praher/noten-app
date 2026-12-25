package io.github.patrickpraher.notenbank.service;

import io.github.patrickpraher.notenbank.api.model.PieceSummary;
import io.github.patrickpraher.notenbank.api.model.SplitPart;
import io.github.patrickpraher.notenbank.api.model.SplitRequest;
import io.github.patrickpraher.notenbank.domain.CreditRole;
import io.github.patrickpraher.notenbank.domain.PieceEntity;
import io.github.patrickpraher.notenbank.domain.PieceMediaEntity;
import io.github.patrickpraher.notenbank.domain.SheetFileEntity;
import io.github.patrickpraher.notenbank.security.CurrentUser;
import io.github.patrickpraher.notenbank.storage.FileStore;
import io.quarkus.narayana.jta.QuarkusTransaction;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.transaction.Transactional;
import jakarta.ws.rs.BadRequestException;
import jakarta.ws.rs.NotFoundException;
import jakarta.ws.rs.NotSupportedException;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.io.RandomAccessReadBuffer;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.outline.PDDocumentOutline;
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.outline.PDOutlineItem;
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.outline.PDOutlineNode;

import java.io.IOException;
import java.io.InputStream;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

/**
 * Splits a songbook PDF into pieces. The new pieces reference page ranges of the same stored
 * document, so nothing is copied.
 */
@ApplicationScoped
public class SplitService {

    private final JobService jobs;
    private final PieceService pieces;
    private final FileStore store;
    private final CurrentUser user;

    public SplitService(PieceService pieces, FileStore store, CurrentUser user, JobService jobs) {
        this.jobs = jobs;
        this.pieces = pieces;
        this.store = store;
        this.user = user;
    }

    /** Parts suggested by the PDF's bookmarks, limited to the pages the file shows. */
    public List<SplitPart> suggestions(UUID pieceId, UUID fileId) throws IOException {
        Range file = readFile(pieceId, fileId);
        try (InputStream in = store.open(file.key());
             PDDocument doc = Loader.loadPDF(new RandomAccessReadBuffer(in))) {
            return suggestions(doc, file.from(), file.to());
        }
    }

    static List<SplitPart> suggestions(PDDocument doc, int from, int to) throws IOException {
        PDDocumentOutline outline = doc.getDocumentCatalog().getDocumentOutline();
        if (outline == null) {
            return List.of();
        }
        // a single top-level entry is usually the book itself – its children are the songs
        PDOutlineNode level = outline;
        List<PDOutlineItem> items = children(level);
        while (items.size() == 1 && items.getFirst().hasChildren()) {
            level = items.getFirst();
            items = children(level);
        }

        record Mark(String title, int page) {
        }
        List<Mark> marks = new ArrayList<>();
        for (PDOutlineItem item : items) {
            PDPage page = item.findDestinationPage(doc);
            int number = page == null ? -1 : doc.getPages().indexOf(page) + 1;
            String title = item.getTitle() == null ? "" : item.getTitle().strip();
            if (number >= from && number <= to && !title.isEmpty()) {
                marks.add(new Mark(title.length() > 300 ? title.substring(0, 300) : title, number));
            }
        }
        marks.sort(Comparator.comparingInt(Mark::page));

        List<SplitPart> parts = new ArrayList<>();
        for (int i = 0; i < marks.size(); i++) {
            Mark m = marks.get(i);
            if (i > 0 && marks.get(i - 1).page() == m.page()) {
                continue; // several bookmarks on one page: keep the first
            }
            int next = to + 1;
            for (int j = i + 1; j < marks.size(); j++) {
                if (marks.get(j).page() > m.page()) {
                    next = marks.get(j).page();
                    break;
                }
            }
            parts.add(new SplitPart().title(m.title()).firstPage(m.page()).lastPage(next - 1));
        }
        return parts;
    }

    @Transactional
    public List<PieceSummary> split(UUID pieceId, UUID fileId, SplitRequest request) {
        PieceEntity source = pieces.owned(pieceId); // the parts become the user's own pieces
        SheetFileEntity file = file(source, fileId);
        int from = file.fromPage();
        int to = file.toPage();

        List<SplitPart> parts = new ArrayList<>(request.getParts());
        for (SplitPart p : parts) {
            if (p.getTitle() == null || p.getTitle().isBlank()) {
                throw new BadRequestException("Every part needs a title");
            }
            if (p.getFirstPage() < from || p.getLastPage() > to || p.getFirstPage() > p.getLastPage()) {
                throw new BadRequestException("Pages " + p.getFirstPage() + "–" + p.getLastPage()
                        + " of \"" + p.getTitle().strip() + "\" are outside pages " + from + "–" + to);
            }
        }
        parts.sort(Comparator.comparingInt(SplitPart::getFirstPage));

        List<PieceEntity> created = new ArrayList<>();
        for (SplitPart part : parts) {
            PieceEntity piece = new PieceEntity();
            piece.owner = user.id();
            piece.type = source.type;
            piece.title = part.getTitle().strip();
            piece.setNames(CreditRole.ARTIST, source.names(CreditRole.ARTIST));
            piece.genres.addAll(source.genres);
            piece.tags.addAll(source.tags);
            piece.instruments.addAll(source.instruments);
            piece.language = source.language;
            piece.source = source.source != null ? source.source : source.title;

            SheetFileEntity f = new SheetFileEntity();
            f.piece = piece;
            f.position = 0;
            f.storageKey = file.storageKey;
            f.sha256 = file.sha256;
            f.filename = file.filename;
            f.mimeType = file.mimeType;
            f.size = file.size;
            f.pageCount = file.pageCount;
            f.firstPage = part.getFirstPage();
            f.lastPage = part.getLastPage();
            f.createdAt = Instant.now();
            piece.files.add(f);
            piece.touch();
            piece.persist();
            jobs.recognizeText(piece); // its pages for the search
            created.add(piece);
        }

        if (!Boolean.TRUE.equals(request.getKeepOriginal())) {
            // the content stays: the new pieces reference the same file; recordings go to the first part
            PieceMediaEntity.update("pieceId = ?1 where pieceId = ?2", created.get(0).id, source.id);
            source.delete();
        }
        return created.stream().map(PieceMapper::toSummary).toList(); // own pieces: no access to add
    }

    private record Range(String key, int from, int to) {
    }

    /** Short transaction for the database part; the PDF is read outside of it. */
    private Range readFile(UUID pieceId, UUID fileId) {
        return QuarkusTransaction.joiningExisting().call(() -> {
            SheetFileEntity f = file(pieces.get(pieceId), fileId);
            return new Range(FileStore.contentKey(f.sha256), f.fromPage(), f.toPage());
        });
    }

    private static SheetFileEntity file(PieceEntity piece, UUID fileId) {
        SheetFileEntity f = piece.files.stream().filter(x -> x.id.equals(fileId)).findFirst()
                .orElseThrow(() -> new NotFoundException("File " + fileId + " not found"));
        if (!f.isPdf()) {
            throw new NotSupportedException("Only PDF files can be split");
        }
        return f;
    }

    private static List<PDOutlineItem> children(PDOutlineNode node) {
        List<PDOutlineItem> list = new ArrayList<>();
        node.children().forEach(list::add);
        return list;
    }
}
