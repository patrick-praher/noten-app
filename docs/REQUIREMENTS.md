# Notenbank – Technical Requirements

Status: Draft v0.1 (2026-12-22)

## 1. Vision

A self-hosted sheet music reader for **piano and guitar**. Sheet music (PDF/images) and
guitar chord/tab sheets are stored on a server with rich metadata, and displayed in a web
app that is optimised for use on an **Android tablet** at the instrument.

Feature inspiration comes from established reader apps (MobileSheets, forScore, Newzik –
see [tablets-fuer-musiker.de comparison](https://www.tablets-fuer-musiker.de/die-besten-apps-zum-notenlesen/)):
strong library management, PDF import, setlists, annotations, sync/backup, transposition,
tuner/metronome tools, and a customisable, uncluttered reading view.

## 2. Scope

| In scope | Out of scope (for now) |
|---|---|
| PDF / image sheet music (piano, any instrument) | Native Android/iOS apps (the web app is a PWA instead) |
| Chord / tab sheets for guitar (ChordPro based) | Scraping third-party sites (e.g. ultimate-guitar.com) – violates their terms; import works via paste/upload |
| Metadata management and search | Score editing / engraving |
| Transposition of chord sheets, chord diagrams (standard tuning) | Selling or distributing copyrighted music |
| Setlists, page turning (touch + Bluetooth pedal) | |

## 3. Architecture

```
┌────────────────────────┐   HTTPS / JSON (OpenAPI)  ┌──────────────────────────┐
│ Angular PWA            │ ────────────────────────▶ │ Quarkus backend          │
│ (Chrome on Android tab)│ ◀──────────────────────── │ REST + metadata pipeline │
└────────────────────────┘     OIDC tokens           └─────┬──────────┬─────────┘
                                                           │          │
                                                 PostgreSQL│          │S3 / filesystem
                                                 (metadata,│          │(PDFs, images,
                                                  search)  │          │ thumbnails)
```

### 3.1 Repository layout (monorepo)

```
api/            openapi.yaml – single source of truth for the API (contract first)
backend/        Quarkus application (Maven)
frontend/       Angular application
deploy/         docker-compose files, container config
docs/           requirements, ADRs, user docs
.github/        CI workflows, issue templates
```

### 3.2 Backend

- **Java 21+ (LTS)**, **Quarkus 3.x**, Maven.
- REST with Quarkus REST (RESTEasy Reactive) + Jackson.
- **Contract first OpenAPI**: `api/openapi.yaml` (OpenAPI 3.0.3 – best generator support; move to 3.1 once tooling is ready) is hand-maintained;
  JAX-RS interfaces and DTOs are generated (`openapi-generator` `jaxrs-spec`, `interfaceOnly`,
  or the Quarkiverse `quarkus-openapi-generator` server extension). Swagger UI exposed in dev.
- Persistence: **PostgreSQL 16+**, Hibernate ORM with Panache, **Flyway** migrations.
- Search: PostgreSQL full-text search (`tsvector`, `unaccent`, `simple`+`german`+`english`
  configs) plus `pg_trgm` for fuzzy/typo-tolerant matching. No separate search server in v1.
- File storage: abstraction `FileStore` with two implementations: local filesystem
  (default) and S3-compatible (MinIO). Files addressed by content hash (SHA-256) → dedup.
- PDF processing: **Apache PDFBox** (metadata, text layer, page count, thumbnail rendering).
- OCR (advanced): **Tesseract** (command line program in the backend image), run asynchronously.
- Async jobs: Quarkus scheduler / `@Blocking` workers with a DB-backed job table
  (status visible to the client) for extraction, OCR, thumbnailing.
- Security: **OIDC** (`quarkus-oidc`), Keycloak as default IdP (Dev Services in dev).
  Every resource belongs to an owner; libraries can be shared later.
- Observability: SmallRye Health, Micrometer metrics, structured JSON logging.
- Tests: JUnit 5, `@QuarkusTest`, REST Assured, Testcontainers (Dev Services);
  contract tests check the implementation against `openapi.yaml`.

### 3.3 Frontend

- **Angular (current LTS, ≥ 20)**: standalone components, signals, new control flow,
  Angular Router, `HttpClient`.
- API client **generated** from `api/openapi.yaml` (`openapi-generator` `typescript-angular`)
  by `npm run generate:api` before every start/build/test – never hand-written, not committed.
- UI: Angular Material (touch-friendly, large hit targets ≥ 48dp), custom reading view.
- PDF rendering: **pdf.js** (`pdfjs-dist`) rendered to canvas, pre-rendering of next/previous pages.
- Chord sheets: custom ChordPro renderer; chord diagrams rendered as SVG.
- **PWA** (`@angular/service-worker`): installable on the Android home screen, fullscreen
  display mode, screen wake lock (`navigator.wakeLock`), offline cache for pinned
  pieces/setlists (advanced).
- Target device: Android tablet 10–13", Chrome, portrait and landscape. Secondary: desktop browser.
- Tests: Vitest unit tests; Playwright E2E on the production build at tablet sizes (installable,
  offline app shell, languages, touch targets ≥ 48 px) and Lighthouse CI (accessibility 100,
  best practices ≥ 90), both against recorded API answers.
- i18n: Angular `$localize`, German source texts, English loaded at runtime (one build, switch
  in the app); CI fails on untranslated texts.

### 3.4 Build, CI, deployment

- GitHub Actions: build + test backend and frontend, validate `openapi.yaml`
  (Spectral lint), check generated code is up to date, build container images to GHCR.
- `deploy/docker-compose.yml`: app (backend serving the built Angular app or separate nginx),
  PostgreSQL, MinIO (optional), Keycloak.
- Configuration via environment variables (12-factor).
- License: MIT.

## 4. Domain model

| Entity | Key attributes |
|---|---|
| **Piece** | id, type (`SHEET` \| `CHORD_SHEET`), title, subtitle, artists[] (performer), composers[], arrangers[], lyricists[], year, genres[], tags[], instrument(s) (`PIANO`, `GUITAR`, `VOICE`, …), key, tempo (BPM), time signature, difficulty (1–5), language, source/edition, notes, rating, createdAt/updatedAt, owner |
| **Person** (artist/composer) | id, name, sortName, MusicBrainz id (optional) |
| **SheetFile** | id, piece, storage key, mime type, sha256, size, page count, page range (for songbooks), original filename |
| **ChordSheet** | id, piece, ChordPro source text, original key, capo, tuning (default `E A D G B E`), preferred accidentals |
| **PieceSettings** (per user) | transpose offset, capo, crop margins, rotation, display mode, zoom, scroll speed |
| **UserPreferences** (per user) | defaults: display mode, full screen on open, chord font size, columns, chord diagrams (pedal keys stay on the device) |
| **Setlist** | id, name, date, ordered entries (piece + optional per-entry transpose/notes) |
| **Annotation** (advanced) | id, sheetFile, page, layer, vector data (JSON: strokes, text, stamps) |
| **Bookmark / LinkPoint** (advanced) | id, sheetFile, page, region, label, target |
| **Attachment** (advanced) | id, piece, type (`AUDIO`, `YOUTUBE`, `URL`), reference |
| **MetadataSuggestion** | piece, field, value, source (`PDF_INFO`, `FILENAME`, `TEXT_LAYER`, `OCR`, `MUSICBRAINZ`, `CHORDPRO`), confidence, accepted |
| **Job** | id, type, target, status, progress, error |

## 5. Functional requirements

Priority: **E** = essential (MVP), **A** = advanced.

### 5.1 Library and import
- **FR-1 (E)** Upload one or many PDF/JPEG/PNG files (drag & drop on desktop, file picker /
  share target on Android). Images of one piece can be merged into one document.
- **FR-2 (E)** Create chord sheets by pasting text or uploading `.txt`, `.cho`/`.chordpro`, `.pro`.
  "Chords over lyrics" plain text (the format used by ultimate-guitar.com and similar sites)
  is converted to ChordPro automatically.
- **FR-3 (E)** Duplicate detection by file hash; warn on similar title+artist.
- **FR-4 (A)** Make a new piece from selected pages of a PDF (any pages, not only consecutive ones); the pages are copied into a new PDF and the original stays.
- **FR-5 (A)** Export/backup the whole library (ZIP with files + JSON metadata) and re-import it.

### 5.2 Metadata
- **FR-10 (E)** Edit all metadata fields; multi-select bulk edit (e.g. set genre for 20 pieces).
- **FR-11 (E)** Automatic extraction on import, producing *suggestions* the user can accept:
  1. PDF document info / XMP (`Title`, `Author`, `Subject`, `Keywords`, creation date),
  2. file name heuristics (`Artist - Title (Year).pdf`, `Title_Composer.pdf`, …),
  3. PDF text layer of page 1 (largest font line → title, right-aligned line → composer/arranger,
     "Words and music by …", "Arr. …", tempo marks, copyright year),
  4. ChordPro directives (`{title}`, `{artist}`, `{key}`, `{capo}`, `{year}`) and the
     header lines of pasted tabs (`Capo: 2`, `Tuning: …`, `Key: …`).
  Confidence-ranked; high-confidence values are prefilled, the user confirms.
- **FR-12 (A)** OCR of scanned PDFs/images (Tesseract) feeding the same heuristics as FR-11.3.
- **FR-13 (A)** Enrichment from **MusicBrainz** (artist, release year, genres/tags, MBID) and
  optionally Discogs, respecting their rate limits and User-Agent rules; user picks a match.
- **FR-14 (A)** Detect key of chord sheets from the chord progression.

### 5.3 Find
- **FR-20 (E)** Library view as grid (first-page thumbnails) and list; sort by title, artist,
  composer, year, date added, last played.
- **FR-21 (E)** Faceted filters: type, instrument, artist, composer, genre, year range, key,
  tags, difficulty.
- **FR-22 (E)** Full-text search over title, people, tags, notes and chord sheet lyrics,
  accent-insensitive, typo tolerant, results as you type.
- **FR-23 (A)** Search inside PDF text layer / OCR text.
- **FR-24 (A)** Saved searches / smart collections, recently played, favourites.

### 5.4 Sheet music viewer (PDF/images)
- **FR-30 (E)** Fullscreen reading view, no chrome visible while playing; screen stays on (Wake Lock).
- **FR-31 (E)** Page turning by tap zones (right/left edge), swipe, and **Bluetooth page-turner
  pedals** (keyboard events: `PageDown/PageUp`, `ArrowRight/Left`, `ArrowDown/Up`, `Space`, `Enter` – configurable).
- **FR-32 (E)** Portrait: one page; landscape: two pages side by side or one page fit-to-width.
- **FR-33 (E)** Pre-render neighbouring pages; a page turn must take < 100 ms on a mid-range tablet.
- **FR-34 (A)** Half-page turns (bottom half shows next page first).
- **FR-35 (A)** Per-piece crop of margins, rotation, brightness/contrast; night mode (inverted).
- **FR-36 (A)** Annotations with stylus/finger: pen, highlighter, eraser, text, music stamps
  (dynamics, fingerings), layers, undo; stored as vectors on the server.
- **FR-37 (A)** Link points (repeats, D.C./D.S., coda) and bookmarks; jump with one tap/pedal.
- **FR-38 (A)** Auto-scroll for continuous mode.

### 5.5 Chord / tab sheets (guitar)
- **FR-40 (E)** Render ChordPro: chords above lyrics, sections (verse/chorus/bridge), comments,
  tab blocks (`{start_of_tab}`) in monospace; adjustable font size; one or two columns.
- **FR-41 (E)** **Transpose** in semitone steps (±11), with correct enharmonic spelling
  (sharp/flat preference per target key), slash chords (`D/F#`) and complex chords
  (`Cmaj7`, `F#m7b5`, `Gsus4`, `Bbadd9`). Transposition is a view setting stored per user/piece;
  the original is never changed (optional "save as new key").
- **FR-42 (E)** Capo support: show chord shapes relative to the capo; suggest capo positions
  that give easy open shapes.
- **FR-43 (E)** Chord diagrams for **standard tuning (E A D G B E)**: diagram bar showing all
  chords used in the song (after transposition), tap on a chord to enlarge; several voicings
  per chord. Chord shapes come from an open-licensed chord database (e.g. `chords-db`, MIT).
- **FR-43a (E)** Piano chord diagrams for the sounding chords (no capo), notes spelled from
  the chord (`F#m7b5` → F# A C E), tap for the next inversion; slash chords with the bass below.
- **FR-43b (E)** Strumming patterns: `{x_strum: D-DU-UDU}` for the song or inside a section
  (aliases `strum`, `strumming`), "Strumming: …" header lines on import; presets per meter;
  counting under the arrows and a play-along at the song's tempo.
- **FR-44 (A)** Auto-scroll with speed derived from tempo/duration; pedal pauses/resumes.
- **FR-45 (A)** Alternative tunings (Drop D, DADGAD, half-step down), left-handed diagrams,
  ukulele.
- **FR-46 (A)** Simplify chords (e.g. `Cmaj9` → `C`) for beginners.

### 5.6 Setlists
- **FR-50 (E)** Create, rename, reorder (drag & drop) and delete setlists; a piece can be in many.
- **FR-51 (E)** Play a setlist: the pedal continues from the last page of a piece to the next piece.
- **FR-52 (A)** Per-entry overrides (transpose, notes); share setlist with another user.

### 5.7 Practice tools (advanced)
- **FR-60 (A)** Metronome (per-piece tempo, visual + audio).
- **FR-61 (A)** Attachments: audio files and YouTube links per piece, play-along player.
- **FR-62 (A)** Chromatic tuner using the tablet microphone (Web Audio API).
- **FR-63 (A)** MusicXML import and rendering (OpenSheetMusicDisplay) incl. transposition and MIDI playback.

### 5.8 Users and collaboration
- **FR-70 (E)** Login via OIDC; each user has a private library.
- **FR-71 (A)** Share pieces/setlists read-only or editable with other users/groups (band, choir, class).
- **FR-72 (A)** Band mode: a leader's page turns are synchronised to followers in real time (WebSocket).
- **FR-73 (A)** Remote control: turn pages from a phone.

## 6. Non-functional requirements

- **NFR-1 Performance**: library list with 5 000 pieces loads < 1 s; search results < 300 ms
  (p95, server side); page turn < 100 ms.
- **NFR-2 Tablet UX**: touch targets ≥ 48 dp, works one-handed, no hover-only interactions,
  portrait and landscape, reading view usable without menus.
- **NFR-3 Offline (A)**: pinned pieces and setlists usable without network; edits synced later.
- **NFR-4 Security**: OIDC auth on every endpoint except health; owner checks on every
  resource; upload size limit (default 100 MB); MIME sniffing, PDFs never executed (no JS in pdf.js).
- **NFR-5 API**: OpenAPI contract is the source of truth, versioned under `/api/v1`,
  linted in CI; RFC 9457 Problem Details for errors; cursor or page-based pagination; ETags
  for files and optimistic locking (`If-Match`) for updates.
- **NFR-6 Data safety**: database + file store backup documented; export format is stable JSON.
- **NFR-7 Accessibility**: WCAG 2.1 AA for management screens.
- **NFR-8 i18n**: UI in German and English (Angular i18n), metadata unicode-safe.
- **NFR-9 Legal**: no scraping of third-party sites; users are responsible for the rights to
  uploaded material; private by default.
- **NFR-10 Quality**: ≥ 70 % line coverage backend domain logic, transposition logic 100 %
  covered by table-driven tests.

## 7. API outline (`/api/v1`)

| Method & path | Purpose |
|---|---|
| `GET /pieces` | search/filter/sort/paginate (`q`, `type`, `artist`, `genre`, `yearFrom`, `yearTo`, `key`, `tag`, `instrument`, `sort`, `page`, `size`) |
| `POST /pieces` | create piece (metadata only) |
| `GET/PUT/PATCH/DELETE /pieces/{id}` | read/update/delete |
| `POST /pieces/import` | multipart upload of files → creates pieces and extracts metadata in the same transaction (recorded as a finished job) |
| `GET /pieces/{id}/files/{fileId}` | download (Range + ETag) |
| `GET /pieces/{id}/files/{fileId}/pages/{n}/thumbnail` | thumbnail |
| `GET/PUT /pieces/{id}/chordsheet` | ChordPro source |
| *(client-side)* | plain text → ChordPro conversion runs in the browser (`chords/convert.ts`) for a live preview |
| `GET /pieces/{id}/metadata-suggestions`, `POST …/{sid}/accept`, `POST …/{sid}/reject` | extraction results; values ≥ 0.75 confidence fill empty fields on import |
| `POST /pieces/{id}/extract` | run extraction again in the background (202 + job) |
| `GET/PUT /pieces/{id}/settings` | per-user view settings (transpose, capo, strumming pattern, last page, display mode, font size) |
| `GET/PUT /me/preferences` | per-user defaults for all pieces |
| `GET /facets` | values + counts for filters (artists, genres, years, tags) |
| `GET/POST /setlists`, `GET/PUT/DELETE /setlists/{id}`, `POST /setlists/{id}/entries` | setlists (PUT replaces name, date and the ordered entries; append needs no version) |
| `GET /chords/{name}?tuning=standard` | chord diagram voicings |
| `GET /jobs/{id}` | async job status |

Transposition logic runs client side for instant feedback (shared, well-tested TypeScript
module); the server only stores the chosen offset. Chord diagram data can be bundled in
the frontend; the endpoint exists for alternative tunings later.

## 8. Milestones

1. **M1 – Foundation**: repo, CI, OpenAPI contract, data model, auth, file storage.
2. **M2 – MVP (essential)**: import + extraction, library + search, PDF viewer with pedal,
   chord sheets with transpose + diagrams, setlists, deployment.
3. **M3 – Advanced**: annotations, OCR, MusicBrainz, offline, practice tools, sharing.

Tickets: see GitHub issues labelled `essential` and `advanced`.
