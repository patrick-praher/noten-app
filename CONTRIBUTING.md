# Contributing / local development

## Prerequisites

- Java 21+ (Maven wrapper included)
- Node.js 22+ and npm
- Docker **or** Podman – Quarkus Dev Services start PostgreSQL automatically in dev and test mode

With Podman, point Testcontainers to the Podman socket:

```bash
export DOCKER_HOST=unix://$(podman machine inspect --format '{{.ConnectionInfo.PodmanSocket.Path}}')
export TESTCONTAINERS_RYUK_DISABLED=true
```

## Run

```bash
# terminal 1 – backend on http://localhost:8080 (Swagger UI: /q/swagger-ui)
cd backend && ./mvnw quarkus:dev

# terminal 2 – frontend on http://localhost:4200 (proxies /api to the backend)
cd frontend && npm install && npm start
```

To try it on an Android tablet in the same network: `npm start -- --host 0.0.0.0`
and open `http://<your-computer-ip>:4200` in Chrome.

## Login during development

Dev and test mode run **without login** (`notenbank.auth.enabled=false`); all data belongs to the user `local`.
To try the real OIDC flow locally, register `http://localhost:4200/api/v1/auth/callback` at your
provider and start the backend with

```bash
./mvnw quarkus:dev -Dnotenbank.auth.enabled=true \
  -Dquarkus.oidc.auth-server-url=https://sso.example.org/webman/sso \
  -Dquarkus.oidc.client-id=… -Dquarkus.oidc.credentials.secret=… \
  -Dquarkus.http.host-validation.require-localhost=false
```

Tests with login use `@TestProfile(AuthEnabledProfile.class)` and `@TestSecurity`.

## Contract first

`api/openapi.yaml` is the single source of truth for the REST API.

1. Change the contract first (`npx @stoplight/spectral-cli lint api/openapi.yaml`).
2. Backend: `./mvnw compile` regenerates the JAX-RS interfaces and DTOs
   (`target/generated-sources/openapi`); implement the changed interface methods.
   Multipart upload and binary downloads are implemented by hand (`ImportResource`,
   `FilesResource`) because the generator cannot express Quarkus' streaming types.
3. Frontend: `npm run generate:api` (runs automatically before `start`, `build`, `test`)
   regenerates the Angular client in `src/app/api` – never edit it, it is not committed.

The running backend serves the contract unchanged at `/q/openapi`.

## Tests

```bash
cd backend && ./mvnw verify       # unit + @QuarkusTest REST tests against PostgreSQL
cd frontend && npm test -- --watch=false
cd frontend && npm run lint           # ESLint incl. template accessibility rules
cd frontend && npm run i18n:check     # every German text has an English translation
# production build on tablet sizes (needs Google Chrome; the API answers are recorded, no backend)
cd frontend && npm run build && npm run e2e         # installable PWA, offline, languages, touch targets ≥ 48 px
cd frontend && npm run lighthouse                   # accessibility 100, best practices ≥ 90
```

The recorded API answers in `frontend/quality/fixtures/api.json` were made with invented pieces:
`node quality/serve.mjs --api http://localhost:8080 --record quality/fixtures/api.json` forwards
`/api` to a dev backend and records every answer while you click through the app.

## Texts and languages

German is the language of the source; English comes from `frontend/src/locale/messages.en.json`
and is loaded at start (the language menu in the toolbar switches and reloads).

- Mark texts in templates with `i18n` (`<span i18n>…</span>`, `i18n-aria-label`, `i18n-placeholder`)
  and in code with `` $localize`…` ``.
- A label with a value (`aria-label="{{ title }} spielen"`) cannot be translated in the template:
  build it in code, `` [attr.aria-label]="playLabel(title)" `` with `` $localize`${title}:title: spielen` ``.
- `npm run i18n:check` lists texts without English translation (a changed German text gets a new
  id) – add them to `messages.en.json`.

## Conventions

- One branch and pull request per issue; reference the issue (`Closes #12`).
- Database changes only through new Flyway migrations (`backend/src/main/resources/db/migration`).
- Errors are RFC 9457 Problem Details (`ProblemMapper`).
