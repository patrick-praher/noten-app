package io.github.patrickpraher.notenbank.metadata;

import io.github.patrickpraher.notenbank.api.model.MusicBrainzMatch;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.ws.rs.WebApplicationException;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.jboss.logging.Logger;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Asks the MusicBrainz web service (#24). MusicBrainz allows one request per second per
 * application and wants a User-Agent naming the application; answers are kept for a day.
 * Only the search words and MBIDs are sent – nothing about the user.
 */
@ApplicationScoped
public class MusicBrainzClient {

    static final String USER_AGENT = "Notenbank/1.0 ( https://github.com/patrick-praher/notenbank )";
    private static final Duration CACHE_TIME = Duration.ofHours(24);
    private static final int CACHE_SIZE = 500;
    private static final Pattern YEAR = Pattern.compile("^(\\d{4})");
    private static final Logger LOG = Logger.getLogger(MusicBrainzClient.class);

    /** What a recording tells about a piece. */
    public record Details(UUID recordingId, String title, List<String> artists, Integer year,
                          List<String> genres, List<String> tags, List<String> composers, List<String> lyricists) {
    }

    private record Cached(JsonNode node, long at) {
    }

    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10))
            .followRedirects(HttpClient.Redirect.NORMAL).build();
    private final ObjectMapper json;
    private final String baseUrl;
    private final boolean enabled;
    private final long minInterval;
    private final Map<String, Cached> cache = new LinkedHashMap<>(16, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, Cached> eldest) {
            return size() > CACHE_SIZE;
        }
    };
    private long lastRequest;

    public MusicBrainzClient(ObjectMapper json,
                             @ConfigProperty(name = "notenbank.musicbrainz.url", defaultValue = "https://musicbrainz.org/ws/2") String baseUrl,
                             @ConfigProperty(name = "notenbank.musicbrainz.enabled", defaultValue = "true") boolean enabled,
                             @ConfigProperty(name = "notenbank.musicbrainz.min-interval-ms", defaultValue = "1000") long minInterval) {
        this.json = json;
        this.baseUrl = baseUrl.replaceAll("/+$", "");
        this.enabled = enabled;
        this.minInterval = minInterval;
    }

    /** Recordings matching title and (if given) artist, best first. */
    public List<MusicBrainzMatch> search(String title, String artist) {
        StringBuilder query = new StringBuilder("recording:").append(phrase(title));
        if (artist != null && !artist.isBlank()) {
            query.append(" AND artist:").append(phrase(artist));
        }
        JsonNode root = get("/recording?limit=10&query=" + URLEncoder.encode(query.toString(), StandardCharsets.UTF_8));
        List<MusicBrainzMatch> matches = new ArrayList<>();
        for (JsonNode r : root.path("recordings")) {
            UUID id = uuid(r.path("id").asString(""));
            if (id == null) continue;
            MusicBrainzMatch m = new MusicBrainzMatch().recordingId(id).title(r.path("title").asString(""))
                    .artists(credits(r)).score(Math.max(0, Math.min(100, r.path("score").asInt(0))))
                    .year(year(r.path("first-release-date").asString("")));
            JsonNode release = r.path("releases").path(0);
            if (!release.isMissingNode()) m.release(release.path("title").asString(null));
            if (r.hasNonNull("length")) m.lengthSeconds((int) Math.round(r.path("length").asDouble() / 1000));
            String dis = r.path("disambiguation").asString("");
            if (!dis.isBlank()) m.disambiguation(dis);
            matches.add(m);
        }
        // equally good matches: the earliest release first – usually the original, not a compilation
        matches.sort(Comparator.comparing(MusicBrainzMatch::getScore, Comparator.reverseOrder())
                .thenComparing(MusicBrainzMatch::getYear, Comparator.nullsLast(Comparator.naturalOrder())));
        return matches;
    }

    /** Everything a recording and the work it performs tell about a piece. */
    public Details details(UUID recordingId) {
        JsonNode r = get("/recording/" + recordingId + "?inc=artist-credits+genres+tags+work-rels");
        List<String> composers = new ArrayList<>();
        List<String> lyricists = new ArrayList<>();
        UUID work = null;
        for (JsonNode rel : r.path("relations")) {
            if ("work".equals(rel.path("target-type").asString("")) && "performance".equals(rel.path("type").asString(""))) {
                work = uuid(rel.path("work").path("id").asString(""));
                break;
            }
        }
        if (work != null) {
            JsonNode w = get("/work/" + work + "?inc=artist-rels");
            for (JsonNode rel : w.path("relations")) {
                String name = rel.path("artist").path("name").asString("");
                if (name.isBlank()) continue;
                switch (rel.path("type").asString("")) {
                    case "composer", "writer" -> addOnce(composers, name);
                    case "lyricist", "librettist" -> addOnce(lyricists, name);
                    default -> { }
                }
            }
        }
        List<String> genres = names(r.path("genres"), 3);
        List<String> tags = names(r.path("tags"), 6);
        tags.removeIf(t -> genres.stream().anyMatch(g -> g.equalsIgnoreCase(t)));
        return new Details(recordingId, r.path("title").asString(""), credits(r),
                year(r.path("first-release-date").asString("")), genres, tags.subList(0, Math.min(3, tags.size())),
                composers, lyricists);
    }

    // ---- HTTP --------------------------------------------------------------------------

    private JsonNode get(String pathAndQuery) {
        if (!enabled) {
            throw new WebApplicationException("MusicBrainz lookups are switched off", 502);
        }
        String url = baseUrl + pathAndQuery + (pathAndQuery.contains("?") ? "&" : "?") + "fmt=json";
        synchronized (cache) {
            Cached c = cache.get(url);
            if (c != null && System.currentTimeMillis() - c.at() < CACHE_TIME.toMillis()) {
                return c.node();
            }
        }
        JsonNode node = fetch(url);
        synchronized (cache) {
            cache.put(url, new Cached(node, System.currentTimeMillis()));
        }
        return node;
    }

    /** One request at a time, at least minInterval apart; one retry when MusicBrainz says slow down. */
    private synchronized JsonNode fetch(String url) {
        for (int attempt = 0; ; attempt++) {
            waitTurn();
            try {
                HttpRequest request = HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(20))
                        .header("User-Agent", USER_AGENT).header("Accept", "application/json").GET().build();
                HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
                int status = response.statusCode();
                if (status == 503 && attempt == 0) {
                    lastRequest = System.currentTimeMillis() + minInterval; // back off a little more
                    continue;
                }
                if (status == 404) {
                    throw new jakarta.ws.rs.NotFoundException("Not found in MusicBrainz");
                }
                if (status == 503) {
                    throw new WebApplicationException("MusicBrainz is busy, please try again later", 502);
                }
                if (status != 200) {
                    throw new WebApplicationException("MusicBrainz answered " + status, 502);
                }
                return json.readTree(response.body());
            } catch (IOException e) {
                LOG.warnf("MusicBrainz request failed: %s", e.toString());
                throw new WebApplicationException("MusicBrainz is not reachable", 502);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new WebApplicationException("Interrupted", 502);
            } catch (RuntimeException e) {
                if (e instanceof WebApplicationException) throw e;
                throw new WebApplicationException("Unreadable answer from MusicBrainz", 502);
            }
        }
    }

    private void waitTurn() {
        long wait = lastRequest + minInterval - System.currentTimeMillis();
        if (wait > 0) {
            try {
                Thread.sleep(wait);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }
        lastRequest = System.currentTimeMillis();
    }

    // ---- parsing -------------------------------------------------------------------------

    /** A Lucene phrase: quotes and backslashes escaped. */
    static String phrase(String s) {
        return "\"" + s.strip().replace("\\", "\\\\").replace("\"", "\\\"") + "\"";
    }

    static Integer year(String date) {
        Matcher m = YEAR.matcher(date);
        return m.find() ? Integer.valueOf(m.group(1)) : null;
    }

    private static List<String> credits(JsonNode recording) {
        List<String> names = new ArrayList<>();
        for (JsonNode credit : recording.path("artist-credit")) {
            String name = credit.path("name").asString(credit.path("artist").path("name").asString(""));
            if (!name.isBlank()) addOnce(names, name);
        }
        return names;
    }

    /** Names of genres or tags with the most votes first. */
    private static List<String> names(JsonNode list, int max) {
        List<JsonNode> items = new ArrayList<>();
        list.forEach(items::add);
        items.sort((a, b) -> Integer.compare(b.path("count").asInt(0), a.path("count").asInt(0)));
        Set<String> names = new LinkedHashSet<>();
        for (JsonNode n : items) {
            String name = n.path("name").asString("").strip();
            if (!name.isEmpty() && n.path("count").asInt(0) > 0) names.add(name);
            if (names.size() == max) break;
        }
        return new ArrayList<>(names);
    }

    private static void addOnce(List<String> list, String value) {
        if (list.stream().noneMatch(v -> v.equalsIgnoreCase(value))) list.add(value);
    }

    private static UUID uuid(String s) {
        try {
            return UUID.fromString(s);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
