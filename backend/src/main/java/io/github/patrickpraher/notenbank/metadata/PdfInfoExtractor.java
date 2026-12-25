package io.github.patrickpraher.notenbank.metadata;

import io.github.patrickpraher.notenbank.api.model.MetadataField;
import io.github.patrickpraher.notenbank.api.model.SuggestionSource;
import jakarta.enterprise.context.ApplicationScoped;
import org.apache.pdfbox.pdmodel.PDDocumentInformation;
import org.apache.pdfbox.pdmodel.common.PDMetadata;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * PDF document information and XMP ({@code dc:title}, {@code dc:creator}). Notation programs
 * (MuseScore, Sibelius, Dorico) write title and composer there; office programs and scanners
 * write junk ("Microsoft Word - …", "Scan", user names), which is filtered out.
 */
@ApplicationScoped
public class PdfInfoExtractor implements MetadataExtractor {

    private static final SuggestionSource SRC = SuggestionSource.PDF_INFO;
    private static final Pattern JUNK_TITLE = Pattern.compile(
            "(?i)^(untitled|unbenannt|ohne titel|document\\d*|dokument\\d*|title|titel|score|partitur|sheet ?music|noten"
                    + "|scan(ned document)?|img_?\\d+|image\\d*|doc\\d+|page \\d+|seite \\d+|\\d+|.)$");
    private static final Pattern JUNK_AUTHOR = Pattern.compile(
            "(?i)^(admin(istrator)?|user|owner|unknown|unbekannt|composer|komponist|author|autor|me|ich)$");
    private static final Pattern XMP_TITLE = Pattern.compile("<dc:title>.*?<rdf:li[^>]*>(.*?)</rdf:li>", Pattern.DOTALL);
    private static final Pattern XMP_CREATOR = Pattern.compile("<dc:creator>(.*?)</dc:creator>", Pattern.DOTALL);
    private static final Pattern RDF_LI = Pattern.compile("<rdf:li[^>]*>(.*?)</rdf:li>", Pattern.DOTALL);

    @Override
    public List<Candidate> extract(ExtractionInput in) throws IOException {
        List<Candidate> out = new ArrayList<>();
        if (in.pdf() == null || !in.wholeDocument()) {
            return out;
        }
        PDDocumentInformation info = in.pdf().getDocumentInformation();
        String xmp = xmp(in.pdf().getDocumentCatalog().getMetadata());

        String title = cleanTitle(info.getTitle());
        if (title.isEmpty() && xmp != null) {
            Matcher m = XMP_TITLE.matcher(xmp);
            if (m.find()) title = cleanTitle(unescape(m.group(1)));
        }
        if (!title.isEmpty()) {
            out.add(new Candidate(MetadataField.TITLE, title, 0.75, SRC));
        }

        List<String> authors = new ArrayList<>(people(info.getAuthor()));
        if (authors.isEmpty() && xmp != null) {
            Matcher m = XMP_CREATOR.matcher(xmp);
            if (m.find()) {
                Matcher li = RDF_LI.matcher(m.group(1));
                while (li.find()) authors.addAll(people(unescape(li.group(1))));
            }
        }
        boolean arranged = info.getAuthor() != null && info.getAuthor().matches("(?i).*\\b(arr|arranged|bearb)\\b.*");
        for (String a : authors) {
            out.add(new Candidate(arranged ? MetadataField.ARRANGER : MetadataField.COMPOSER, a, 0.55, SRC));
        }

        String subject = Values.clean(info.getSubject());
        if (!subject.isEmpty() && subject.length() <= 100 && !JUNK_TITLE.matcher(subject).matches()
                && !subject.equalsIgnoreCase(title)) {
            out.add(new Candidate(MetadataField.SUBTITLE, subject, 0.4, SRC));
        }

        if (info.getKeywords() != null) {
            info.getKeywords().lines().flatMap(l -> List.of(l.split("[,;]")).stream()).map(Values::clean)
                    .filter(k -> k.length() >= 2 && k.length() <= 40).distinct().limit(10)
                    .forEach(k -> out.add(new Candidate(MetadataField.TAG, k, 0.35, SRC)));
        }
        return out;
    }

    static String cleanTitle(String raw) {
        String t = Values.clean(raw).replaceFirst("(?i)^microsoft (word|excel|powerpoint) - ", "");
        t = t.replaceFirst("(?i)\\.(docx?|odt|rtf|txt|pdf|mscz|mscx|sib|musx|mus|dorico|xml|musicxml|ly)$", "").strip();
        if (t.contains("/") || t.contains("\\") || JUNK_TITLE.matcher(t).matches()) {
            return "";
        }
        return t;
    }

    private static List<String> people(String raw) {
        String a = Values.clean(raw);
        if (a.isEmpty() || JUNK_AUTHOR.matcher(a).matches()) {
            return List.of();
        }
        a = a.replaceAll("(?i)\\b(arr\\.?|arranged by|bearb\\.?|music by|musik:?|composer:?)\\s*", " ");
        return Values.names(a);
    }

    private static String xmp(PDMetadata metadata) throws IOException {
        if (metadata == null) {
            return null;
        }
        try (InputStream in = metadata.exportXMPMetadata()) {
            return new String(in.readNBytes(256 * 1024), StandardCharsets.UTF_8);
        }
    }

    private static String unescape(String s) {
        return s.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&apos;", "'")
                .replace("&amp;", "&");
    }
}
