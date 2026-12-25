package io.github.patrickpraher.notenbank.service;

import io.github.patrickpraher.notenbank.api.model.AnnotationPage;
import io.github.patrickpraher.notenbank.api.model.Annotations;
import io.github.patrickpraher.notenbank.api.model.CollectionInput;
import io.github.patrickpraher.notenbank.api.model.ExportedChordSheet;
import io.github.patrickpraher.notenbank.api.model.ExportedFile;
import io.github.patrickpraher.notenbank.api.model.ExportedMedia;
import io.github.patrickpraher.notenbank.api.model.ExportedPiece;
import io.github.patrickpraher.notenbank.api.model.ExportedSetlist;
import io.github.patrickpraher.notenbank.api.model.ExportedSetlistEntriesInner;
import io.github.patrickpraher.notenbank.api.model.LibraryExport;
import io.github.patrickpraher.notenbank.api.model.LibraryImportResult;
import io.github.patrickpraher.notenbank.api.model.PieceInput;
import io.github.patrickpraher.notenbank.api.model.PieceSettings;
import io.github.patrickpraher.notenbank.api.model.SetlistEntryInput;
import io.github.patrickpraher.notenbank.api.model.SetlistInput;
import io.github.patrickpraher.notenbank.api.model.Tuning;
import io.github.patrickpraher.notenbank.domain.ChordSheetEntity;
import io.github.patrickpraher.notenbank.domain.CollectionEntity;
import io.github.patrickpraher.notenbank.domain.PieceEntity;
import io.github.patrickpraher.notenbank.domain.PieceMediaEntity;
import io.github.patrickpraher.notenbank.domain.PieceSettingsEntity;
import io.github.patrickpraher.notenbank.domain.SetlistEntity;
import io.github.patrickpraher.notenbank.domain.SheetFileEntity;
import io.github.patrickpraher.notenbank.domain.UserPreferencesEntity;
import io.github.patrickpraher.notenbank.metadata.MusicXml;
import io.github.patrickpraher.notenbank.security.CurrentUser;
import io.github.patrickpraher.notenbank.storage.FileStore;
import io.quarkus.narayana.jta.runtime.TransactionConfiguration;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.transaction.Transactional;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validator;
import jakarta.ws.rs.BadRequestException;
import org.jboss.logging.Logger;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.SerializationFeature;
import tools.jackson.databind.node.ObjectNode;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipOutputStream;

/**
 * Backup and restore of a whole library (#29): a ZIP with {@code notenbank-export.json}
 * (schema LibraryExport, version 1) and every sheet file once as {@code files/<sha256>}.
 */
@ApplicationScoped
public class LibraryService {

    private static final Logger LOG = Logger.getLogger(LibraryService.class);
    public static final String MANIFEST = "notenbank-export.json";
    private static final String FORMAT = "notenbank-library";
    private static final int VERSION = 1;
    private static final long MAX_MANIFEST = 200L * 1024 * 1024;

    private final JobService jobs;
    private final CurrentUser user;
    private final FileStore store;
    private final ThumbnailService thumbnails;
    private final SettingsService settings;
    private final AnnotationService annotations;
    private final SetlistService setlists;
    private final CollectionService collections;
    private final MediaService media;
    private final Validator validator;
    private final ObjectMapper json;

    public LibraryService(CurrentUser user, FileStore store, ThumbnailService thumbnails, SettingsService settings,
                          AnnotationService annotations, SetlistService setlists, CollectionService collections,
                          MediaService media, Validator validator, ObjectMapper json, JobService jobs) {
        this.jobs = jobs;
        this.media = media;
        this.user = user;
        this.store = store;
        this.thumbnails = thumbnails;
        this.settings = settings;
        this.annotations = annotations;
        this.setlists = setlists;
        this.collections = collections;
        this.validator = validator;
        this.json = json.rebuild()
                .disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
                .enable(SerializationFeature.INDENT_OUTPUT)
                .build();
    }

    /** The manifest and which stored files the ZIP needs (sha → storage key). */
    public record Export(LibraryExport manifest, Map<String, String> files) { }

    // ---- export --------------------------------------------------------------------

    @Transactional
    public Export export() {
        Map<String, String> files = new LinkedHashMap<>();
        List<ExportedPiece> pieces = new ArrayList<>();
        List<PieceEntity> all = PieceEntity.<PieceEntity>list("owner", user.id()).stream()
                .sorted(Comparator.comparing((PieceEntity p) -> p.title.toLowerCase()).thenComparing(p -> p.id))
                .toList();
        for (PieceEntity p : all) {
            ObjectNode node = json.valueToTree(PieceMapper.toApi(p));
            node.putArray("files"); // the API's file list has other fields; ours follows
            ExportedPiece e = json.treeToValue(node, ExportedPiece.class);
            e.setId(p.id);
            e.setFavourite(p.favourite);
            e.setMusicBrainzId(p.musicBrainzId);
            e.setLastPlayedAt(p.lastPlayedAt == null ? null : p.lastPlayedAt.atOffset(ZoneOffset.UTC));
            e.setFiles(new ArrayList<>(p.files.stream()
                    .sorted(Comparator.comparingInt(f -> f.position))
                    .map(f -> {
                        files.putIfAbsent(f.sha256, f.storageKey);
                        return new ExportedFile().sha256(f.sha256).filename(f.filename).mimeType(ExportedFile.MimeTypeEnum.fromValue(f.mimeType))
                                .firstPage(f.firstPage).lastPage(f.lastPage);
                    }).toList()));
            if (p.chordSheet != null) {
                e.setChordSheet(new ExportedChordSheet().source(p.chordSheet.source).tuning(Tuning.fromValue(p.chordSheet.tuning)));
            }
            PieceSettingsEntity.find(user.id(), p.id).map(settings::toApi).map(s -> s.updatedAt(null)).ifPresent(e::setSettings);
            Annotations a = annotations.forPiece(p.id);
            if (!a.getLayers().isEmpty() || !a.getPages().isEmpty()) {
                a.getPages().forEach(page -> page.setUpdatedAt(null));
                e.setAnnotations(a);
            }
            List<PieceMediaEntity> media = PieceMediaEntity.forPiece(p.id);
            if (!media.isEmpty()) {
                e.setMedia(new ArrayList<>(media.stream().map(m -> {
                    if (m.sha256 != null) files.putIfAbsent(m.sha256, m.storageKey);
                    return new ExportedMedia().kind(ExportedMedia.KindEnum.fromValue(m.kind.name())).title(m.title)
                            .sha256(m.sha256).mimeType(m.mimeType == null ? null : ExportedMedia.MimeTypeEnum.fromValue(m.mimeType))
                            .videoId(m.videoId).start(m.start);
                }).toList()));
            }
            pieces.add(e);
        }
        List<ExportedSetlist> lists = SetlistEntity.listByOwner(user.id()).stream()
                .sorted(Comparator.comparing((SetlistEntity s) -> s.name.toLowerCase()).thenComparing(s -> s.createdAt))
                .map(s -> new ExportedSetlist().name(s.name).date(s.date).entries(new ArrayList<>(s.entries.stream()
                        .sorted(Comparator.comparingInt(x -> x.position))
                        .filter(x -> x.piece.owner.equals(user.id())) // pieces shared by others are not in the backup
                        .map(x -> new ExportedSetlistEntriesInner().pieceId(x.piece.id).notes(x.notes))
                        .toList())))
                .toList();
        List<CollectionInput> cols = collections.list().stream()
                .map(c -> new CollectionInput().name(c.getName()).filter(c.getFilter()))
                .toList();
        UserPreferencesEntity prefs = UserPreferencesEntity.findById(user.id());
        LibraryExport manifest = new LibraryExport()
                .format(LibraryExport.FormatEnum.fromValue(FORMAT)).version(VERSION)
                .exportedAt(OffsetDateTime.now(ZoneOffset.UTC))
                .pieces(pieces).setlists(new ArrayList<>(lists)).collections(new ArrayList<>(cols))
                .preferences(prefs == null ? null : SettingsService.toApi(prefs).updatedAt(null));
        return new Export(manifest, files);
    }

    /** Writes the ZIP: the manifest first, then each file once. Runs outside a transaction. */
    public void writeZip(Export export, OutputStream out) throws IOException {
        try (ZipOutputStream zip = new ZipOutputStream(out)) {
            zip.putNextEntry(new ZipEntry(MANIFEST));
            zip.write(json.writeValueAsBytes(export.manifest()));
            zip.closeEntry();
            for (Map.Entry<String, String> f : export.files().entrySet()) {
                zip.putNextEntry(new ZipEntry("files/" + f.getKey()));
                try (InputStream in = store.open(f.getValue())) {
                    in.transferTo(zip);
                }
                zip.closeEntry();
            }
        }
    }

    // ---- import --------------------------------------------------------------------

    @Transactional
    @TransactionConfiguration(timeout = 3600)
    public LibraryImportResult importZip(Path upload) throws IOException {
        try (ZipFile zip = open(upload)) {
            LibraryExport manifest = manifest(zip);
            LibraryImportResult result = new LibraryImportResult().pieces(0).skippedPieces(0).setlists(0).collections(0)
                    .preferences(false).warnings(new ArrayList<>());
            Map<UUID, UUID> ids = new HashMap<>();
            Set<UUID> created = new HashSet<>();
            for (ExportedPiece p : manifest.getPieces()) {
                try {
                    importPiece(zip, p, ids, created, result);
                } catch (IOException | RuntimeException e) {
                    if (e instanceof BadRequestException bad) throw bad;
                    LOG.warnf(e, "Piece %s could not be imported", p.getTitle());
                    result.getWarnings().add("\"" + p.getTitle() + "\": " + e.getMessage());
                }
            }
            importSetlists(manifest.getSetlists(), ids, result);
            importCollections(manifest.getCollections(), result);
            if (manifest.getPreferences() != null && UserPreferencesEntity.findById(user.id()) == null) {
                settings.savePreferences(manifest.getPreferences());
                result.setPreferences(true);
            }
            return result;
        }
    }

    private static ZipFile open(Path upload) {
        try {
            return new ZipFile(upload.toFile());
        } catch (IOException e) {
            throw new BadRequestException("Not a ZIP file");
        }
    }

    private LibraryExport manifest(ZipFile zip) throws IOException {
        ZipEntry entry = zip.getEntry(MANIFEST);
        if (entry == null) throw new BadRequestException("Not a Notenbank export: " + MANIFEST + " is missing");
        LibraryExport m;
        try (InputStream in = zip.getInputStream(entry)) {
            byte[] bytes = in.readNBytes((int) MAX_MANIFEST + 1);
            if (bytes.length > MAX_MANIFEST) throw new BadRequestException(MANIFEST + " is too large");
            m = json.readValue(bytes, LibraryExport.class);
        } catch (JacksonException e) {
            throw new BadRequestException(MANIFEST + " cannot be read: " + e.getOriginalMessage());
        }
        if (m.getFormat() == null || m.getVersion() == null || m.getVersion() != VERSION) {
            throw new BadRequestException("Unsupported export version " + m.getVersion());
        }
        Set<ConstraintViolation<LibraryExport>> violations = validator.validate(m);
        if (!violations.isEmpty()) {
            ConstraintViolation<LibraryExport> v = violations.iterator().next();
            throw new BadRequestException(MANIFEST + ": " + v.getPropertyPath() + " " + v.getMessage());
        }
        return m;
    }

    private void importPiece(ZipFile zip, ExportedPiece p, Map<UUID, UUID> ids, Set<UUID> created, LibraryImportResult result)
            throws IOException {
        // pieces added by this import are not "already there": two equal pieces in the file stay two
        Optional<PieceEntity> existing = existing(p).filter(e -> !created.contains(e.id)).findFirst();
        if (existing.isPresent()) {
            ids.put(p.getId(), existing.get().id);
            result.setSkippedPieces(result.getSkippedPieces() + 1);
            return;
        }
        PieceEntity piece = new PieceEntity();
        piece.owner = user.id();
        PieceMapper.apply(json.convertValue(p, PieceInput.class), piece);
        piece.favourite = Boolean.TRUE.equals(p.getFavourite());
        piece.musicBrainzId = p.getMusicBrainzId();
        piece.lastPlayedAt = p.getLastPlayedAt() == null ? null : p.getLastPlayedAt().toInstant();
        int position = 0;
        for (ExportedFile f : p.getFiles()) {
            piece.files.add(storeFile(zip, f, piece, position++));
        }
        piece.persist();
        jobs.recognizeText(piece);
        if (p.getChordSheet() != null) {
            ChordSheetEntity sheet = new ChordSheetEntity();
            sheet.piece = piece;
            sheet.source = p.getChordSheet().getSource();
            sheet.tuning = p.getChordSheet().getTuning() == null ? Tuning.STANDARD.toString() : p.getChordSheet().getTuning().toString();
            sheet.updatedAt = Instant.now();
            piece.chordSheet = sheet;
            sheet.persist();
            piece.touch(); // lyrics into the search text
        }
        ids.put(p.getId(), piece.id);
        created.add(piece.id);
        PieceSettings s = p.getSettings();
        if (s != null) settings.saveForPiece(piece.id, s);
        Annotations a = p.getAnnotations();
        if (a != null) {
            if (!a.getLayers().isEmpty()) annotations.saveLayers(piece.id, a.getLayers());
            for (AnnotationPage page : a.getPages()) annotations.savePage(piece.id, page.getPage(), page);
        }
        for (ExportedMedia m : p.getMedia()) {
            try {
                media.restore(piece.id, mediaOf(zip, m));
            } catch (IOException | RuntimeException e) {
                result.getWarnings().add("\"" + p.getTitle() + "\" – " + m.getTitle() + ": " + e.getMessage());
            }
        }
        result.setPieces(result.getPieces() + 1);
    }

    /**
     * The same piece in this library: same first file with the same pages (split pieces share
     * a file), or without files the same title, type and chord text.
     */
    private java.util.stream.Stream<PieceEntity> existing(ExportedPiece p) {
        if (!p.getFiles().isEmpty()) {
            ExportedFile first = p.getFiles().get(0);
            return SheetFileEntity.<SheetFileEntity>find("sha256 = ?1 and piece.owner = ?2 and position = 0", first.getSha256(), user.id())
                    .stream().filter(f -> Objects.equals(f.firstPage, first.getFirstPage()) && Objects.equals(f.lastPage, first.getLastPage()))
                    .map(f -> f.piece);
        }
        String source = p.getChordSheet() == null ? null : p.getChordSheet().getSource();
        return PieceEntity.<PieceEntity>find("owner = ?1 and title = ?2", user.id(), p.getTitle()).stream()
                .filter(e -> e.files.isEmpty() && e.type == p.getType()
                        && Objects.equals(e.chordSheet == null ? null : e.chordSheet.source, source));
    }

    /** Takes a file from the ZIP: checks its hash, stores it once, renders the thumbnail. */
    private SheetFileEntity storeFile(ZipFile zip, ExportedFile f, PieceEntity piece, int position) throws IOException {
        ZipEntry entry = zip.getEntry("files/" + f.getSha256());
        if (entry == null) throw new IOException("files/" + f.getSha256() + " is missing in the ZIP");
        Path tmp = Files.createTempFile("notenbank-import-", ".bin");
        try {
            try (InputStream in = zip.getInputStream(entry)) {
                Files.copy(in, tmp, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
            }
            String sha = ImportService.sha256(tmp);
            if (!sha.equals(f.getSha256())) throw new IOException(f.getFilename() + " is damaged (hash does not match)");
            Optional<FileType> type = FileType.detect(tmp);
            if (type.isEmpty() || !type.get().mimeType.equals(f.getMimeType().toString())) {
                throw new IOException(f.getFilename() + " is not a " + f.getMimeType());
            }
            String key = FileStore.contentKey(sha);
            Integer pageCount;
            if (type.get() == FileType.PDF) {
                ThumbnailService.PdfInfo info = thumbnails.pdf(tmp);
                pageCount = info.pageCount();
                if (!store.exists(FileStore.thumbnailKey(sha))) store.put(FileStore.thumbnailKey(sha), info.thumbnail());
            } else if (type.get().isMusicXml()) {
                MusicXml score = MusicXml.read(tmp);
                pageCount = 1;
                if (!store.exists(FileStore.thumbnailKey(sha))) store.put(FileStore.thumbnailKey(sha), thumbnails.score(score.title()));
            } else {
                pageCount = 1;
                if (!store.exists(FileStore.thumbnailKey(sha))) store.put(FileStore.thumbnailKey(sha), thumbnails.image(tmp));
            }
            if (!store.exists(key)) store.put(key, tmp);
            SheetFileEntity e = new SheetFileEntity();
            e.piece = piece;
            e.position = position;
            e.storageKey = key;
            e.sha256 = sha;
            e.filename = f.getFilename();
            e.mimeType = type.get().mimeType;
            e.size = Files.size(tmp);
            e.pageCount = pageCount;
            e.firstPage = f.getFirstPage();
            e.lastPage = f.getLastPage();
            e.createdAt = Instant.now();
            return e;
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    private PieceMediaEntity mediaOf(ZipFile zip, ExportedMedia m) throws IOException {
        PieceMediaEntity e = new PieceMediaEntity();
        e.kind = PieceMediaEntity.Kind.valueOf(m.getKind().toString());
        e.title = m.getTitle();
        if (e.kind == PieceMediaEntity.Kind.YOUTUBE) {
            if (m.getVideoId() == null) throw new IOException("video id is missing");
            e.videoId = m.getVideoId();
            e.start = m.getStart();
            return e;
        }
        if (m.getSha256() == null) throw new IOException("sha256 is missing");
        ZipEntry entry = zip.getEntry("files/" + m.getSha256());
        if (entry == null) throw new IOException("files/" + m.getSha256() + " is missing in the ZIP");
        Path tmp = Files.createTempFile("notenbank-import-", ".bin");
        try {
            try (InputStream in = zip.getInputStream(entry)) {
                Files.copy(in, tmp, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
            }
            if (!ImportService.sha256(tmp).equals(m.getSha256())) throw new IOException("damaged (hash does not match)");
            AudioType type = AudioType.detect(tmp).orElseThrow(() -> new IOException("not an audio file"));
            e.sha256 = m.getSha256();
            e.storageKey = FileStore.mediaKey(e.sha256);
            e.mimeType = type.mimeType;
            e.size = Files.size(tmp);
            if (!store.exists(e.storageKey)) store.put(e.storageKey, tmp);
            return e;
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    private void importSetlists(List<ExportedSetlist> lists, Map<UUID, UUID> ids, LibraryImportResult result) {
        for (ExportedSetlist s : lists) {
            List<SetlistEntryInput> entries = new ArrayList<>();
            for (ExportedSetlistEntriesInner e : s.getEntries()) {
                UUID id = ids.get(e.getPieceId());
                if (id == null) {
                    result.getWarnings().add("Setlist \"" + s.getName() + "\": a piece is missing in the export");
                    continue;
                }
                entries.add(new SetlistEntryInput().pieceId(id).notes(e.getNotes()));
            }
            List<UUID> order = entries.stream().map(SetlistEntryInput::getPieceId).toList();
            boolean same = SetlistEntity.listByOwner(user.id()).stream().anyMatch(x -> x.name.equals(s.getName())
                    && x.entries.stream().sorted(Comparator.comparingInt(y -> y.position)).map(y -> y.piece.id).toList().equals(order));
            if (same) continue;
            setlists.create(new SetlistInput().name(s.getName()).date(s.getDate()).entries(entries));
            result.setSetlists(result.getSetlists() + 1);
        }
    }

    private void importCollections(List<CollectionInput> cols, LibraryImportResult result) {
        for (CollectionInput c : cols) {
            boolean exists = CollectionEntity.count("owner = ?1 and name = ?2", user.id(), c.getName()) > 0;
            if (exists) continue;
            collections.create(c);
            result.setCollections(result.getCollections() + 1);
        }
    }
}
