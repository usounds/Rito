import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { e2eProjectRoot, runE2eDbScript } from './e2eDb';

async function globalSetup() {
  console.log('\n--- Starting E2E Database Container ---');

  // 1. DBコンテナの起動
  try {
    runE2eDbScript('start');
  } catch (error) {
    console.error('Failed to start E2E database:', error);
    process.exit(1);
  }

  // 2. Prisma DB Push & Seed
  console.log('--- Setting up Database Schema and Seed ---');
  try {
    const dbUrl = 'postgresql://postgres:test@localhost:5433/rito_test';
    const prismaCli = path.join(e2eProjectRoot, 'node_modules/prisma/dist/prisma.js');
    const tsxCli = path.join(e2eProjectRoot, 'node_modules/tsx/dist/cli.mjs');
    const safeEnv = { ...process.env, DATABASE_URL: dbUrl, PATH: '/usr/bin:/bin' };

    execFileSync(process.execPath, [prismaCli, 'contract', 'emit'], {
      cwd: e2eProjectRoot,
      env: safeEnv,
      stdio: 'inherit',
    });
    execFileSync(process.execPath, [prismaCli, 'db', 'update', '--no-advance-ref'], {
      cwd: e2eProjectRoot,
      env: safeEnv,
      stdio: 'inherit',
    });
    execFileSync(process.execPath, [tsxCli, 'tests/e2e/setup/seed.ts'], {
      cwd: e2eProjectRoot,
      env: safeEnv,
      stdio: 'inherit',
    });
  } catch (error) {
    console.error('Failed to setup database:', error);
    process.exit(1);
  }

  console.log('--- E2E Database Setup Complete ---\n');
}

export default globalSetup;
