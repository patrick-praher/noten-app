package io.github.patrickpraher.notenbank.web;

import io.github.patrickpraher.notenbank.api.model.ImportResult;
import io.github.patrickpraher.notenbank.service.ImportService;
import jakarta.ws.rs.BadRequestException;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import org.jboss.resteasy.reactive.RestForm;
import org.jboss.resteasy.reactive.multipart.FileUpload;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

/**
 * {@code POST /pieces/import} – hand-written because the generator cannot express
 * Quarkus' streaming multipart types. Contract: {@code api/openapi.yaml}, operation importFiles.
 */
@Path("/pieces/import")
public class ImportResource {

    private final ImportService importService;

    public ImportResource(ImportService importService) {
        this.importService = importService;
    }

    @POST
    @Consumes(MediaType.MULTIPART_FORM_DATA)
    @Produces(MediaType.APPLICATION_JSON)
    public ImportResult importFiles(@RestForm("files") List<FileUpload> files) throws IOException {
        if (files == null || files.isEmpty()) {
            throw new BadRequestException("No files uploaded (form field 'files')");
        }
        List<io.github.patrickpraher.notenbank.api.model.ImportItem> items = new ArrayList<>();
        for (FileUpload f : files) {
            items.add(importService.importFile(f.uploadedFile(), f.fileName()));
        }
        ImportResult result = new ImportResult();
        result.setItems(items);
        return result;
    }
}
