package io.github.patrickpraher.notenbank.web;

import io.github.patrickpraher.notenbank.api.ChordSheetsApi;
import io.github.patrickpraher.notenbank.api.model.ChordSheet;
import io.github.patrickpraher.notenbank.api.model.ChordSheetInput;
import io.github.patrickpraher.notenbank.api.model.SetChordSheetTuningRequest;
import io.github.patrickpraher.notenbank.api.model.Tuning;
import io.github.patrickpraher.notenbank.domain.ChordSheetEntity;
import io.github.patrickpraher.notenbank.domain.PieceEntity;
import io.github.patrickpraher.notenbank.service.JobService;
import io.github.patrickpraher.notenbank.service.PieceService;
import jakarta.transaction.Transactional;
import jakarta.ws.rs.NotFoundException;

import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;

public class ChordSheetsResource implements ChordSheetsApi {

    private final PieceService pieces;
    private final JobService jobs;

    public ChordSheetsResource(PieceService pieces, JobService jobs) {
        this.pieces = pieces;
        this.jobs = jobs;
    }

    @Override
    @Transactional
    public ChordSheet getChordSheet(UUID pieceId) {
        PieceEntity piece = pieces.get(pieceId);
        if (piece.chordSheet == null) {
            throw new NotFoundException("Piece " + pieceId + " has no chord sheet");
        }
        return toApi(piece.chordSheet);
    }

    @Override
    @Transactional
    public ChordSheet saveChordSheet(UUID pieceId, ChordSheetInput input) {
        PieceEntity piece = pieces.editable(pieceId);
        ChordSheetEntity sheet = piece.chordSheet;
        if (sheet == null) {
            sheet = new ChordSheetEntity();
            sheet.piece = piece;
            piece.chordSheet = sheet;
        }
        sheet.source = input.getSource().replace("\r\n", "\n");
        sheet.updatedAt = Instant.now();
        piece.touch(); // lyrics go into the search text
        sheet.persist();
        jobs.extractMetadataNow(piece); // {title}, {artist}, {key} … as suggestions
        return toApi(sheet);
    }

    @Override
    @Transactional
    public ChordSheet setChordSheetTuning(UUID pieceId, SetChordSheetTuningRequest request) {
        PieceEntity piece = pieces.editable(pieceId);
        if (piece.chordSheet == null) {
            throw new NotFoundException("Piece " + pieceId + " has no chord sheet");
        }
        piece.chordSheet.tuning = request.getTuning().toString();
        return toApi(piece.chordSheet);
    }

    private static ChordSheet toApi(ChordSheetEntity e) {
        return new ChordSheet().source(e.source).tuning(Tuning.fromValue(e.tuning))
                .updatedAt(e.updatedAt.atOffset(ZoneOffset.UTC));
    }
}
