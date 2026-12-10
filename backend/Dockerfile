# syntax=docker/dockerfile:1
# ---------- Build Stage ----------
FROM node:24.22-alpine AS build

RUN apk update && apk upgrade --no-cache
# 作業ディレクトリ
WORKDIR /app

# pnpm 有効化 (packageManager に定義されたバージョンを使用)
RUN corepack enable pnpm

# 依存関係だけ先にコピーしてインストール
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc* ./

# lockfileどおりに依存関係をインストール
RUN --mount=type=cache,id=rito-backend-pnpm,target=/pnpm/store,sharing=locked \
    pnpm install --frozen-lockfile --store-dir=/pnpm/store

# スキーマ変更時だけ Prisma Client を再生成する
COPY prisma/schema.prisma ./prisma/schema.prisma
COPY prisma.config.ts ./

# Prisma Client生成に必要な接続先をbuildへ渡す
ARG DATABASE_URL
ENV DATABASE_URL=$DATABASE_URL
RUN pnpm run prisma:generate

# ソース変更では依存インストールと Prisma 生成を再利用する
COPY . .
RUN --mount=type=cache,id=rito-backend-pnpm,target=/pnpm/store,sharing=locked \
    pnpm exec tsc -p tsconfig.build.json && pnpm prune --prod --store-dir=/pnpm/store

# ---------- Production Stage ----------
FROM node:24.22.3-alpine AS production

ENV NODE_ENV=production
RUN apk update && apk upgrade --no-cache

WORKDIR /app

# build ステージから必要なファイルだけコピー
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/dist ./dist
COPY --from=build /app/package.json ./package.json

# 本番用の起動コマンド
CMD ["node", "dist/index.js"]
