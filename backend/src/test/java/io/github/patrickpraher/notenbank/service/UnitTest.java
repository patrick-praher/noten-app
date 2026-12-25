package io.github.patrickpraher.notenbank.service;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

class UnitTest {

    @Test
    void tokenize() {
        assertEquals(List.of("für", "elise", "op", "59"), PieceSearch.tokenize("  Für-Elise (op. 59) für "));
        assertEquals(List.of(), PieceSearch.tokenize(" &|!:* "));
        assertEquals(List.of(), PieceSearch.tokenize(null));
    }

    @Test
    void titleFromFilename() {
        assertEquals("Moon River", ImportService.titleFromFilename("Moon_River.pdf"));
        assertEquals("Beatles - Let It Be", ImportService.titleFromFilename("Beatles - Let  It Be.PDF"));
        assertEquals("Untitled", ImportService.titleFromFilename(".pdf"));
    }

    @Test
    void safeName() {
        assertEquals("x.pdf", ImportService.safeName("C:\\Users\\me\\x.pdf"));
        assertEquals("x.pdf", ImportService.safeName("../../x.pdf"));
        assertEquals("upload", ImportService.safeName(" "));
    }
}
