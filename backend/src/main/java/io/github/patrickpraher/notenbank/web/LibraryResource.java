package io.github.patrickpraher.notenbank.web;

import io.github.patrickpraher.notenbank.api.model.LibraryExport;
import io.github.patrickpraher.notenbank.api.model.LibraryImportResult;
import io.github.patrickpraher.notenbank.service.LibraryService;
import jakarta.ws.rs.BadRequestException;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.StreamingOutput;
import org.jboss.resteasy.reactive.RestForm;
import org.jboss.resteasy.reactive.multipart.FileUpload;

import java.io.IOException;
import java.time.LocalDate;

/**
 * Library backup (#29) – hand-written for the ZIP stream and the multipart upload.
 * Contract: {@code api/openapi.yaml}, operations exportLibrary, getLibraryManifest, importLibrary.
 */
@Path("/library")
public class LibraryResource {

    private final LibraryService library;

    public LibraryResource(LibraryService library) {
        this.library = library;
    }

    @GET
    @Path("/export")
    @Produces("application/zip")
    public Response exportLibrary() {
        LibraryService.Export export = library.export(); // read in one transaction, then stream the files
        StreamingOutput body = out -> library.writeZip(export, out);
        return Response.ok(body, "application/zip")
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"notenbank-" + LocalDate.now() + ".zip\"")
                .build();
    }

    @GET
    @Path("/manifest")
    @Produces(MediaType.APPLICATION_JSON)
    public LibraryExport getLibraryManifest() {
        return library.export().manifest();
    }

    @POST
    @Path("/import")
    @Consumes(MediaType.MULTIPART_FORM_DATA)
    @Produces(MediaType.APPLICATION_JSON)
    public LibraryImportResult importLibrary(@RestForm("file") FileUpload file) throws IOException {
        if (file == null) throw new BadRequestException("No file uploaded (form field 'file')");
        return library.importZip(file.uploadedFile());
    }
}
