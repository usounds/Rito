import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const clientMock = vi.hoisted(() => ({
    query: vi.fn(),
    release: vi.fn(),
}));
const poolConnectMock = vi.hoisted(() => vi.fn(async () => clientMock));
const getFollowsMock = vi.hoisted(() => vi.fn());
const getFollowersMock = vi.hoisted(() => vi.fn());

vi.mock('@/logic/HandlePrismaClient', () => ({
    pool: { connect: poolConnectMock },
}));
vi.mock('@atproto/api', () => ({
    Agent: class {
        app = {
            bsky: {
                graph: {
                    getFollows: getFollowsMock,
                    getFollowers: getFollowersMock,
                },
            },
        };
    },
}));

import { syncFollowers, syncFollows } from '../GraphSyncUtil';

beforeEach(() => {
    clientMock.query.mockReset();
    clientMock.release.mockReset();
    poolConnectMock.mockClear();
    getFollowsMock.mockReset();
    getFollowersMock.mockReset();
    clientMock.query.mockResolvedValue({ rows: [] });
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('GraphSyncUtil', () => {
    it('syncs paginated follows inside a transaction', async () => {
        getFollowsMock
            .mockResolvedValueOnce({
                success: true,
                data: { follows: [{ did: 'did:plc:1' }], cursor: 'c1' },
            })
            .mockResolvedValueOnce({
                success: true,
                data: { follows: [{ did: 'did:plc:2' }], cursor: undefined },
            });

        await expect(syncFollows('did:plc:alice')).resolves.toBe(2);
        expect(getFollowsMock).toHaveBeenCalledTimes(2);
        expect(clientMock.query.mock.calls.map(c => c[0])).toEqual([
            'BEGIN',
            expect.stringContaining('DELETE FROM "SocialGraph" WHERE "observerDid" = $1'),
            expect.stringContaining('INSERT INTO "SocialGraph"'),
            'COMMIT',
        ]);
        expect(clientMock.query.mock.calls[2][1]).toEqual(['did:plc:alice', ['did:plc:1', 'did:plc:2'], true]);
        expect(clientMock.release).toHaveBeenCalledTimes(1);
    });

    it('syncs followers inside a transaction', async () => {
        getFollowersMock.mockResolvedValueOnce({
            success: true,
            data: { followers: [{ did: 'did:plc:f1' }], cursor: undefined },
        });

        await expect(syncFollowers('did:plc:alice')).resolves.toBe(1);
        expect(clientMock.query.mock.calls[1][0]).toContain('"targetDid" = $1');
        expect(clientMock.query.mock.calls[2][1]).toEqual(['did:plc:alice', ['did:plc:f1'], false]);
        expect(clientMock.release).toHaveBeenCalledTimes(1);
    });

    it('throws when getFollows or getFollowers returns success: false', async () => {
        getFollowsMock.mockResolvedValueOnce({ success: false });
        await expect(syncFollows('did:plc:alice')).rejects.toThrow('Failed to fetch follows');

        getFollowersMock.mockResolvedValueOnce({ success: false });
        await expect(syncFollowers('did:plc:alice')).rejects.toThrow('Failed to fetch followers');
        expect(poolConnectMock).not.toHaveBeenCalled();
    });

    it('rolls back and releases client when database insert fails', async () => {
        getFollowsMock.mockResolvedValueOnce({
            success: true,
            data: { follows: [{ did: 'did:plc:1' }], cursor: undefined },
        });
        clientMock.query
            .mockResolvedValueOnce({}) // BEGIN
            .mockResolvedValueOnce({}) // DELETE
            .mockRejectedValueOnce(new Error('db fail')) // INSERT
            .mockResolvedValueOnce({}); // ROLLBACK

        await expect(syncFollows('did:plc:alice')).rejects.toThrow('db fail');
        expect(clientMock.query).toHaveBeenCalledWith('ROLLBACK');
        expect(clientMock.release).toHaveBeenCalledTimes(1);
    });
});
