package io.github.patrickpraher.notenbank.service;

import jakarta.enterprise.context.ApplicationScoped;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.jboss.logging.Logger;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.TimeUnit;

/**
 * Runs the Tesseract command line program (installed in the backend image) on one image and
 * returns its TSV output. Without the program (a local dev setup) OCR is skipped with one log line.
 */
@ApplicationScoped
public class Tesseract {

    private static final Logger LOG = Logger.getLogger(Tesseract.class);

    private final boolean enabled;
    private final List<String> command;
    private final String languages;
    private final Duration timeout;
    private volatile boolean missing;

    public Tesseract(@ConfigProperty(name = "notenbank.ocr.enabled", defaultValue = "true") boolean enabled,
                     @ConfigProperty(name = "notenbank.ocr.command", defaultValue = "tesseract") String command,
                     @ConfigProperty(name = "notenbank.ocr.languages", defaultValue = "deu+eng") String languages,
                     @ConfigProperty(name = "notenbank.ocr.timeout", defaultValue = "PT2M") Duration timeout) {
        this.enabled = enabled;
        this.command = Arrays.stream(command.strip().split("\\s+")).toList();
        this.languages = languages;
        this.timeout = timeout;
    }

    public boolean available() {
        return enabled && !missing;
    }

    /** The TSV Tesseract writes for the image, or empty when OCR is off or the program is missing */
    public Optional<String> recognize(BufferedImage image) throws IOException {
        if (!available()) {
            return Optional.empty();
        }
        Path dir = Files.createTempDirectory("notenbank-ocr");
        try {
            Path png = dir.resolve("page.png");
            Path tsv = dir.resolve("page.tsv");
            ImageIO.write(image, "png", png.toFile());
            List<String> args = new ArrayList<>(command);
            args.addAll(List.of(png.toString(), dir.resolve("page").toString(), "-l", languages, "tsv"));
            Process process;
            try {
                process = new ProcessBuilder(args)
                        .redirectErrorStream(true)
                        .redirectOutput(dir.resolve("log.txt").toFile())
                        .start();
            } catch (IOException e) {
                missing = true;
                LOG.warnf("OCR is off: %s cannot be run (%s)", command.getFirst(), e.getMessage());
                return Optional.empty();
            }
            boolean done = process.waitFor(timeout.toMillis(), TimeUnit.MILLISECONDS);
            if (!done) {
                process.destroyForcibly();
                throw new IOException("Text recognition took longer than " + timeout.toSeconds() + " s");
            }
            if (process.exitValue() != 0 || !Files.exists(tsv)) {
                String log = Files.exists(dir.resolve("log.txt")) ? Files.readString(dir.resolve("log.txt")).strip() : "";
                throw new IOException("Text recognition failed (" + process.exitValue() + "): "
                        + log.substring(0, Math.min(300, log.length())));
            }
            return Optional.of(Files.readString(tsv, StandardCharsets.UTF_8));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException("Text recognition interrupted", e);
        } finally {
            try (var files = Files.list(dir)) {
                for (Path p : files.toList()) Files.deleteIfExists(p);
            }
            Files.deleteIfExists(dir);
        }
    }
}
