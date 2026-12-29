# syntax=docker/dockerfile:1
FROM node:26-bookworm-slim AS base

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

FROM base AS deps
COPY package.json ./
RUN npm install --global "$(node --print 'require("./package.json").packageManager')"
COPY pnpm-lock.yaml pnpm-workspace.yaml .npmrc* ./
COPY packages/backend/package.json ./packages/backend/package.json

# lockfileどおりに依存関係をインストール
RUN --mount=type=cache,id=rito-backend-pnpm,target=/pnpm/store,sharing=locked \
    pnpm install --filter backend --prefer-offline --frozen-lockfile --store-dir=/pnpm/store

# 本番依存はアプリのソースや Prisma 契約から独立してキャッシュする
FROM deps AS prod-deps
RUN --mount=type=cache,id=rito-backend-pnpm,target=/pnpm/store,sharing=locked \
    pnpm --filter backend deploy --prod --legacy /prod/backend --store-dir=/pnpm/store

FROM deps AS build
# スキーマ変更時だけ Prisma 契約を再生成する
COPY packages/backend/prisma/schema.prisma ./packages/backend/prisma/schema.prisma
COPY packages/backend/prisma.config.ts ./packages/backend/prisma.config.ts

RUN pnpm --filter backend run prisma:generate

# ソース変更では依存インストールと Prisma 生成を再利用する
COPY packages/backend/tsconfig.json packages/backend/tsconfig.build.json ./packages/backend/
COPY packages/backend/src/ ./packages/backend/src/
RUN pnpm --filter backend exec tsc -p tsconfig.build.json

FROM base AS production
ENV NODE_ENV=production

COPY --from=prod-deps /prod/backend/node_modules ./node_modules
COPY --from=deps /app/packages/backend/package.json ./
COPY packages/backend/prisma/ ./prisma/
COPY --from=build /app/packages/backend/dist ./dist

USER node

CMD ["node", "dist/index.js"]
