package io.github.patrickpraher.notenbank.metadata;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDDocumentInformation;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDMetadata;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * Builds test PDFs laid out like engraved sheet music (A4, title centred at the top, composer
 * right-aligned, credits, copyright at the bottom), with document info and XMP as notation
 * programs, office programs or scanners write them. Content is invented or public domain.
 */
public class SheetPdf {

    public enum Align { LEFT, CENTER, RIGHT }

    private record Text(int page, String text, float size, Align align, float yFromTop) {
    }

    private final List<Text> texts = new ArrayList<>();
    private final PDDocumentInformation info = new PDDocumentInformation();
    private String xmp;
    private int pages = 1;

    public SheetPdf title(String title) {
        info.setTitle(title);
        return this;
    }

    public SheetPdf author(String author) {
        info.setAuthor(author);
        return this;
    }

    public SheetPdf subject(String subject) {
        info.setSubject(subject);
        return this;
    }

    public SheetPdf keywords(String keywords) {
        info.setKeywords(keywords);
        return this;
    }

    public SheetPdf xmp(String title, String creator) {
        xmp = """
                <?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
                <x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
                <rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">
                <dc:title><rdf:Alt><rdf:li xml:lang="x-default">%s</rdf:li></rdf:Alt></dc:title>
                <dc:creator><rdf:Seq><rdf:li>%s</rdf:li></rdf:Seq></dc:creator>
                </rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>""".formatted(title, creator);
        return this;
    }

    public SheetPdf pages(int pages) {
        this.pages = pages;
        return this;
    }

    public SheetPdf text(String text, float size, Align align, float yFromTop) {
        return text(1, text, size, align, yFromTop);
    }

    public SheetPdf text(int page, String text, float size, Align align, float yFromTop) {
        texts.add(new Text(page, text, size, align, yFromTop));
        return this;
    }

    /** Small staff-like body text (bar numbers, dynamics) so the page has a typical median size */
    public SheetPdf body(int page) {
        for (int i = 0; i < 12; i++) {
            texts.add(new Text(page, String.valueOf(1 + i * 4), 8, Align.LEFT, 200 + i * 50));
            texts.add(new Text(page, i % 2 == 0 ? "mf" : "p", 9, Align.CENTER, 215 + i * 50));
        }
        return this;
    }

    public byte[] bytes() throws IOException {
        try (PDDocument doc = new PDDocument()) {
            PDType1Font font = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
            for (int p = 1; p <= pages; p++) {
                PDPage page = new PDPage(PDRectangle.A4);
                doc.addPage(page);
                float width = page.getMediaBox().getWidth();
                float height = page.getMediaBox().getHeight();
                try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                    for (Text t : texts) {
                        if (t.page() != p) continue;
                        float w = font.getStringWidth(t.text()) / 1000 * t.size();
                        float x = switch (t.align()) {
                            case LEFT -> 50;
                            case CENTER -> (width - w) / 2;
                            case RIGHT -> width - 50 - w;
                        };
                        cs.beginText();
                        cs.setFont(font, t.size());
                        cs.newLineAtOffset(x, height - t.yFromTop());
                        cs.showText(t.text());
                        cs.endText();
                    }
                }
            }
            doc.setDocumentInformation(info);
            if (xmp != null) {
                PDMetadata metadata = new PDMetadata(doc);
                metadata.importXMPMetadata(xmp.getBytes(StandardCharsets.UTF_8));
                doc.getDocumentCatalog().setMetadata(metadata);
            }
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            doc.save(out);
            return out.toByteArray();
        }
    }

    public PDDocument load() throws IOException {
        return Loader.loadPDF(bytes());
    }
}
