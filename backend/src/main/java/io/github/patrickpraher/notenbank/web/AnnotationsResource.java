package io.github.patrickpraher.notenbank.web;

import io.github.patrickpraher.notenbank.api.AnnotationsApi;
import io.github.patrickpraher.notenbank.api.model.AnnotationLayer;
import io.github.patrickpraher.notenbank.api.model.AnnotationPage;
import io.github.patrickpraher.notenbank.api.model.Annotations;
import io.github.patrickpraher.notenbank.service.AnnotationService;

import java.util.List;
import java.util.UUID;

public class AnnotationsResource implements AnnotationsApi {

    private final AnnotationService annotations;

    public AnnotationsResource(AnnotationService annotations) {
        this.annotations = annotations;
    }

    @Override
    public Annotations getAnnotations(UUID pieceId) {
        return annotations.forPiece(pieceId);
    }

    @Override
    public List<AnnotationLayer> saveAnnotationLayers(UUID pieceId, List<AnnotationLayer> annotationLayer) {
        return annotations.saveLayers(pieceId, annotationLayer);
    }

    @Override
    public AnnotationPage saveAnnotationPage(UUID pieceId, Integer page, AnnotationPage annotationPage) {
        return annotations.savePage(pieceId, page, annotationPage);
    }
}
