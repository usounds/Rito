# syntax=docker.io/docker/dockerfile:1

FROM node:26-bookworm-slim AS base

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/*

# Install dependencies only when needed
FROM base AS deps
WORKDIR /app

COPY package.json ./
RUN npm install --global "$(node --print 'require("./package.json").packageManager')"
COPY pnpm-lock.yaml pnpm-workspace.yaml .npmrc* ./
COPY packages/frontend/package.json ./packages/frontend/package.json
RUN --mount=type=cache,id=rito-frontend-pnpm,target=/pnpm/store,sharing=locked \
    pnpm install --filter rito --prefer-offline --frozen-lockfile --store-dir=/pnpm/store


# Rebuild the source code only when needed
FROM deps AS builder
WORKDIR /app
COPY packages/frontend/prisma/schema.prisma ./packages/frontend/prisma/schema.prisma
COPY packages/frontend/prisma.config.ts ./packages/frontend/prisma.config.ts
RUN pnpm --filter rito run prisma:generate

COPY packages/frontend/ ./packages/frontend/
ARG NEXT_PUBLIC_URL
ENV NEXT_PUBLIC_URL=$NEXT_PUBLIC_URL
ENV SKIP_DB_DURING_BUILD=true
ENV NODE_OPTIONS="--max-old-space-size=2048"

# Next.js collects completely anonymous telemetry data about general usage.
# Learn more here: https://nextjs.org/telemetry
# Uncomment the following line in case you want to disable telemetry during the build.
# ENV NEXT_TELEMETRY_DISABLED=1

RUN pnpm --filter rito exec next build

# Production image, copy all the files and run next
FROM base AS runner
WORKDIR /app

ENV NODE_ENV=production
# Uncomment the following line in case you want to disable telemetry during runtime.
# ENV NEXT_TELEMETRY_DISABLED=1

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 --ingroup nodejs --no-create-home nextjs

# Automatically leverage output traces to reduce image size
# https://nextjs.org/docs/advanced-features/output-file-tracing
# In mono-repo or specific setups, Next.js might put the standalone files in a sub-folder
COPY --from=builder --chown=nextjs:nodejs /app/packages/frontend/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/packages/frontend/public ./packages/frontend/public
COPY --from=builder --chown=nextjs:nodejs /app/packages/frontend/.next/static ./packages/frontend/.next/static

USER nextjs

EXPOSE 3000

ENV PORT=3000

# server.js is created by next build from the standalone output
# https://nextjs.org/docs/pages/api-reference/config/next-config-js/output
ENV HOSTNAME="0.0.0.0"
CMD ["node", "packages/frontend/server.js"]
