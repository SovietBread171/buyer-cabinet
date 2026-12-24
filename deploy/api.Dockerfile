# API кабинета покупателя (Fastify + SQLite через встроенный node:sqlite + PDF-счёт).
# Нативных зависимостей нет — компиляторы в образе не нужны.
# Собирается из корня репозитория: docker build -f deploy/api.Dockerfile .

FROM node:22-bookworm-slim AS base

ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    NODE_ENV=production

RUN corepack enable && corepack prepare pnpm@10.18.2 --activate

WORKDIR /app

# Сначала манифесты — слой зависимостей пересобирается только при их изменении.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

RUN pnpm install --frozen-lockfile --filter @buyer-cabinet/api... --filter @buyer-cabinet/shared...

# Затем исходники и учебные данные.
COPY packages/shared packages/shared
COPY apps/api apps/api
COPY materials materials

ENV PORT=4000 \
    HOST=0.0.0.0 \
    DATABASE_PATH=/data/cabinet.db \
    MATERIALS_DIR=/app/materials \
    FONTS_DIR=/app/apps/api/assets/fonts

VOLUME ["/data"]

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4000) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["pnpm", "--filter", "@buyer-cabinet/api", "start"]
