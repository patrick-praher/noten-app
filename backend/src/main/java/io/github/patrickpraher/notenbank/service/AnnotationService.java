package io.github.patrickpraher.notenbank.service;

import io.github.patrickpraher.notenbank.api.model.Annotation;
import io.github.patrickpraher.notenbank.api.model.AnnotationKind;
import io.github.patrickpraher.notenbank.api.model.AnnotationLayer;
import io.github.patrickpraher.notenbank.api.model.AnnotationPage;
import io.github.patrickpraher.notenbank.api.model.Annotations;
import io.github.patrickpraher.notenbank.domain.AnnotationLayersEntity;
import io.github.patrickpraher.notenbank.domain.AnnotationPageEntity;
import io.github.patrickpraher.notenbank.security.CurrentUser;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.transaction.Transactional;
import jakarta.ws.rs.BadRequestException;
import tools.jackson.core.JacksonException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/** Drawings on sheet pages (#19), per user and piece. Last write wins, page by page. */
@ApplicationScoped
public class AnnotationService {

    private static final TypeReference<List<Annotation>> ITEMS = new TypeReference<>() { };
    private static final TypeReference<List<AnnotationLayer>> LAYERS = new TypeReference<>() { };

    private final CurrentUser user;
    private final PieceService pieces;
    private final ObjectMapper json;

    public AnnotationService(CurrentUser user, PieceService pieces, ObjectMapper json) {
        this.user = user;
        this.pieces = pieces;
        this.json = json.rebuild().disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES).build();
    }

    @Transactional
    public Annotations forPiece(UUID pieceId) {
        pieces.get(pieceId); // 404 unless it is the user's piece
        List<AnnotationLayer> layers = AnnotationLayersEntity.find(user.id(), pieceId)
                .map(e -> read(e.layers, LAYERS)).orElseGet(List::of);
        List<AnnotationPage> pages = AnnotationPageEntity.forPiece(user.id(), pieceId).stream().map(this::toApi).toList();
        return new Annotations().layers(new ArrayList<>(layers)).pages(new ArrayList<>(pages));
    }

    @Transactional
    public List<AnnotationLayer> saveLayers(UUID pieceId, List<AnnotationLayer> layers) {
        pieces.get(pieceId);
        Set<String> ids = new HashSet<>();
        for (AnnotationLayer l : layers) {
            if (!ids.add(l.getId())) throw new BadRequestException("Duplicate layer id " + l.getId());
        }
        AnnotationLayersEntity e = AnnotationLayersEntity.find(user.id(), pieceId).orElseGet(() -> {
            AnnotationLayersEntity n = new AnnotationLayersEntity();
            n.owner = user.id();
            n.pieceId = pieceId;
            return n;
        });
        e.layers = json.writeValueAsString(layers);
        e.updatedAt = Instant.now();
        e.persist();
        // drawings on layers that are gone go with them
        for (AnnotationPageEntity p : AnnotationPageEntity.forPiece(user.id(), pieceId)) {
            List<Annotation> items = read(p.items, ITEMS);
            List<Annotation> kept = items.stream().filter(a -> ids.contains(a.getLayer())).toList();
            if (kept.isEmpty()) {
                p.delete();
            } else if (kept.size() != items.size()) {
                p.items = json.writeValueAsString(kept);
                p.updatedAt = e.updatedAt;
            }
        }
        return layers;
    }

    @Transactional
    public AnnotationPage savePage(UUID pieceId, int page, AnnotationPage in) {
        pieces.get(pieceId);
        if (in.getPage() != null && in.getPage() != page) throw new BadRequestException("page does not match the path");
        for (Annotation a : in.getItems()) validate(a);
        var existing = AnnotationPageEntity.find(user.id(), pieceId, page);
        Instant now = Instant.now();
        if (in.getItems().isEmpty()) {
            existing.ifPresent(AnnotationPageEntity::delete);
            return new AnnotationPage().page(page).items(new ArrayList<>()).updatedAt(now.atOffset(ZoneOffset.UTC));
        }
        AnnotationPageEntity e = existing.orElseGet(() -> {
            AnnotationPageEntity n = new AnnotationPageEntity();
            n.owner = user.id();
            n.pieceId = pieceId;
            n.page = page;
            return n;
        });
        e.items = json.writeValueAsString(in.getItems());
        e.updatedAt = now;
        e.persist();
        return toApi(e);
    }

    /** What the schema cannot say: which fields a kind needs. */
    private static void validate(Annotation a) {
        AnnotationKind kind = a.getKind();
        if (kind == AnnotationKind.PEN || kind == AnnotationKind.HIGHLIGHTER) {
            int stride = kind == AnnotationKind.PEN ? 3 : 2;
            if (a.getPoints() == null || a.getPoints().size() < stride || a.getPoints().size() % stride != 0) {
                throw new BadRequestException(kind + " needs points in groups of " + stride);
            }
        } else if (a.getX() == null || a.getY() == null || a.getText() == null || a.getText().isBlank()) {
            throw new BadRequestException(kind + " needs x, y and text");
        }
    }

    private AnnotationPage toApi(AnnotationPageEntity e) {
        return new AnnotationPage().page(e.page).items(new ArrayList<>(read(e.items, ITEMS)))
                .updatedAt(e.updatedAt.atOffset(ZoneOffset.UTC));
    }

    private <T> List<T> read(String value, TypeReference<List<T>> type) {
        try {
            return json.readValue(value, type);
        } catch (JacksonException ex) {
            return List.of(); // unreadable: as if there were none
        }
    }
}
