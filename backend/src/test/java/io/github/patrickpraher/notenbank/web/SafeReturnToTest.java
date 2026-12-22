package io.github.patrickpraher.notenbank.web;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

class SafeReturnToTest {
    @Test
    void onlyPathsInsideTheApp() {
        assertEquals("/pieces/1/play", AuthResource.safeReturnTo("/pieces/1/play"));
        assertEquals("/?q=bach", AuthResource.safeReturnTo("/?q=bach"));
        assertEquals("/", AuthResource.safeReturnTo(null));
        assertEquals("/", AuthResource.safeReturnTo("https://evil.example.org"));
        assertEquals("/", AuthResource.safeReturnTo("//evil.example.org"));
        assertEquals("/", AuthResource.safeReturnTo("/\\evil.example.org"));
        assertEquals("/", AuthResource.safeReturnTo("/a b"));
    }
}
