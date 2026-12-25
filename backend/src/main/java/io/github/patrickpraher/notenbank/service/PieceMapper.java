package io.github.patrickpraher.notenbank.service;

import io.github.patrickpraher.notenbank.api.model.Piece;
import io.github.patrickpraher.notenbank.api.model.PieceInput;
import io.github.patrickpraher.notenbank.api.model.PieceSummary;
import io.github.patrickpraher.notenbank.api.model.PieceType;
import io.github.patrickpraher.notenbank.api.model.SheetFile;
import io.github.patrickpraher.notenbank.domain.CreditRole;
import io.github.patrickpraher.notenbank.domain.PieceEntity;
import io.github.patrickpraher.notenbank.domain.SheetFileEntity;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;

/** Maps between JPA entities and the generated API models. */
public final class PieceMapper {

    private PieceMapper() {
    }

    public static void apply(PieceInput in, PieceEntity e) {
        e.type = in.getType() != null ? in.getType() : (e.type != null ? e.type : PieceType.SHEET);
        e.title = in.getTitle().strip();
        e.subtitle = blankToNull(in.getSubtitle());
        e.setNames(CreditRole.ARTIST, in.getArtists());
        e.setNames(CreditRole.COMPOSER, in.getComposers());
        e.setNames(CreditRole.ARRANGER, in.getArrangers());
        e.setNames(CreditRole.LYRICIST, in.getLyricists());
        e.year = in.getYear();
        replace(e.genres, PieceEntity.cleanList(in.getGenres()));
        replace(e.tags, PieceEntity.cleanList(in.getTags()));
        replace(e.instruments, in.getInstruments() == null ? new ArrayList<>()
                : in.getInstruments().stream().distinct().toList());
        e.key = blankToNull(in.getKey());
        e.tempo = in.getTempo();
        e.timeSignature = blankToNull(in.getTimeSignature());
        e.difficulty = in.getDifficulty();
        e.language = blankToNull(in.getLanguage());
        e.source = blankToNull(in.getSource());
        e.notes = blankToNull(in.getNotes());
        e.rating = in.getRating();
    }

    public static Piece toApi(PieceEntity e) {
        Piece p = new Piece();
        p.setId(e.id);
        p.setVersion(e.version);
        p.setType(e.type);
        p.setTitle(e.title);
        p.setSubtitle(e.subtitle);
        p.setArtists(e.names(CreditRole.ARTIST));
        p.setComposers(e.names(CreditRole.COMPOSER));
        p.setArrangers(e.names(CreditRole.ARRANGER));
        p.setLyricists(e.names(CreditRole.LYRICIST));
        p.setYear(e.year);
        p.setGenres(new ArrayList<>(e.genres));
        p.setTags(new ArrayList<>(e.tags));
        p.setInstruments(new ArrayList<>(e.instruments));
        p.setKey(e.key);
        p.setTempo(e.tempo);
        p.setTimeSignature(e.timeSignature);
        p.setDifficulty(e.difficulty);
        p.setLanguage(e.language);
        p.setSource(e.source);
        p.setNotes(e.notes);
        p.setRating(e.rating);
        p.setFiles(e.files.stream().map(PieceMapper::toApi).toList());
        p.setCreatedAt(odt(e.createdAt));
        p.setUpdatedAt(odt(e.updatedAt));
        p.setLastPlayedAt(odt(e.lastPlayedAt));
        p.setFavourite(e.favourite);
        p.setMusicBrainzId(e.musicBrainzId);
        return p;
    }

    public static PieceSummary toSummary(PieceEntity e) {
        PieceSummary s = new PieceSummary();
        s.setId(e.id);
        s.setType(e.type);
        s.setTitle(e.title);
        s.setSubtitle(e.subtitle);
        s.setArtists(e.names(CreditRole.ARTIST));
        s.setComposers(e.names(CreditRole.COMPOSER));
        s.setYear(e.year);
        s.setGenres(new ArrayList<>(e.genres));
        s.setInstruments(new ArrayList<>(e.instruments));
        s.setKey(e.key);
        if (!e.files.isEmpty()) {
            s.setFirstFileId(e.files.getFirst().id);
        }
        s.setFavourite(e.favourite);
        s.setLastPlayedAt(odt(e.lastPlayedAt));
        return s;
    }

    public static SheetFile toApi(SheetFileEntity f) {
        SheetFile s = new SheetFile();
        s.setId(f.id);
        s.setFilename(f.filename);
        s.setMimeType(f.mimeType);
        s.setSize(f.size);
        s.setSha256(f.sha256);
        s.setPageCount(f.pageCount);
        s.setFirstPage(f.firstPage);
        s.setLastPage(f.lastPage);
        return s;
    }

    private static <T> void replace(java.util.List<T> target, java.util.List<T> values) {
        target.clear();
        target.addAll(values);
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }

    private static OffsetDateTime odt(Instant i) {
        return i == null ? null : i.atOffset(ZoneOffset.UTC);
    }
}
