package io.github.patrickpraher.notenbank.storage;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.InputStream;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;

class FilesystemFileStoreTest {

    @Test
    void putOpenDelete(@TempDir Path dir) throws Exception {
        FilesystemFileStore store = new FilesystemFileStore(dir);
        store.put("files/ab/abc", "hello".getBytes());
        assertTrue(store.exists("files/ab/abc"));
        assertEquals(5, store.size("files/ab/abc"));
        try (InputStream in = store.open("files/ab/abc")) {
            assertEquals("hello", new String(in.readAllBytes()));
        }
        store.delete("files/ab/abc");
        assertFalse(store.exists("files/ab/abc"));
    }

    @Test
    void rejectsPathTraversal(@TempDir Path dir) {
        FilesystemFileStore store = new FilesystemFileStore(dir);
        assertThrows(IllegalArgumentException.class, () -> store.exists("../outside"));
    }
}
