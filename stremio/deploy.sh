#!/usr/bin/env bash
# Деплой аддона на VPS: копіює online.js і stremio/ у /opt/lampa-ua-stremio та перезбирає контейнер.
# Адреса VPS не зберігається в репозиторії: UA_VPS=root@<ip> stremio/deploy.sh
# /opt/lampa-ua-stremio/.env на VPS створюється вручну (STREMIO_HOST, PUBLIC_URL, TMDB_API_KEY).
set -euo pipefail
: "${UA_VPS:?вкажіть UA_VPS=user@host}"
cd "$(dirname "$0")/.."
DIR=/opt/lampa-ua-stremio
ssh -o BatchMode=yes "$UA_VPS" "mkdir -p $DIR/stremio && test -f $DIR/.env"
scp -q online.js "$UA_VPS:$DIR/online.js"
scp -q stremio/server.js stremio/egress.js stremio/animeon-catalog.js stremio/Dockerfile stremio/docker-compose.yml "$UA_VPS:$DIR/stremio/"
ssh -o BatchMode=yes "$UA_VPS" "cd $DIR/stremio && docker compose --env-file ../.env up -d --build"
echo "Готово: $DIR"
