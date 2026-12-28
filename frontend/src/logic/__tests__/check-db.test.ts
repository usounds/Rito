import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ query: vi.fn(), end: vi.fn() }));
vi.mock('pg', () => ({ default: { Pool: class { query = mocks.query; end = mocks.end; } } }));
vi.mock('dotenv', () => ({ default: { config: vi.fn() } }));

const originalExitCode = process.exitCode;
beforeEach(() => {
    vi.resetModules();
    vi.resetAllMocks();
    mocks.query.mockResolvedValue({ rows: [{ column_name: 'updatedAt' }] });
    mocks.end.mockResolvedValue(undefined);
});
afterEach(() => {
    process.exitCode = originalExitCode;
    vi.restoreAllMocks();
});

describe('database schema diagnostic', () => {
    it('checks the OAuth session column and closes the connection', async () => {
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        await import('../../../check-db.js');
        await waitFor(() => expect(mocks.end).toHaveBeenCalled());
        expect(mocks.query).toHaveBeenCalledWith(expect.stringContaining('NodeOAuthSession'));
        expect(log).toHaveBeenCalledWith('Columns found:', [{ column_name: 'updatedAt' }]);
    });
    it('handles query failures and still closes the connection', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => {});
        mocks.query.mockRejectedValue(new Error('query failed'));
        await import('../../../check-db.js');
        await waitFor(() => expect(mocks.end).toHaveBeenCalled());
        expect(log).toHaveBeenCalledWith('Error checking schema:', expect.any(Error));
    });
    it('reports connection cleanup failure and sets a failing exit code', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => {});
        mocks.end.mockRejectedValue(new Error('close failed'));
        await import('../../../check-db.js');
        await waitFor(() => expect(log).toHaveBeenCalledWith('Error closing database connection:', expect.any(Error)));
        expect(process.exitCode).toBe(1);
    });
});
