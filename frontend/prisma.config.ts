import 'dotenv/config';
import { definePrismaConfig } from 'prisma/config';
import { defineConfig } from '@prisma/orm-postgres/config';

export default definePrismaConfig({
  orm: defineConfig({
    contract: './prisma/schema.prisma',
    output: './src/generated',
    db: { connection: process.env.DATABASE_URL },
  }),
});
