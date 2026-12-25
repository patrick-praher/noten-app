package io.github.patrickpraher.notenbank.metadata;

import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;
import org.xml.sax.SAXException;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.parsers.ParserConfigurationException;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.StringReader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * A MusicXML score (#33), read safely: no DTD is fetched and no entity is expanded, and a
 * compressed file (.mxl) may not unpack to more than {@link #MAX_XML} bytes.
 */
public final class MusicXml {

    static final int MAX_XML = 50 * 1024 * 1024;
    private static final String[] MAJOR = {"Cb", "Gb", "Db", "Ab", "Eb", "Bb", "F", "C", "G", "D", "A", "E", "B", "F#", "C#"};
    private static final String[] MINOR = {"Abm", "Ebm", "Bbm", "Fm", "Cm", "Gm", "Dm", "Am", "Em", "Bm", "F#m", "C#m", "G#m", "D#m", "A#m"};

    private final Document doc;

    private MusicXml(Document doc) {
        this.doc = doc;
    }

    public static MusicXml read(Path file) throws IOException {
        try (InputStream in = Files.newInputStream(file)) {
            return read(in);
        }
    }

    /** Reads plain or compressed MusicXML (told apart by the ZIP signature). */
    public static MusicXml read(InputStream in) throws IOException {
        byte[] bytes = in.readNBytes(MAX_XML + 1);
        if (bytes.length > MAX_XML) {
            throw new IOException("MusicXML file too large");
        }
        if (bytes.length >= 2 && bytes[0] == 'P' && bytes[1] == 'K') {
            bytes = unzip(bytes);
        }
        MusicXml x = new MusicXml(parse(bytes));
        String root = x.doc.getDocumentElement().getTagName();
        if (!root.equals("score-partwise") && !root.equals("score-timewise")) {
            throw new IOException("Not a MusicXML score: <" + root + ">");
        }
        return x;
    }

    /** The score file named in META-INF/container.xml (or else the first .xml/.musicxml file). */
    private static byte[] unzip(byte[] zip) throws IOException {
        String rootPath = null;
        byte[] container = entry(zip, "META-INF/container.xml");
        if (container != null) {
            Element rootfile = first(parse(container).getDocumentElement(), "rootfile");
            if (rootfile != null) rootPath = rootfile.getAttribute("full-path");
        }
        byte[] score = rootPath == null || rootPath.isBlank() ? null : entry(zip, rootPath);
        if (score == null) {
            score = entry(zip, null);
        }
        if (score == null) {
            throw new IOException("No score in the MXL file");
        }
        return score;
    }

    /** One entry of the ZIP; name null = the first MusicXML file outside META-INF. */
    private static byte[] entry(byte[] zip, String name) throws IOException {
        try (ZipInputStream in = new ZipInputStream(new ByteArrayInputStream(zip))) {
            ZipEntry e;
            while ((e = in.getNextEntry()) != null) {
                String n = e.getName();
                boolean wanted = name != null ? n.equals(name)
                        : !n.startsWith("META-INF/") && (n.endsWith(".xml") || n.endsWith(".musicxml"));
                if (wanted && !e.isDirectory()) {
                    byte[] data = in.readNBytes(MAX_XML + 1);
                    if (data.length > MAX_XML) throw new IOException("MusicXML file too large");
                    return data;
                }
            }
        }
        return null;
    }

    private static Document parse(byte[] xml) throws IOException {
        try {
            DocumentBuilderFactory f = DocumentBuilderFactory.newInstance();
            f.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            f.setFeature("http://apache.org/xml/features/nonvalidating/load-external-dtd", false);
            f.setFeature("http://xml.org/sax/features/external-general-entities", false);
            f.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
            f.setXIncludeAware(false);
            f.setExpandEntityReferences(false);
            f.setNamespaceAware(false);
            DocumentBuilder b = f.newDocumentBuilder();
            b.setEntityResolver((publicId, systemId) -> new InputSource(new StringReader(""))); // DOCTYPE: no download
            b.setErrorHandler(null);
            return b.parse(new ByteArrayInputStream(xml));
        } catch (ParserConfigurationException | SAXException e) {
            throw new IOException("Unreadable MusicXML: " + e.getMessage(), e);
        }
    }

    // ---- what the score says about itself ---------------------------------------------------

    /** work-title, else movement-title, else the first title credit. */
    public String title() {
        String work = text(first(first(doc.getDocumentElement(), "work"), "work-title"));
        if (work != null) return work;
        String movement = text(first(doc.getDocumentElement(), "movement-title"));
        if (movement != null) return movement;
        for (Element credit : children(doc.getDocumentElement(), "credit")) {
            Element type = first(credit, "credit-type");
            if (type != null && "title".equals(text(type))) return text(first(credit, "credit-words"));
        }
        return null;
    }

    /** creator elements of the identification with this type (composer, lyricist, arranger …). */
    public List<String> creators(String type) {
        List<String> names = new ArrayList<>();
        for (Element c : children(first(doc.getDocumentElement(), "identification"), "creator")) {
            String name = text(c);
            if (type.equals(c.getAttribute("type")) && name != null) names.add(name);
        }
        return names;
    }

    /** The first key signature as "G", "Em", … */
    public String key() {
        Element key = firstDeep("key");
        if (key == null) return null;
        String fifths = text(first(key, "fifths"));
        if (fifths == null) return null;
        try {
            int f = Integer.parseInt(fifths);
            if (f < -7 || f > 7) return null;
            return "minor".equals(text(first(key, "mode"))) ? MINOR[f + 7] : MAJOR[f + 7];
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /** The first time signature as "3/4" */
    public String time() {
        Element time = firstDeep("time");
        if (time == null) return null;
        String beats = text(first(time, "beats"));
        String type = text(first(time, "beat-type"));
        return beats == null || type == null ? null : beats + "/" + type;
    }

    /** The first tempo given in quarter notes per minute (sound tempo) */
    public Integer tempo() {
        NodeList sounds = doc.getElementsByTagName("sound");
        for (int i = 0; i < sounds.getLength(); i++) {
            String t = ((Element) sounds.item(i)).getAttribute("tempo");
            if (!t.isBlank()) {
                try {
                    return (int) Math.round(Double.parseDouble(t));
                } catch (NumberFormatException e) {
                    return null;
                }
            }
        }
        return null;
    }

    private Element firstDeep(String tag) {
        NodeList list = doc.getElementsByTagName(tag);
        return list.getLength() == 0 ? null : (Element) list.item(0);
    }

    private static Element first(Element parent, String tag) {
        if (parent == null) return null;
        for (Node n = parent.getFirstChild(); n != null; n = n.getNextSibling()) {
            if (n instanceof Element e && e.getTagName().equals(tag)) return e;
        }
        return null;
    }

    private static List<Element> children(Element parent, String tag) {
        List<Element> list = new ArrayList<>();
        if (parent == null) return list;
        for (Node n = parent.getFirstChild(); n != null; n = n.getNextSibling()) {
            if (n instanceof Element e && e.getTagName().equals(tag)) list.add(e);
        }
        return list;
    }

    private static String text(Element e) {
        if (e == null) return null;
        String t = e.getTextContent().replaceAll("\\s+", " ").strip();
        return t.isEmpty() ? null : t;
    }
}
