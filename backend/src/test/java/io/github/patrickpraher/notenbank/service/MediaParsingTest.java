package io.github.patrickpraher.notenbank.service;

import org.junit.jupiter.api.Test;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class MediaParsingTest {

    private static final String ID = "abcDEF123_-";

    @Test
    void youTubeLinksInTheirUsualForms() {
        assertEquals(Optional.of(new MediaService.Video(ID, null)), MediaService.parseYouTube("https://www.youtube.com/watch?v=" + ID));
        assertEquals(Optional.of(new MediaService.Video(ID, 90)), MediaService.parseYouTube("https://youtu.be/" + ID + "?t=90"));
        assertEquals(Optional.of(new MediaService.Video(ID, 83)), MediaService.parseYouTube("youtube.com/watch?feature=share&v=" + ID + "&t=1m23s"));
        assertEquals(Optional.of(new MediaService.Video(ID, null)), MediaService.parseYouTube("https://m.youtube.com/shorts/" + ID));
        assertEquals(Optional.of(new MediaService.Video(ID, 5)), MediaService.parseYouTube("https://www.youtube-nocookie.com/embed/" + ID + "?start=5"));
        assertEquals(Optional.of(new MediaService.Video(ID, null)), MediaService.parseYouTube("  " + ID + " "));
        assertEquals(Optional.of(new MediaService.Video(ID, 3723)), MediaService.parseYouTube("https://music.youtube.com/watch?v=" + ID + "&t=1h2m3s"));
    }

    @Test
    void otherLinksAreNotVideos() {
        assertTrue(MediaService.parseYouTube("https://example.com/watch?v=" + ID).isEmpty());
        assertTrue(MediaService.parseYouTube("https://youtube.com.evil.example/watch?v=" + ID).isEmpty());
        assertTrue(MediaService.parseYouTube("https://www.youtube.com/watch?v=short").isEmpty());
        assertTrue(MediaService.parseYouTube("https://www.youtube.com/@kanal").isEmpty());
        assertTrue(MediaService.parseYouTube("javascript:alert(1)").isEmpty());
        assertTrue(MediaService.parseYouTube("").isEmpty());
    }

    @Test
    void audioIsRecognisedByItsContent() {
        assertEquals(Optional.of(AudioType.MP3), AudioType.detect("ID3\u0004\0\0\0\0\0\0\0\0".getBytes(java.nio.charset.StandardCharsets.ISO_8859_1)));
        assertEquals(Optional.of(AudioType.MP3), AudioType.detect(new byte[]{(byte) 0xFF, (byte) 0xFB, (byte) 0x90, 0x64}));
        assertEquals(Optional.of(AudioType.MP4), AudioType.detect("\0\0\0\u0020ftypM4A ".getBytes(java.nio.charset.StandardCharsets.ISO_8859_1)));
        assertEquals(Optional.of(AudioType.OGG), AudioType.detect("OggS\0\u0002\0\0".getBytes(java.nio.charset.StandardCharsets.ISO_8859_1)));
        assertEquals(Optional.of(AudioType.WAV), AudioType.detect("RIFF\u0024\0\0\0WAVE".getBytes(java.nio.charset.StandardCharsets.ISO_8859_1)));
        assertTrue(AudioType.detect("%PDF-1.7".getBytes()).isEmpty());
        assertTrue(AudioType.detect(new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0}).isEmpty(), "JPEG is not audio");
        assertTrue(AudioType.detect(new byte[]{(byte) 0xFF, (byte) 0xF1, 0x50, (byte) 0x80}).isEmpty(), "ADTS AAC is not offered");
    }
}
