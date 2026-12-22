package io.github.patrickpraher.notenbank.metadata;

import java.io.IOException;
import java.util.List;

/**
 * One source of metadata suggestions (FR-11). Implementations are CDI beans and are all asked
 * for every piece; each returns nothing when its source is missing from the input.
 */
public interface MetadataExtractor {

    List<Candidate> extract(ExtractionInput input) throws IOException;
}
