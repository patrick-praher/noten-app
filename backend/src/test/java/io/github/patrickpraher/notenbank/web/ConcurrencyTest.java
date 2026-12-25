package io.github.patrickpraher.notenbank.web;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.assertEquals;

@QuarkusTest
class ConcurrencyTest {

    /** Many pieces with the same new artist at once: one person, no failed request. */
    @Test
    void sameNewPersonFromParallelRequests() throws Exception {
        String artist = "Parallel " + UUID.randomUUID();
        try (ExecutorService pool = Executors.newFixedThreadPool(12)) {
            List<Future<Integer>> results = pool.invokeAll(java.util.stream.IntStream.range(0, 24)
                    .<java.util.concurrent.Callable<Integer>>mapToObj(i -> () -> given().contentType(ContentType.JSON)
                            .body(Map.of("title", "Stück " + i, "artists", List.of(artist)))
                            .when().post("/api/v1/pieces").then().extract().statusCode())
                    .toList());
            for (Future<Integer> r : results) {
                assertEquals(201, r.get());
            }
        }
        given().queryParam("artist", artist).get("/api/v1/pieces").then().body("totalItems", is(24));
    }
}
