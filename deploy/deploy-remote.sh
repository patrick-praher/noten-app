#!/usr/bin/env bash
# Builds backend and frontend locally and copies the stack to a server via SSH.
# Starting the containers is left to the server (docker needs root there):
#   cd <dir> && sudo docker compose up -d --build
#
# Usage: deploy/deploy-remote.sh user@host /remote/dir
set -euo pipefail
TARGET=${1:?user@host}
DIR=${2:?remote directory}
ROOT=$(cd "$(dirname "$0")/.." && pwd)

(cd "$ROOT/backend" && ./mvnw -B -q package -DskipTests)
(cd "$ROOT/frontend" && npm run build --silent)

STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT
mkdir -p "$STAGE/build/backend/src/main/docker" "$STAGE/build/backend/target" "$STAGE/build/frontend/dist/frontend"
cp "$ROOT/deploy/compose.yaml" "$STAGE/"
cp "$ROOT/backend/src/main/docker/Dockerfile.jvm" "$STAGE/build/backend/src/main/docker/"
cp -R "$ROOT/backend/target/quarkus-app" "$STAGE/build/backend/target/"
cp "$ROOT/frontend/Dockerfile" "$ROOT/frontend/nginx.conf" "$STAGE/build/frontend/"
cp -R "$ROOT/frontend/dist/frontend/browser" "$STAGE/build/frontend/dist/frontend/"

# replace build/ completely, keep data/ and .env on the server
ssh "$TARGET" "mkdir -p '$DIR/data/files' '$DIR/data/postgres' && rm -rf '$DIR/build'"
COPYFILE_DISABLE=1 tar --no-xattrs -C "$STAGE" -czf - compose.yaml build | ssh "$TARGET" "tar -C '$DIR' -xzf -"
echo "Copied to $TARGET:$DIR – now run there: sudo docker compose up -d --build"
