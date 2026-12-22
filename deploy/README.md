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

Data lives in `data/postgres` and `data/files` – include them in backups
(stop the stack or use `pg_dump` for a consistent database backup).
