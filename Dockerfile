FROM node:22-bookworm-slim AS web
WORKDIR /web
COPY web/ .
ENV NEXT_PUBLIC_API_BASE_URL=""
ENV NEXT_TELEMETRY_DISABLED=1
ENV ONNXRUNTIME_NODE_INSTALL_CUDA=skip
RUN npm ci && npm run build
FROM python:3.12-slim-bookworm
WORKDIR /srv
COPY --from=web /usr/local/bin/node /usr/local/bin/node
COPY --from=web /web/.next/standalone /srv/web
COPY --from=web /web/.next/static /srv/web/.next/static
COPY --from=web /web/public /srv/web/public
COPY api /srv/api
COPY fixtures /srv/fixtures
COPY knowledge /srv/knowledge
WORKDIR /srv/api
RUN mkdir -p data && pip install --no-cache-dir . 'google-auth[requests]' itsdangerous
CMD ["sh","-c","HOSTNAME=127.0.0.1 PORT=3000 node /srv/web/server.js & exec uvicorn app.hosted:app --host 0.0.0.0 --port ${PORT:-10000}"]
