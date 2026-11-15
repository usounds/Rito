import { describe, expect, it } from 'vitest';
import pg from 'pg';
import { databasePoolOptions } from '../databasePoolOptions';
describe('database TLS', () => {
  it.each(['disable', 'no-verify', 'require', 'prefer'])('enforces verification despite sslmode=%s', mode => {
    const client = new pg.Client(databasePoolOptions(`postgresql://user:pass@db.example.com/db?sslmode=${mode}&ssl=no-verify`));
    expect(client.ssl).toBeTruthy();
    expect(client.ssl).not.toEqual(expect.objectContaining({rejectUnauthorized: false}));
  });
  it.each(['localhost', '127.0.0.1', 'postgres'])('keeps local development database %s working', host => {
    expect(databasePoolOptions(`postgresql://user:pass@${host}/db`).ssl).toBe(false);
  });
});
