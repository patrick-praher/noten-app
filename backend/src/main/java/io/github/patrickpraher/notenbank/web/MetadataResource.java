package io.github.patrickpraher.notenbank.web;

import io.github.patrickpraher.notenbank.api.MetadataApi;
import io.github.patrickpraher.notenbank.api.model.Job;
import io.github.patrickpraher.notenbank.api.model.MetadataSuggestion;
import io.github.patrickpraher.notenbank.api.model.Piece;
import io.github.patrickpraher.notenbank.service.JobService;
import io.github.patrickpraher.notenbank.service.MetadataService;
import io.github.patrickpraher.notenbank.service.PieceService;
import jakarta.transaction.Transactional;

import java.util.List;
import java.util.UUID;

public class MetadataResource implements MetadataApi {

    private final MetadataService metadata;
    private final JobService jobs;
    private final PieceService pieces;

    public MetadataResource(MetadataService metadata, JobService jobs, PieceService pieces) {
        this.metadata = metadata;
        this.jobs = jobs;
        this.pieces = pieces;
    }

    @Override
    public List<MetadataSuggestion> listMetadataSuggestions(UUID pieceId) {
        return metadata.list(pieceId);
    }

    @Override
    public Piece acceptMetadataSuggestion(UUID pieceId, UUID suggestionId) {
        return metadata.accept(pieceId, suggestionId);
    }

    @Override
    public void rejectMetadataSuggestion(UUID pieceId, UUID suggestionId) {
        metadata.reject(pieceId, suggestionId);
    }

    @Override
    @Transactional
    public Job extractMetadata(UUID pieceId) {
        return JobService.toApi(jobs.extractMetadata(pieces.get(pieceId)));
    }
}
