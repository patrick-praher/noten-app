package io.github.patrickpraher.notenbank.service;

import jakarta.enterprise.context.ApplicationScoped;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.io.RandomAccessReadBuffer;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.rendering.ImageType;
import org.apache.pdfbox.rendering.PDFRenderer;

import javax.imageio.ImageIO;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Path;

/** Renders PNG thumbnails of PDF pages and of images. */
@ApplicationScoped
public class ThumbnailService {

    static {
        System.setProperty("java.awt.headless", "true");
    }

    public static final int WIDTH = 300;

    public record PdfInfo(int pageCount, byte[] thumbnail) {
    }

    public PdfInfo pdf(Path file) throws IOException {
        try (PDDocument doc = Loader.loadPDF(file.toFile())) {
            int pages = doc.getNumberOfPages();
            if (pages == 0) {
                return new PdfInfo(0, null);
            }
            float pageWidth = doc.getPage(0).getCropBox().getWidth();
            float scale = WIDTH / Math.max(pageWidth, 1f);
            BufferedImage img = new PDFRenderer(doc).renderImage(0, scale, ImageType.RGB);
            return new PdfInfo(pages, png(img));
        }
    }

    /** Thumbnail of one page (1-based) of a PDF. */
    public byte[] pdfPage(InputStream pdf, int page) throws IOException {
        try (PDDocument doc = Loader.loadPDF(new RandomAccessReadBuffer(pdf))) {
            if (page < 1 || page > doc.getNumberOfPages()) {
                throw new IOException("Page " + page + " out of range");
            }
            float pageWidth = doc.getPage(page - 1).getCropBox().getWidth();
            float scale = WIDTH / Math.max(pageWidth, 1f);
            return png(new PDFRenderer(doc).renderImage(page - 1, scale, ImageType.RGB));
        }
    }

    public byte[] image(Path file) throws IOException {
        BufferedImage src = ImageIO.read(file.toFile());
        if (src == null) {
            throw new IOException("Unreadable image");
        }
        int height = Math.max(1, Math.round(src.getHeight() * (WIDTH / (float) src.getWidth())));
        BufferedImage dst = new BufferedImage(WIDTH, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = dst.createGraphics();
        try {
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            g.drawImage(src, 0, 0, WIDTH, height, null);
        } finally {
            g.dispose();
        }
        return png(dst);
    }

    private static byte[] png(BufferedImage img) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(img, "png", out);
        return out.toByteArray();
    }
}
