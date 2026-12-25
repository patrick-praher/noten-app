package io.github.patrickpraher.notenbank.metadata;

import org.apache.pdfbox.pdmodel.PDDocument;

import java.util.function.Predicate;

/**
 * What an extractor may look at.
 *
 * @param filename      original file name, or null (no file, or a part of a split book)
 * @param pdf           the PDF, or null
 * @param page          1-based first page of the piece within {@code pdf}
 * @param wholeDocument false when the piece is a part of a split book: document-level
 *                      information (PDF info, XMP) then describes the book, not the piece
 * @param chordPro      ChordPro or tab text of a chord sheet, or null
 * @param knownPerson   whether a name is a person already in the owner's library or a well-known composer
 * @param musicXml      the MusicXML score (#33), or null
 */
public record ExtractionInput(String filename, PDDocument pdf, int page, boolean wholeDocument, String chordPro,
                              Predicate<String> knownPerson, MusicXml musicXml) {

    public ExtractionInput(String filename, PDDocument pdf, int page, boolean wholeDocument, String chordPro,
                           Predicate<String> knownPerson) {
        this(filename, pdf, page, wholeDocument, chordPro, knownPerson, null);
    }

    public static ExtractionInput ofMusicXml(MusicXml score) {
        return new ExtractionInput(null, null, 1, true, null, Composers::isKnown, score);
    }

    public static ExtractionInput ofFilename(String filename) {
        return new ExtractionInput(filename, null, 1, true, null, Composers::isKnown);
    }

    public static ExtractionInput ofPdf(PDDocument pdf) {
        return new ExtractionInput(null, pdf, 1, true, null, Composers::isKnown);
    }

    public static ExtractionInput ofChordPro(String text) {
        return new ExtractionInput(null, null, 1, true, text, Composers::isKnown);
    }
}
