# syntax=docker/dockerfile:1
# Debian slim (glibc): better-sqlite3 ships prebuilt binaries for it, no compiler needed.
FROM node:22-bookworm-slim AS base
RUN corepack enable && corepack prepare pnpm@9.15.4 --activate
WORKDIR /app

FROM base AS build
# Shown in Settings so you know which version is running (scripts/deploy.sh passes it).
ARG APP_COMMIT=dev
ENV APP_COMMIT=$APP_COMMIT
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile
COPY packages/ packages/
COPY apps/ apps/
# The relay of the keyboard lights: its source goes into the installer the page gives.
COPY pc/ pc/
RUN pnpm build \
 && pnpm --filter @nocturne/server deploy --prod /out \
 && rm -rf /out/dist && cp -r apps/server/dist /out/dist

FROM node:22-bookworm-slim AS runtime
# pdftotext: reads past papers with their ☑ marks.
RUN apt-get update && apt-get install -y --no-install-recommends poppler-utils && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production DATA_DIR=/app/data WEB_DIST=/app/web
WORKDIR /app/server
COPY --from=build /out ./
COPY --from=build /app/apps/web/dist /app/web
RUN mkdir -p /app/data && chown -R node:node /app/data
USER node
EXPOSE 4200
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:4200/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/index.js"]
