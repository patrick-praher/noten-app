package io.github.patrickpraher.notenbank.web;

import jakarta.ws.rs.BadRequestException;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class ParseVersionTest {
    @Test
    void parses() {
        assertEquals(3, PiecesResource.parseVersion("\"3\""));
        assertEquals(3, PiecesResource.parseVersion("W/\"3\""));
        assertEquals(12, PiecesResource.parseVersion("12"));
        assertThrows(BadRequestException.class, () -> PiecesResource.parseVersion("abc"));
        assertThrows(BadRequestException.class, () -> PiecesResource.parseVersion(null));
    }
}
