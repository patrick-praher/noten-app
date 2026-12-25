package io.github.patrickpraher.notenbank.web;

import io.github.patrickpraher.notenbank.api.PiecesApi;
import io.github.patrickpraher.notenbank.api.model.BulkUpdate;
import io.github.patrickpraher.notenbank.api.model.BulkUpdateResult;
import io.github.patrickpraher.notenbank.api.model.Instrument;
import io.github.patrickpraher.notenbank.api.model.Piece;
import io.github.patrickpraher.notenbank.api.model.PieceInput;
import io.github.patrickpraher.notenbank.api.model.PiecePage;
import io.github.patrickpraher.notenbank.api.model.PieceSort;
import io.github.patrickpraher.notenbank.api.model.PieceType;
import io.github.patrickpraher.notenbank.service.PieceSearch;
import io.github.patrickpraher.notenbank.service.PieceService;
import jakarta.ws.rs.BadRequestException;

import java.util.UUID;

public class PiecesResource implements PiecesApi {

    private final PieceService pieces;
    private final PieceSearch search;

    public PiecesResource(PieceService pieces, PieceSearch search) {
        this.pieces = pieces;
        this.search = search;
    }

    @Override
    public PiecePage listPieces(String q, PieceType type, Instrument instrument, String artist, String composer,
                                String genre, String tag, String key, Integer yearFrom, Integer yearTo,
                                Boolean favourite, Boolean played, Boolean shared, PieceSort sort, Integer page, Integer size) {
        return search.search(new PieceSearch.Criteria(q, type, instrument, artist, composer, genre, tag, key,
                yearFrom, yearTo, favourite, played, shared, sort, page == null ? 0 : page, size == null ? 50 : size));
    }

    @Override
    public void addFavourite(UUID pieceId) {
        pieces.setFavourite(pieceId, true);
    }

    @Override
    public void removeFavourite(UUID pieceId) {
        pieces.setFavourite(pieceId, false);
    }

    @Override
    public void recordPlayed(UUID pieceId) {
        pieces.played(pieceId);
    }

    @Override
    public BulkUpdateResult bulkUpdatePieces(BulkUpdate bulkUpdate) {
        return new BulkUpdateResult().updated(pieces.bulkUpdate(bulkUpdate));
    }

    @Override
    public Piece createPiece(PieceInput pieceInput) {
        return pieces.create(pieceInput);
    }

    @Override
    public Piece getPiece(UUID pieceId) {
        return pieces.find(pieceId);
    }

    @Override
    public Piece updatePiece(UUID pieceId, String ifMatch, PieceInput pieceInput) {
        return pieces.update(pieceId, parseVersion(ifMatch), pieceInput);
    }

    @Override
    public void deletePiece(UUID pieceId) {
        pieces.delete(pieceId);
    }

    /** Accepts {@code "3"}, {@code W/"3"} or {@code 3}. */
    static long parseVersion(String ifMatch) {
        if (ifMatch == null || ifMatch.isBlank()) {
            throw new BadRequestException("If-Match header with the piece version is required");
        }
        String v = ifMatch.strip();
        if (v.startsWith("W/")) v = v.substring(2);
        v = v.replace("\"", "");
        try {
            return Long.parseLong(v);
        } catch (NumberFormatException e) {
            throw new BadRequestException("If-Match must contain the piece version, e.g. \"3\"");
        }
    }
}
