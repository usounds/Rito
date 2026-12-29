import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
export const e2eProjectRoot = path.resolve(currentDir, '../../');

/**
 * Run the E2E PostgreSQL lifecycle script with an explicit shell binary path.
 */
export function runE2eDbScript(action: 'start' | 'stop'): void {
  execFileSync('/bin/sh', [path.join(e2eProjectRoot, 'scripts/e2e-db.sh'), action], {
    cwd: e2eProjectRoot,
    stdio: 'inherit',
  });
}
