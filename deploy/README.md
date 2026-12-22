# Deployment

`compose.yaml` runs PostgreSQL, the Quarkus backend and nginx (Angular app + `/api` proxy).
Only nginx is published (`HTTP_PORT`, default 8095).

> ⚠️ There is no login yet (issue #4). Run it only in a trusted network – do not forward the port to the internet.

## Local / any Docker host with the repository

```bash
(cd backend && ./mvnw package -DskipTests)
(cd frontend && npm ci && npm run build)
cd deploy && cp .env.example .env   # set POSTGRES_PASSWORD
docker compose up -d --build
```

## Remote host without the repository (e.g. Synology NAS)

```bash
deploy/deploy-remote.sh user@nas /volume2/docker/noten-app
```

builds locally and copies `compose.yaml` plus the build artifacts (`build/`) to the server,
keeping `data/` and `.env`. On the server create `.env` once (with `BUILD_ROOT=./build`), then:

```bash
cd /volume2/docker/noten-app && sudo docker compose up -d --build
```

Data lives in `data/postgres` and `data/files` – include them in backups
(stop the stack or use `pg_dump` for a consistent database backup).
