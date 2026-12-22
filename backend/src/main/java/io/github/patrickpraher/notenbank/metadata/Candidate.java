package io.github.patrickpraher.notenbank.metadata;

import io.github.patrickpraher.notenbank.api.model.MetadataField;
import io.github.patrickpraher.notenbank.api.model.SuggestionSource;

/** One value an extractor found for a field, with how sure it is (0–1). */
public record Candidate(MetadataField field, String value, double confidence, SuggestionSource source) {
}
