import { databasePoolOptions } from './databasePoolOptions';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
export * from '@prisma/client';

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient };

const pool = new pg.Pool(databasePoolOptions(process.env.DATABASE_URL));
const adapter = new PrismaPg(pool);

export const prisma =
  globalForPrisma.prisma ||
  new PrismaClient({
    adapter,
    log:
      process.env.NODE_ENV === 'development'
        ? ['query', 'error', 'warn']
        : ['error'],
  });

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;