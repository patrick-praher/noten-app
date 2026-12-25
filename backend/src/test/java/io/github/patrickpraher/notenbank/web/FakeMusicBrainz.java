package io.github.patrickpraher.notenbank.web;

import jakarta.ws.rs.GET;
import jakarta.ws.rs.HeaderParam;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;

import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

/** Stands in for musicbrainz.org/ws/2 in tests (invented data). */
@Path("/test-musicbrainz")
@Produces(MediaType.APPLICATION_JSON)
public class FakeMusicBrainz {

    static final String RECORDING = "0b9a3d62-6c0e-4a4d-9d7a-0f0e1d2c3b4a";
    static final String WORK = "7c1f9a20-1111-4c3b-8d9e-aaaaaaaaaaaa";
    static final List<String> REQUESTS = new CopyOnWriteArrayList<>();
    static volatile String userAgent;

    @GET
    @Path("/recording")
    public String search(@QueryParam("query") String query, @HeaderParam("User-Agent") String agent) {
        REQUESTS.add("search " + query);
        userAgent = agent;
        if (query.contains("Nothing")) {
            return "{\"recordings\":[]}";
        }
        return """
                {"count":3,"recordings":[
                  {"id":"22222222-2222-3333-4444-555555555555","score":100,"title":"Abendlicht","first-release-date":"2003-01-01",
                   "artist-credit":[{"name":"Greta Hoffmann"}],"releases":[{"id":"r2","title":"Best of"}]},
                  {"id":"%s","score":100,"title":"Abendlicht","length":201000,"first-release-date":"1987-05-04",
                   "artist-credit":[{"name":"Greta Hoffmann","artist":{"id":"x","name":"Greta Hoffmann"}}],
                   "releases":[{"id":"r1","title":"Lieder am See"}]},
                  {"id":"11111111-2222-3333-4444-555555555555","score":61,"title":"Abendlicht (live)",
                   "disambiguation":"live","artist-credit":[{"name":"Die Seeleute"}]}
                ]}""".formatted(RECORDING);
    }

    @GET
    @Path("/recording/{id}")
    public Response recording(@PathParam("id") String id) {
        REQUESTS.add("recording " + id);
        if (!id.equals(RECORDING)) {
            return Response.status(404).entity("{\"error\":\"Not Found\"}").build();
        }
        return Response.ok("""
                {"id":"%s","title":"Abendlicht","first-release-date":"1987",
                 "artist-credit":[{"name":"Greta Hoffmann"}],
                 "genres":[{"name":"folk","count":3},{"name":"chanson","count":1}],
                 "tags":[{"name":"folk","count":3},{"name":"evening","count":2},{"name":"spam","count":0}],
                 "relations":[{"type":"performance","target-type":"work","work":{"id":"%s","title":"Abendlicht"}}]}
                """.formatted(RECORDING, WORK)).build();
    }

    @GET
    @Path("/work/{id}")
    public String work(@PathParam("id") String id) {
        REQUESTS.add("work " + id);
        return """
                {"id":"%s","title":"Abendlicht","relations":[
                  {"type":"composer","target-type":"artist","artist":{"name":"Greta Hoffmann"}},
                  {"type":"lyricist","target-type":"artist","artist":{"name":"Paul Seidl"}}]}
                """.formatted(id);
    }
}
