FROM oven/bun:1.3.14 AS base
WORKDIR /app

COPY package.json bun.lock* tsconfig.base.json tsconfig.json ./
COPY packages/core/package.json packages/core/
COPY packages/db/package.json packages/db/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/

RUN bun install --frozen-lockfile || bun install

COPY packages ./packages
COPY apps ./apps

RUN bun run build

ENV NODE_ENV=production
ENV PORT=3001
ENV DATABASE_PATH=/app/data/shared-soundz.db
ENV UPLOAD_DIR=/app/uploads

EXPOSE 3001
CMD ["bun", "run", "apps/server/src/index.ts"]
