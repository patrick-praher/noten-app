package io.github.patrickpraher.notenbank.service;

import io.github.patrickpraher.notenbank.domain.PieceEntity;
import io.github.patrickpraher.notenbank.metadata.Candidate;
import io.github.patrickpraher.notenbank.metadata.OcrText;
import io.github.patrickpraher.notenbank.storage.FileStore;
import io.quarkus.narayana.jta.QuarkusTransaction;
import jakarta.enterprise.context.ApplicationScoped;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.io.RandomAccessReadBuffer;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.rendering.ImageType;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.apache.pdfbox.text.PDFTextStripper;
import org.eclipse.microprofile.config.inject.ConfigProperty;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;

/**
 * The text of a piece for the search (FR-23): the text layer of its PDF pages and, for scanned
 * pages without one, what Tesseract recognizes (FR-12, German and English). A scanned first page
 * also gives metadata suggestions, which wait for the user: this runs in the background, and
 * changing the piece now would turn the user's next save into a version conflict. For the same
 * reason the text goes into its own column with a bulk update that leaves the version alone.
 */
@ApplicationScoped
public class TextService {

    /** Pages with fewer letters in their text layer count as scans */
    static final int MIN_LETTERS = 20;
    static final float DPI = 300;
    /** Very large pages are rendered smaller, so memory stays bounded */
    private static final int MAX_PIXELS = 6000;
    private static final int MAX_TEXT = 200_000;

    private final FileStore store;
    private final Tesseract tesseract;
    private final int maxOcrPages;

    public TextService(FileStore store, Tesseract tesseract,
                       @ConfigProperty(name = "notenbank.ocr.max-pages", defaultValue = "30") int maxOcrPages) {
        this.store = store;
        this.tesseract = tesseract;
        this.maxOcrPages = maxOcrPages;
    }

    private record FileRef(String storageKey, String mimeType, int from, int to, boolean pdf) {
    }

    /**
     * Runs without a transaction: OCR takes seconds per page. A piece that fails (a broken file)
     * counts as read too, so it is not tried again on every start; the job keeps the error.
     */
    public void recognize(UUID pieceId) throws IOException {
        try {
            read(pieceId);
        } catch (IOException | RuntimeException e) {
            QuarkusTransaction.requiringNew().run(() -> PieceEntity.getEntityManager()
                    .createNativeQuery("update piece set text_indexed_at = now() where id = :id")
                    .setParameter("id", pieceId).executeUpdate());
            throw e;
        }
    }

    private void read(UUID pieceId) throws IOException {
        List<FileRef> files = QuarkusTransaction.requiringNew().call(() -> {
            PieceEntity piece = PieceEntity.findById(pieceId);
            if (piece == null) return null;
            return piece.files.stream()
                    .map(f -> new FileRef(f.storageKey, f.mimeType, f.fromPage(), f.toPage(), f.isPdf())).toList();
        });
        if (files == null) {
            return; // deleted in the meantime
        }
        StringBuilder text = new StringBuilder();
        List<Candidate> suggestions = List.of();
        int ocrPages = 0;
        boolean first = true;
        for (FileRef f : files) {
            if (f.pdf()) {
                try (PDDocument pdf = load(f.storageKey())) {
                    PDFRenderer renderer = new PDFRenderer(pdf);
                    int to = Math.min(f.to(), pdf.getNumberOfPages());
                    for (int page = f.from(); page <= to; page++) {
                        String layer = layerText(pdf, page);
                        if (letters(layer) >= MIN_LETTERS) {
                            append(text, layer);
                        } else if (ocrPages < maxOcrPages) {
                            ocrPages++;
                            float dpi = dpi(pdf.getPage(page - 1));
                            Optional<OcrText> ocr = ocr(renderer.renderImageWithDPI(page - 1, dpi, ImageType.GRAY), dpi);
                            if (ocr.isPresent()) {
                                append(text, ocr.get().searchText());
                                if (first) suggestions = ocr.get().metadata();
                            }
                        }
                        first = false;
                    }
                }
            } else if (FileType.isImage(f.mimeType()) && ocrPages < maxOcrPages) {
                ocrPages++;
                BufferedImage image;
                try (InputStream in = store.open(f.storageKey())) {
                    image = ImageIO.read(in);
                }
                if (image != null) {
                    Optional<OcrText> ocr = ocr(image, DPI); // a scan or photo: the size only matters relative to the page
                    if (ocr.isPresent()) {
                        append(text, ocr.get().searchText());
                        if (first) suggestions = ocr.get().metadata();
                    }
                }
                first = false;
            } else {
                first = false;
            }
        }
        String pageText = text.length() > MAX_TEXT ? text.substring(0, MAX_TEXT) : text.toString();
        List<Candidate> found = suggestions;
        QuarkusTransaction.requiringNew().run(() -> {
            PieceEntity piece = PieceEntity.findById(pieceId);
            if (piece == null) return;
            PieceEntity.getEntityManager()
                    .createNativeQuery("update piece set page_text = :text, text_indexed_at = now() where id = :id")
                    .setParameter("text", pageText.toLowerCase(Locale.ROOT)).setParameter("id", pieceId)
                    .executeUpdate();
            if (!found.isEmpty()) {
                MetadataService.store(piece, MetadataService.merge(found));
            }
        });
    }

    private Optional<OcrText> ocr(BufferedImage image, float dpi) throws IOException {
        return tesseract.recognize(image).map(tsv -> OcrText.parse(tsv, image.getWidth(), image.getHeight(), dpi));
    }

    /** 300 dpi, less for very large pages so memory stays bounded */
    private static float dpi(PDPage page) {
        float longest = Math.max(page.getCropBox().getWidth(), page.getCropBox().getHeight());
        return Math.min(DPI, MAX_PIXELS * 72f / Math.max(1, longest));
    }

    private static String layerText(PDDocument pdf, int page) throws IOException {
        PDFTextStripper stripper = new PDFTextStripper();
        stripper.setStartPage(page);
        stripper.setEndPage(page);
        return stripper.getText(pdf).replaceAll("\\s+", " ").strip();
    }

    private static long letters(String text) {
        return text.chars().filter(Character::isLetter).count();
    }

    private static void append(StringBuilder text, String part) {
        if (part.isBlank() || text.length() > MAX_TEXT) return;
        if (!text.isEmpty()) text.append(' ');
        text.append(part);
    }

    private PDDocument load(String storageKey) throws IOException {
        try (InputStream in = store.open(storageKey)) {
            return Loader.loadPDF(new RandomAccessReadBuffer(in));
        }
    }
}
