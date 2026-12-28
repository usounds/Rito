import { runE2eDbScript } from './e2eDb';

async function globalTeardown() {
  console.log('\n--- Stopping E2E Database Container ---');

  try {
    runE2eDbScript('stop');
  } catch (error) {
    console.warn('Failed to stop E2E database container safely:', error);
  }
  console.log('--- E2E Database Container Stopped ---\n');
}

export default globalTeardown;
