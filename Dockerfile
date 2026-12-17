# syntax=docker/dockerfile:1
# HamComms production image (TR-11.1): the API, which also serves the built web
# app, plus pg_dump/pg_restore for backups. Configured entirely through
# environment variables (TR-11.3, TR-11.6); see Docs/Deployment.md.
#
#   docker build -t hamcomms .
#   docker run --env-file .env -p 3000:3000 hamcomms

FROM node:24-alpine AS base
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app

# Workspace manifests only, so dependencies are cached until they change.
FROM base AS manifests
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/

# Build everything.
FROM manifests AS build
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

# The API's production dependencies only.
FROM manifests AS deps
RUN pnpm install --frozen-lockfile --prod --filter @hamcomms/api

FROM node:24-alpine
# pg_dump and pg_restore must be at least the server's version (PostgreSQL 18).
RUN apk add --no-cache postgresql18-client tini
WORKDIR /app
ENV NODE_ENV=production \
    API_HOST=0.0.0.0 \
    API_PORT=3000 \
    WEB_DIST_PATH=apps/web/dist \
    STORAGE_LOCAL_PATH=/data/uploads \
    BACKUP_LOCAL_PATH=/data/backups
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=build /app/apps/api/package.json ./apps/api/
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/api/drizzle ./apps/api/drizzle
COPY --from=build /app/apps/web/dist ./apps/web/dist
COPY LICENSE ./
COPY docker/hamcomms.sh /usr/local/bin/hamcomms
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s \
  CMD wget -qO /dev/null "http://127.0.0.1:${API_PORT}/api/health" || exit 1
ENTRYPOINT ["/sbin/tini", "--", "hamcomms"]
CMD ["server"]
