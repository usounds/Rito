import { describe, expect, it } from 'vitest';
import pg from 'pg';
import { databasePoolOptions, shouldUseDatabaseSsl } from '../databaseSsl.js';

describe('shouldUseDatabaseSsl', () => {
  it.each([
    undefined,
    'postgresql://postgres:rito@localhost:5434/rito_dev',
    'postgresql://postgres:rito@127.0.0.1:5434/rito_dev',
    'postgresql://postgres:rito@[::1]:5434/rito_dev',
    'postgresql://postgres:rito@postgres:5432/rito_dev',
    'postgresql://postgres:rito@host.docker.internal:5432/rito_dev',
    'postgresql://postgres:rito@172.20.0.2:5432/rito_dev',
  ])('does not use SSL for a local database URL', databaseUrl => {
    expect(shouldUseDatabaseSsl(databaseUrl)).toBe(false);
  });

  it.each([
    'postgresql://postgres:secret@database.example.com:5432/rito',
    'postgresql://postgres:secret@203.0.113.10:5432/rito',
    'postgresql://postgres:secret@[2001:db8::1]:5432/rito',
    'not-a-database-url',
  ])('uses SSL for an external or invalid database URL', databaseUrl => {
    expect(shouldUseDatabaseSsl(databaseUrl)).toBe(true);
  });
});

describe('databasePoolOptions', () => {
  it.each(['disable', 'no-verify', 'require', 'prefer'])('enforces verified TLS with sslmode=%s', mode => {
    const options = databasePoolOptions(`postgresql://user:pass@db.example.com/db?sslmode=${mode}&ssl=no-verify`);
    expect(new URL(options.connectionString!).searchParams.get('sslmode')).toBe('verify-full');
    expect(new pg.Client(options).ssl).toEqual({});
  });

  it.each(['localhost', 'postgres', '172.20.0.2'])('supports the internal database %s', host => {
    expect(databasePoolOptions(`postgresql://user:pass@${host}/db`).ssl).toBe(false);
  });

  it('rejects invalid external connection URLs', () => {
    expect(() => databasePoolOptions('invalid')).toThrow();
  });
});
