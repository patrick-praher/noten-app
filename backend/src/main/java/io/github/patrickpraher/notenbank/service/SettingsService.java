package io.github.patrickpraher.notenbank.service;

import io.github.patrickpraher.notenbank.api.model.Bookmark;
import io.github.patrickpraher.notenbank.api.model.Crop;
import io.github.patrickpraher.notenbank.api.model.DisplayMode;
import io.github.patrickpraher.notenbank.api.model.LinkPoint;
import io.github.patrickpraher.notenbank.api.model.PageRotation;
import io.github.patrickpraher.notenbank.api.model.PieceSettings;
import io.github.patrickpraher.notenbank.api.model.UserPreferences;
import io.github.patrickpraher.notenbank.domain.PieceSettingsEntity;
import io.github.patrickpraher.notenbank.domain.UserPreferencesEntity;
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
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;

/** View settings per user and piece, and per-user defaults. Last write wins. */
@ApplicationScoped
public class SettingsService {

    private final CurrentUser user;
    private final PieceService pieces;
    private final ObjectMapper json;

    public SettingsService(CurrentUser user, PieceService pieces, ObjectMapper json) {
        this.user = user;
        this.pieces = pieces;
        this.json = json.rebuild().disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES).build();
    }

    @Transactional
    public PieceSettings forPiece(UUID pieceId) {
        pieces.get(pieceId); // 404 unless it is the user's piece
        return PieceSettingsEntity.find(user.id(), pieceId).map(this::toApi).orElseGet(PieceSettings::new);
    }

    @Transactional
    public PieceSettings saveForPiece(UUID pieceId, PieceSettings in) {
        pieces.get(pieceId);
        PieceSettingsEntity e = PieceSettingsEntity.find(user.id(), pieceId).orElseGet(() -> {
            PieceSettingsEntity n = new PieceSettingsEntity();
            n.owner = user.id();
            n.pieceId = pieceId;
            return n;
        });
        e.transpose = in.getTranspose();
        e.capo = in.getCapo();
        e.accidentals = in.getAccidentals() == null ? null : in.getAccidentals().value();
        e.strum = in.getStrum() == null ? null : in.getStrum().strip();
        e.lastPage = in.getLastPage();
        e.displayMode = in.getDisplayMode() == null ? null : in.getDisplayMode().toString();
        e.fontSize = in.getFontSize();
        e.scrollDuration = in.getScrollDuration();
        e.halfPage = in.getHalfPage();
        e.simplify = in.getSimplify();
        Crop crop = in.getCrop();
        e.cropTop = crop == null ? null : crop.getTop();
        e.cropRight = crop == null ? null : crop.getRight();
        e.cropBottom = crop == null ? null : crop.getBottom();
        e.cropLeft = crop == null ? null : crop.getLeft();
        e.bookmarks = toJson(in.getBookmarks());
        e.links = toJson(in.getLinks());
        e.rotations = toJson(rotations(in.getRotations()));
        e.brightness = in.getBrightness();
        e.contrast = in.getContrast();
        e.updatedAt = Instant.now();
        e.persist();
        return toApi(e);
    }

    @Transactional
    public UserPreferences preferences() {
        UserPreferencesEntity e = UserPreferencesEntity.findById(user.id());
        return e == null ? new UserPreferences() : toApi(e);
    }

    @Transactional
    public UserPreferences savePreferences(UserPreferences in) {
        UserPreferencesEntity e = UserPreferencesEntity.findById(user.id());
        if (e == null) {
            e = new UserPreferencesEntity();
            e.owner = user.id();
        }
        e.displayMode = in.getDisplayMode() == null ? null : in.getDisplayMode().toString();
        e.autoFullscreen = in.getAutoFullscreen();
        e.chordFontSize = in.getChordFontSize();
        e.chordColumns = in.getChordColumns();
        e.diagrams = in.getDiagrams() == null ? null : in.getDiagrams().value();
        e.largeDiagrams = in.getLargeDiagrams();
        e.nightMode = in.getNightMode();
        e.leftHanded = in.getLeftHanded();
        e.easyF = in.getEasyF();
        e.updatedAt = Instant.now();
        e.persist();
        return toApi(e);
    }

    PieceSettings toApi(PieceSettingsEntity e) {
        return new PieceSettings()
                .transpose(e.transpose).capo(e.capo)
                .accidentals(e.accidentals == null ? null : PieceSettings.AccidentalsEnum.fromValue(e.accidentals))
                .strum(e.strum).lastPage(e.lastPage)
                .displayMode(e.displayMode == null ? null : DisplayMode.fromValue(e.displayMode))
                .fontSize(e.fontSize)
                .scrollDuration(e.scrollDuration)
                .halfPage(e.halfPage)
                .simplify(e.simplify)
                .crop(e.cropTop == null ? null
                        : new Crop().top(e.cropTop).right(e.cropRight).bottom(e.cropBottom).left(e.cropLeft))
                .bookmarks(fromJson(e.bookmarks, new TypeReference<List<Bookmark>>() { }))
                .links(fromJson(e.links, new TypeReference<List<LinkPoint>>() { }))
                .rotations(fromJson(e.rotations, new TypeReference<List<PageRotation>>() { }))
                .brightness(e.brightness).contrast(e.contrast)
                .updatedAt(e.updatedAt.atOffset(ZoneOffset.UTC));
    }

    static UserPreferences toApi(UserPreferencesEntity e) {
        return new UserPreferences()
                .displayMode(e.displayMode == null ? null : DisplayMode.fromValue(e.displayMode))
                .autoFullscreen(e.autoFullscreen).chordFontSize(e.chordFontSize).chordColumns(e.chordColumns)
                .diagrams(e.diagrams == null ? null : UserPreferences.DiagramsEnum.fromValue(e.diagrams))
                .largeDiagrams(e.largeDiagrams)
                .nightMode(e.nightMode)
                .leftHanded(e.leftHanded)
                .easyF(e.easyF)
                .updatedAt(e.updatedAt.atOffset(ZoneOffset.UTC));
    }

    /** One entry per page (the last one wins), sorted by page. */
    static List<PageRotation> rotations(List<PageRotation> in) {
        if (in == null) {
            return null;
        }
        Map<Integer, PageRotation> byPage = new TreeMap<>();
        for (PageRotation r : in) {
            if (r.getAngle() % 90 != 0) {
                throw new BadRequestException("Pages turn by 90, 180 or 270 degrees, not " + r.getAngle());
            }
            byPage.put(r.getPage(), r);
        }
        return new ArrayList<>(byPage.values());
    }

    /** Empty lists are not stored: missing means none. */
    private String toJson(List<?> list) {
        return list == null || list.isEmpty() ? null : json.writeValueAsString(list);
    }

    private <T> List<T> fromJson(String value, TypeReference<List<T>> type) {
        if (value == null) return null;
        try {
            return json.readValue(value, type);
        } catch (JacksonException ex) {
            return null; // unreadable: as if there were none
        }
    }
}
