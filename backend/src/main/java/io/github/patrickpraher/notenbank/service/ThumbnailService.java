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

    /**
     * A MusicXML score has no picture until the browser engraves it (#33): the thumbnail is a
     * page with the title and empty staves.
     */
    public byte[] score(String title) throws IOException {
        int height = Math.round(WIDTH * 1.414f);
        BufferedImage img = new BufferedImage(WIDTH, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        try {
            g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
            g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
            g.setColor(java.awt.Color.WHITE);
            g.fillRect(0, 0, WIDTH, height);
            g.setColor(new java.awt.Color(0x33, 0x33, 0x33));
            String text = title == null || title.isBlank() ? "MusicXML" : title.strip();
            java.awt.Font font = new java.awt.Font(java.awt.Font.SERIF, java.awt.Font.BOLD, 22);
            g.setFont(font);
            while (g.getFontMetrics().stringWidth(text) > WIDTH - 40 && text.length() > 4) {
                text = text.substring(0, text.length() - 2).strip() + "…";
                if (text.endsWith("……")) text = text.substring(0, text.length() - 1);
            }
            g.drawString(text, (WIDTH - g.getFontMetrics().stringWidth(text)) / 2, 60);
            g.setColor(new java.awt.Color(0x55, 0x55, 0x55));
            for (int staff = 0; staff < 7; staff++) {
                int top = 100 + staff * 45;
                for (int line = 0; line < 5; line++) {
                    g.drawLine(20, top + line * 6, WIDTH - 20, top + line * 6);
                }
            }
        } finally {
            g.dispose();
        }
        return png(img);
    }

    private static byte[] png(BufferedImage img) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(img, "png", out);
        return out.toByteArray();
    }
}
