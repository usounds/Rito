# syntax=docker/dockerfile:1
FROM node:26-bookworm-slim AS base

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

FROM base AS deps
COPY package.json ./
RUN npm install --global "$(node --print 'require("./package.json").packageManager')"
COPY pnpm-lock.yaml pnpm-workspace.yaml .npmrc* ./

# lockfileどおりに依存関係をインストール
RUN --mount=type=cache,id=rito-backend-pnpm,target=/pnpm/store,sharing=locked \
    pnpm install --prefer-offline --frozen-lockfile --store-dir=/pnpm/store

# 本番依存はアプリのソースや Prisma 契約から独立してキャッシュする
FROM deps AS prod-deps
RUN --mount=type=cache,id=rito-backend-pnpm,target=/pnpm/store,sharing=locked \
    pnpm prune --prod --store-dir=/pnpm/store

FROM deps AS build
# スキーマ変更時だけ Prisma 契約を再生成する
COPY prisma/schema.prisma ./prisma/schema.prisma
COPY prisma.config.ts ./

RUN pnpm run prisma:generate

# ソース変更では依存インストールと Prisma 生成を再利用する
COPY tsconfig.json tsconfig.build.json ./
COPY src/ ./src/
RUN pnpm exec tsc -p tsconfig.build.json

FROM base AS production
ENV NODE_ENV=production

COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=deps /app/package.json ./
COPY prisma/ ./prisma/
COPY --from=build /app/dist ./dist

USER node

CMD ["node", "dist/index.js"]
