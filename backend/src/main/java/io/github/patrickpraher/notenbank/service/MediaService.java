package io.github.patrickpraher.notenbank.service;

import io.github.patrickpraher.notenbank.api.model.PieceMedia;
import io.github.patrickpraher.notenbank.api.model.VideoLinkInput;
import io.github.patrickpraher.notenbank.domain.PieceMediaEntity;
import io.github.patrickpraher.notenbank.storage.FileStore;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.transaction.Transactional;
import jakarta.ws.rs.BadRequestException;
import jakarta.ws.rs.NotFoundException;
import jakarta.ws.rs.NotSupportedException;
import org.jboss.logging.Logger;

import java.io.IOException;
import java.net.URI;
import java.net.URISyntaxException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Recordings and YouTube videos of a piece for playing along (#31). */
@ApplicationScoped
public class MediaService {

    private static final Logger LOG = Logger.getLogger(MediaService.class);
    private static final Pattern VIDEO_ID = Pattern.compile("[A-Za-z0-9_-]{11}");
    private static final Pattern TIME = Pattern.compile("(?:(\\d+)h)?(?:(\\d+)m)?(?:(\\d+)s?)?");
    private static final Set<String> HOSTS = Set.of("youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com",
            "youtube-nocookie.com", "www.youtube-nocookie.com", "youtu.be");

    private final PieceService pieces;
    private final FileStore store;

    public MediaService(PieceService pieces, FileStore store) {
        this.pieces = pieces;
        this.store = store;
    }

    @Transactional
    public List<PieceMedia> list(UUID pieceId) {
        pieces.get(pieceId);
        return PieceMediaEntity.forPiece(pieceId).stream().map(MediaService::toApi).toList();
    }

    @Transactional
    public PieceMedia upload(UUID pieceId, Path file, String filename, String title) throws IOException {
        pieces.editable(pieceId);
        AudioType type = AudioType.detect(file)
                .orElseThrow(() -> new NotSupportedException("Not an audio file (MP3, M4A/AAC, OGG or WAV)"));
        String sha = ImportService.sha256(file);
        String key = FileStore.mediaKey(sha);
        if (!store.exists(key)) store.put(key, file);
        PieceMediaEntity m = new PieceMediaEntity();
        m.kind = PieceMediaEntity.Kind.AUDIO;
        m.title = title(title, baseName(filename));
        m.storageKey = key;
        m.sha256 = sha;
        m.mimeType = type.mimeType;
        m.size = Files.size(file);
        return toApi(add(pieceId, m));
    }

    @Transactional
    public PieceMedia addLink(UUID pieceId, VideoLinkInput in) {
        pieces.editable(pieceId);
        Video v = parseYouTube(in.getUrl())
                .orElseThrow(() -> new BadRequestException("Not a YouTube link: " + in.getUrl()));
        PieceMediaEntity m = new PieceMediaEntity();
        m.kind = PieceMediaEntity.Kind.YOUTUBE;
        m.title = title(in.getTitle(), "YouTube");
        m.videoId = v.id();
        m.start = v.start();
        return toApi(add(pieceId, m));
    }

    /** Adds media of an imported piece (library backup); the content is stored already. */
    @Transactional
    public void restore(UUID pieceId, PieceMediaEntity m) {
        add(pieceId, m);
    }

    @Transactional
    public void delete(UUID pieceId, UUID mediaId) {
        pieces.editable(pieceId);
        PieceMediaEntity m = find(pieceId, mediaId);
        m.delete();
        PieceMediaEntity.getEntityManager().flush();
        if (m.sha256 != null) deleteContentIfUnused(m.sha256);
    }

    /** The media of an owned piece, for streaming. */
    @Transactional
    public PieceMediaEntity find(UUID pieceId, UUID mediaId) {
        pieces.get(pieceId);
        PieceMediaEntity m = PieceMediaEntity.findById(mediaId);
        if (m == null || !m.pieceId.equals(pieceId)) throw new NotFoundException("Media " + mediaId + " not found");
        return m;
    }

    /** Removes a recording's content once no piece uses it any more. */
    public void deleteContentIfUnused(String sha256) {
        if (PieceMediaEntity.countBySha(sha256) == 0) {
            try {
                store.delete(FileStore.mediaKey(sha256));
            } catch (IOException e) {
                LOG.warnf(e, "Could not delete recording %s", sha256);
            }
        }
    }

    private static PieceMediaEntity add(UUID pieceId, PieceMediaEntity m) {
        m.pieceId = pieceId;
        m.position = (int) PieceMediaEntity.count("pieceId", pieceId);
        m.createdAt = Instant.now();
        m.persist();
        return m;
    }

    public record Video(String id, Integer start) { }

    /** watch?v=, youtu.be/, shorts/, embed/, live/ or a bare id; t= or start= becomes the start. */
    public static Optional<Video> parseYouTube(String link) {
        if (link == null) return Optional.empty();
        String s = link.strip();
        if (VIDEO_ID.matcher(s).matches()) return Optional.of(new Video(s, null));
        if (!s.contains("://")) s = "https://" + s;
        URI uri;
        try {
            uri = new URI(s);
        } catch (URISyntaxException e) {
            return Optional.empty();
        }
        String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
        if (!HOSTS.contains(host)) return Optional.empty();
        String path = uri.getPath() == null ? "" : uri.getPath();
        String id = null;
        if (host.equals("youtu.be")) {
            id = path.replaceFirst("^/", "");
        } else if (path.equals("/watch")) {
            id = query(uri, "v");
        } else {
            Matcher m = Pattern.compile("^/(?:shorts|embed|live|v)/([^/]+)").matcher(path);
            if (m.find()) id = m.group(1);
        }
        if (id == null || !VIDEO_ID.matcher(id).matches()) return Optional.empty();
        String t = Optional.ofNullable(query(uri, "t")).orElse(query(uri, "start"));
        return Optional.of(new Video(id, seconds(t)));
    }

    private static String query(URI uri, String name) {
        String q = uri.getRawQuery();
        if (q == null) return null;
        for (String part : q.split("&")) {
            int eq = part.indexOf('=');
            if (eq > 0 && part.substring(0, eq).equals(name)) return part.substring(eq + 1);
        }
        return null;
    }

    private static Integer seconds(String t) {
        if (t == null || t.isEmpty()) return null;
        Matcher m = TIME.matcher(t);
        if (!m.matches()) return null;
        int h = m.group(1) == null ? 0 : Integer.parseInt(m.group(1));
        int min = m.group(2) == null ? 0 : Integer.parseInt(m.group(2));
        int sec = m.group(3) == null ? 0 : Integer.parseInt(m.group(3));
        int total = h * 3600 + min * 60 + sec;
        return total > 0 ? total : null;
    }

    private static String title(String given, String fallback) {
        String t = given == null || given.isBlank() ? fallback : given.strip();
        return t.length() > 200 ? t.substring(0, 200) : t;
    }

    private static String baseName(String filename) {
        if (filename == null || filename.isBlank()) return "Aufnahme";
        String name = filename.replaceAll(".*[/\\\\]", "");
        int dot = name.lastIndexOf('.');
        return dot > 0 ? name.substring(0, dot) : name;
    }

    public static PieceMedia toApi(PieceMediaEntity m) {
        return new PieceMedia().id(m.id).kind(PieceMedia.KindEnum.fromValue(m.kind.name())).title(m.title)
                .mimeType(m.mimeType).size(m.size).sha256(m.sha256).videoId(m.videoId).start(m.start)
                .createdAt(m.createdAt.atOffset(ZoneOffset.UTC));
    }
}
