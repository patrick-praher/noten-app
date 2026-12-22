# Deployment

`compose.yaml` runs PostgreSQL, the Quarkus backend and nginx (Angular app + `/api` proxy).
Only nginx is published (`HTTP_PORT`, default 8095).

## Login (OpenID Connect)

The backend logs users in via OIDC (authorization code flow with PKCE, confidential client) and keeps
the session in an encrypted cookie. Every user has their own library.

**Synology SSO Server** (DSM → SSO Server):
1. *Service* → enable *OIDC*; the server URL (e.g. `https://sso.example.org`) gives the issuer
   `https://sso.example.org/webman/sso`.
2. *Application* → *Add* → *OIDC*: name `Noten`, redirect URI `<app URL>/api/v1/auth/callback`.
3. Put issuer, application ID and secret into `.env` (`OIDC_URL`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`).

Serve the app over HTTPS (e.g. DSM *Login Portal → Reverse Proxy* → `http://localhost:8095`):
screen wake lock and installing the app on the tablet only work in a secure context. The nginx
container passes `X-Forwarded-Proto`/`X-Forwarded-Host` of such a proxy through to the backend.

Logging out ends the app session only – Synology offers no logout endpoint, so the SSO session
stays active. Pieces uploaded before login was enabled can be taken over by the first user who
confirms the prompt after logging in.

Without login (`AUTH_ENABLED=false`) all data belongs to one local user – only for trusted networks.

## Local / any Docker host with the repository

```bash
(cd backend && ./mvnw package -DskipTests)
(cd frontend && npm ci && npm run build)
cd deploy && cp .env.example .env   # set POSTGRES_PASSWORD
docker compose up -d --build
```

## Remote host without the repository (e.g. Synology NAS)

```bash
deploy/deploy-remote.sh user@nas /volume2/docker/notenbank
```

builds locally and copies `compose.yaml` plus the build artifacts (`build/`) to the server,
keeping `data/` and `.env`. On the server create `.env` once (with `BUILD_ROOT=./build`), then:

```bash
cd /volume2/docker/notenbank && sudo docker compose up -d --build
```

Data lives in `data/postgres` and `data/files` – include them in backups
(stop the stack or use `pg_dump` for a consistent database backup).
