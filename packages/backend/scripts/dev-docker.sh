#!/bin/sh
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
DATABASE_URL="postgresql://postgres:rito@127.0.0.1:5434/rito_dev"
export DATABASE_URL

sh "$SCRIPT_DIR/dev-db.sh" start

pnpm run prisma:generate
pnpm run prisma:apply

echo "Starting backend with local Docker PostgreSQL"
exec pnpm exec tsx --watch src/index.ts
