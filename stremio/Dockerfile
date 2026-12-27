# Аддон Stremio «Українські джерела». Збирається з кореня репозиторію:
#   docker build -f stremio/Dockerfile .
# Без npm-залежностей: лише online.js (рушій плагіна) і stremio/server.js.
FROM node:22-alpine
WORKDIR /app
COPY online.js ./online.js
COPY stremio/server.js stremio/egress.js stremio/animeon-catalog.js ./stremio/
ENV NODE_ENV=production PORT=7010
USER node
EXPOSE 7010
HEALTHCHECK --interval=60s --timeout=5s --start-period=20s --start-interval=2s CMD wget -qO- http://127.0.0.1:7010/health >/dev/null || exit 1
CMD ["node", "stremio/server.js"]
