package io.github.patrickpraher.notenbank.service;

import io.github.patrickpraher.notenbank.api.model.FacetValue;
import io.github.patrickpraher.notenbank.api.model.Facets;
import io.github.patrickpraher.notenbank.api.model.Instrument;
import io.github.patrickpraher.notenbank.api.model.PiecePage;
import io.github.patrickpraher.notenbank.api.model.PieceSort;
import io.github.patrickpraher.notenbank.api.model.PieceType;
import io.github.patrickpraher.notenbank.domain.PieceEntity;
import io.github.patrickpraher.notenbank.security.CurrentUser;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Library search: filters, sorting and accent/typo tolerant full-text search on PostgreSQL
 * ({@code unaccent} + full-text prefix matching + {@code pg_trgm} word similarity).
 */
@ApplicationScoped
public class PieceSearch {

    /** Minimum pg_trgm word similarity for a search word to count as a (typo) match. */
    static final double WORD_SIMILARITY = 0.5;
    static final int MAX_TOKENS = 8;

    private static final String VECTOR = "to_tsvector('simple', f_unaccent(p.search_text))";
    /** Text of the pages (text layer or OCR): only whole-word prefixes, trigrams would match OCR noise */
    private static final String PAGE_VECTOR = "to_tsvector('simple', f_unaccent(p.page_text))";

    /** Favourite and last played are the owner's on the piece, everyone else's in piece_user_state */
    private static final String FAVOURITE = "(case when p.owner = :me then p.favourite else coalesce((select st.favourite"
            + " from piece_user_state st where st.user_id = :me and st.piece_id = p.id), false) end)";
    private static final String LAST_PLAYED = "(case when p.owner = :me then p.last_played_at else (select st.last_played_at"
            + " from piece_user_state st where st.user_id = :me and st.piece_id = p.id) end)";

    private final EntityManager em;
    private final CurrentUser user;
    private final Access access;

    public PieceSearch(EntityManager em, CurrentUser user, Access access) {
        this.em = em;
        this.user = user;
        this.access = access;
    }

    public record Criteria(String q, PieceType type, Instrument instrument, String artist, String composer,
                           String genre, String tag, String key, Integer yearFrom, Integer yearTo,
                           Boolean favourite, Boolean played, Boolean shared, PieceSort sort, int page, int size) {
    }

    public PiecePage search(Criteria c) {
        Map<String, Object> params = new HashMap<>();
        params.put("me", user.id());
        // own pieces and those shared with the user (#34)
        StringBuilder where = new StringBuilder(" from piece p where " + Access.READABLE);
        if (c.shared() != null) {
            where.append(c.shared() ? " and p.owner <> :me" : " and p.owner = :me");
        }

        if (c.type() != null) {
            where.append(" and p.type = :type");
            params.put("type", c.type().name());
        }
        if (c.instrument() != null) {
            where.append(" and exists (select 1 from piece_instrument i where i.piece_id = p.id and i.instrument = :instrument)");
            params.put("instrument", c.instrument().name());
        }
        if (notBlank(c.artist())) {
            where.append(credit("ARTIST", "artist"));
            params.put("artist", c.artist().strip());
        }
        if (notBlank(c.composer())) {
            where.append(credit("COMPOSER", "composer"));
            params.put("composer", c.composer().strip());
        }
        if (notBlank(c.genre())) {
            where.append(" and exists (select 1 from piece_genre g where g.piece_id = p.id and lower(g.name) = lower(:genre))");
            params.put("genre", c.genre().strip());
        }
        if (notBlank(c.tag())) {
            where.append(" and exists (select 1 from piece_tag t where t.piece_id = p.id and lower(t.name) = lower(:tag))");
            params.put("tag", c.tag().strip());
        }
        if (notBlank(c.key())) {
            where.append(" and p.musical_key = :key");
            params.put("key", c.key().strip());
        }
        if (c.yearFrom() != null) {
            where.append(" and p.release_year >= :yearFrom");
            params.put("yearFrom", c.yearFrom());
        }
        if (c.yearTo() != null) {
            where.append(" and p.release_year <= :yearTo");
            params.put("yearTo", c.yearTo());
        }

        if (Boolean.TRUE.equals(c.favourite())) {
            where.append(" and ").append(FAVOURITE);
        }
        if (Boolean.TRUE.equals(c.played())) {
            where.append(" and ").append(LAST_PLAYED).append(" is not null");
        }

        List<String> tokens = tokenize(c.q());
        String rank = "0";
        if (!tokens.isEmpty()) {
            List<String> rankParts = new ArrayList<>();
            for (int i = 0; i < tokens.size(); i++) {
                String t = "t" + i;
                params.put(t, tokens.get(i));
                // every word must match: as prefix in the full-text vector or, for words of 3+ letters, by trigram similarity
                String query = " @@ to_tsquery('simple', quote_literal(f_unaccent(:" + t + ")) || ':*')";
                String prefix = VECTOR + query;
                String onPage = PAGE_VECTOR + query;
                String similar = "word_similarity(f_unaccent(:" + t + "), f_unaccent(p.search_text))";
                where.append(" and (").append(prefix).append(" or ").append(onPage);
                if (tokens.get(i).length() >= 3) {
                    where.append(" or ").append(similar).append(" >= ").append(WORD_SIMILARITY);
                }
                where.append(")");
                rankParts.add("(case when " + prefix + " then 1 when " + onPage + " then 0.5 else 0 end + " + similar + ")");
            }
            // matches in the title count double
            params.put("q", String.join(" ", tokens));
            rank = String.join(" + ", rankParts)
                    + " + word_similarity(f_unaccent(:q), f_unaccent(lower(p.title)))";
        }

        PieceSort sort = c.sort() != null ? c.sort() : (tokens.isEmpty() ? PieceSort.TITLE : PieceSort.RELEVANCE);
        String order = switch (sort) {
            case TITLE -> "lower(p.title), p.id";
            case ARTIST -> creditSort("ARTIST") + " nulls last, lower(p.title), p.id";
            case COMPOSER -> creditSort("COMPOSER") + " nulls last, lower(p.title), p.id";
            case YEAR -> "p.release_year nulls last, lower(p.title), p.id";
            case CREATED -> "p.created_at desc, p.id";
            case LAST_PLAYED -> LAST_PLAYED + " desc nulls last, lower(p.title), p.id";
            case RELEVANCE -> "(" + rank + ") desc, lower(p.title), p.id";
        };

        Query count = em.createNativeQuery("select count(*)" + where);
        params.forEach((k, v) -> { if (!k.equals("q")) count.setParameter(k, v); });
        long total = ((Number) count.getSingleResult()).longValue();

        Query select = em.createNativeQuery("select p.id" + where + " order by " + order, UUID.class);
        params.forEach((k, v) -> { if (!k.equals("q") || sort == PieceSort.RELEVANCE) select.setParameter(k, v); });
        select.setFirstResult(c.page() * c.size());
        select.setMaxResults(c.size());
        @SuppressWarnings("unchecked")
        List<UUID> ids = select.getResultList();

        Map<UUID, PieceEntity> byId = ids.isEmpty() ? Map.of()
                : PieceEntity.<PieceEntity>list("id in ?1", ids).stream()
                .collect(Collectors.toMap(e -> e.id, Function.identity()));

        PiecePage page = new PiecePage();
        page.setItems(access.decorate(ids.stream().map(byId::get).map(PieceMapper::toSummary).toList()));
        page.setPage(c.page());
        page.setSize(c.size());
        page.setTotalItems(total);
        return page;
    }

    public Facets facets() {
        Facets f = new Facets();
        f.setTypes(facet("select p.type, count(*) from piece p where " + Access.READABLE + " group by 1 order by 2 desc, 1"));
        f.setInstruments(facet("select i.instrument, count(distinct p.id) from piece p join piece_instrument i on i.piece_id = p.id"
                + " where " + Access.READABLE + " group by 1 order by 2 desc, 1"));
        f.setArtists(personFacet("ARTIST"));
        f.setComposers(personFacet("COMPOSER"));
        f.setGenres(facet("select min(g.name), count(distinct p.id) from piece p join piece_genre g on g.piece_id = p.id"
                + " where " + Access.READABLE + " group by lower(g.name) order by 2 desc, 1"));
        f.setTags(facet("select min(t.name), count(distinct p.id) from piece p join piece_tag t on t.piece_id = p.id"
                + " where " + Access.READABLE + " group by lower(t.name) order by 2 desc, 1"));
        f.setKeys(facet("select p.musical_key, count(*) from piece p where " + Access.READABLE + " and p.musical_key is not null"
                + " group by 1 order by 2 desc, 1"));
        f.setYears(facet("select cast(p.release_year as varchar), count(*) from piece p where " + Access.READABLE + ""
                + " and p.release_year is not null group by p.release_year order by p.release_year"));
        return f;
    }

    private List<FacetValue> personFacet(String role) {
        return facet("select pe.name, count(distinct p.id) from piece p join piece_credit c on c.piece_id = p.id"
                + " join person pe on pe.id = c.person_id where " + Access.READABLE + " and c.role = '" + role + "'"
                + " group by pe.name order by 2 desc, 1");
    }

    private List<FacetValue> facet(String sql) {
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery(sql).setParameter("me", user.id()).getResultList();
        return rows.stream().map(r -> {
            FacetValue v = new FacetValue();
            v.setValue(String.valueOf(r[0]));
            v.setCount(((Number) r[1]).longValue());
            return v;
        }).toList();
    }

    /** Splits a query into lower-case words (letters and digits), at most {@link #MAX_TOKENS}. */
    static List<String> tokenize(String q) {
        if (q == null || q.isBlank()) {
            return List.of();
        }
        LinkedHashMap<String, Boolean> tokens = new LinkedHashMap<>();
        for (String t : q.toLowerCase().split("[^\\p{L}\\p{N}]+")) {
            if (!t.isEmpty()) tokens.put(t, true);
        }
        return tokens.keySet().stream().limit(MAX_TOKENS).toList();
    }

    private static String credit(String role, String param) {
        return " and exists (select 1 from piece_credit c join person pe on pe.id = c.person_id"
                + " where c.piece_id = p.id and c.role = '" + role + "' and lower(pe.name) = lower(:" + param + "))";
    }

    private static String creditSort(String role) {
        return "(select lower(pe.name) from piece_credit c join person pe on pe.id = c.person_id"
                + " where c.piece_id = p.id and c.role = '" + role + "' order by c.position limit 1)";
    }

    private static boolean notBlank(String s) {
        return s != null && !s.isBlank();
    }
}
