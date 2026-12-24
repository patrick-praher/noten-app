# Deployment

`compose.yaml` runs PostgreSQL, the Quarkus backend and nginx (Angular app + `/api` proxy).
Only nginx is published (`HTTP_PORT`, default 8095).

## Login (OpenID Connect)

The backend logs users in via OIDC (authorization code flow with PKCE, confidential client) and keeps
the session in an encrypted cookie. Every user has their own library.

**Synology SSO Server** (DSM → SSO Server):
1. *Service* → enable *OIDC*; the server URL (e.g. `https://sso.example.org`) gives the issuer
   `https://sso.example.org/webman/sso`.
2. *Application* → *Add* → *OIDC*: name `Notenbank`, redirect URI `<app URL>/api/v1/auth/callback`.
3. Put issuer, application ID and secret into `.env` (`OIDC_URL`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`).

Serve the app over HTTPS (e.g. DSM *Login Portal → Reverse Proxy* → `http://localhost:8095`):
screen wake lock and installing the app on the tablet only work in a secure context. The nginx
container passes `X-Forwarded-Proto`/`X-Forwarded-Host` of such a proxy through to the backend.
For band mode (live page turning) open the rule's *Custom Header* tab and add *Create → WebSocket*
(see docs/BAND.md).

Logging out ends the app session only – Synology offers no logout endpoint, so the SSO session
stays active. Pieces uploaded before login was enabled can be taken over by the first user who
confirms the prompt after logging in.

Without login (`AUTH_ENABLED=false`) all data belongs to one local user – only for trusted networks.

## Images

GitHub Actions builds both images on every push to `main` and on version tags `v*`
(`linux/amd64` and `linux/arm64`) and publishes them to the GitHub Container Registry:

- `ghcr.io/patrick-praher/notenbank-backend`
- `ghcr.io/patrick-praher/notenbank-frontend`

Tags: `latest` (main), `1.2.0` / `1.2` (release tag `v1.2.0`), `sha-<commit>`.
Pick one with `NOTENBANK_VERSION` in `.env`.

## Install / update on a server (e.g. Synology NAS with Arcane)

Only `compose.yaml` and `.env` are needed on the server:

```bash
mkdir -p /volume2/docker/notenbank && cd /volume2/docker/notenbank
curl -fsSLO https://raw.githubusercontent.com/patrick-praher/notenbank/main/deploy/compose.yaml
curl -fsSL -o .env https://raw.githubusercontent.com/patrick-praher/notenbank/main/deploy/.env.example
# edit .env, then:
sudo docker compose pull && sudo docker compose up -d
```

Update: `docker compose pull && docker compose up -d` (in Arcane: *Pull* and *Redeploy*).
`.env` must be readable by whoever runs compose (Arcane runs as its own user, so `chmod 644`).

## Build locally

```bash
(cd backend && ./mvnw package -DskipTests)
(cd frontend && npm ci && npm run build)
cd deploy && cp .env.example .env   # set POSTGRES_PASSWORD
docker compose -f compose.yaml -f compose.build.yaml up -d --build
```

## Health

- `GET /q/health/ready` – the backend is up and the database is reachable (200, otherwise 503)
- `GET /q/health/live` – the process is alive

They are not published through nginx; check them on the host, e.g.
`docker compose exec backend curl -fsS localhost:8080/q/health/ready` or from Arcane's container view.

## MusicBrainz

"Search MusicBrainz" in the piece editor asks musicbrainz.org (title and artist only, at most one
request per second, answers cached for a day). The backend needs outgoing HTTPS for it. To never
contact MusicBrainz, set `NOTENBANK_MUSICBRAINZ_ENABLED=false` in the backend's environment.

## Text recognition (OCR)

The backend image includes Tesseract (German and English). In the background it reads the text
of every page – the PDF's own text, or OCR for scans and photos (at most 30 pages per piece) – so
the search finds words on the pages; a scanned first page also gives suggestions for title and
credits. After updating, the whole existing library is read once, one page after another (a few
seconds per scanned page on a NAS). To switch OCR off, set `NOTENBANK_OCR_ENABLED=false`; the
limit per piece is `NOTENBANK_OCR_MAX_PAGES`.

## Backup and restore

Everything lives in `DATA_DIR` (default `./data` next to `compose.yaml`):

| What | Where | How to back it up |
|---|---|---|
| Database (pieces, metadata, chord sheets) | `data/postgres` | `pg_dump` – never copy the folder while the database runs |
| Sheet music files and thumbnails | `data/files` | copy the folder; files are named by their SHA-256 and never change, so incremental copies (Hyper Backup, rsync) are safe |
| Settings | `.env` | keep a copy somewhere safe – it holds the database password and the OIDC client secret |

**Backup** (run in the `notenbank` folder; on the Synology with `sudo`):

```bash
mkdir -p backup
docker compose exec -T db pg_dump -U noten -d noten -Fc > backup/notenbank-$(date +%F).dump
```

Back up `backup/` together with `data/files`, e.g. with a Hyper Backup task on the
`docker/notenbank` folder (exclude `data/postgres`). A scheduled task in DSM
(*Control Panel → Task Scheduler*, user root) can run the dump command nightly.

Dump first, files second: a file uploaded in between is then only an unused extra file,
never a database row whose file is missing.

**Restore** (into a new or broken installation):

```bash
docker compose down
mv data/postgres data/postgres.broken            # keep until the restore is verified
# put data/files back from the backup, then start only the database
docker compose up -d db
docker compose exec -T db pg_restore -U noten -d noten --clean --if-exists --no-owner < backup/notenbank-YYYY-MM-DD.dump
docker compose up -d
```

The backend applies pending database migrations at start-up, so a dump from an older
version can be restored into a newer one.
