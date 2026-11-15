import type { PoolConfig } from 'pg';

export function databasePoolOptions(rawUrl: string | undefined): PoolConfig {
  // URL sslmode values can override pg's ssl option; enforce verification there too.
  const databaseUrl = rawUrl ? new URL(rawUrl) : undefined;
  const hostname = databaseUrl?.hostname || 'localhost';
  const isInternalNetwork = hostname === 'localhost' || hostname === '127.0.0.1' ||
    hostname === '[::1]' || !hostname.includes('.') && !hostname.includes(':');
  if (databaseUrl && !isInternalNetwork) {
    databaseUrl.searchParams.delete('ssl');
    databaseUrl.searchParams.set('sslmode', 'verify-full');
  }
  return {
    connectionString: databaseUrl?.toString(),
    ssl: isInternalNetwork ? false : { rejectUnauthorized: true },
  };
}
