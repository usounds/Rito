import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const verifySignedDidMock = vi.hoisted(() => vi.fn());
const getOAuthClientMock = vi.hoisted(() => vi.fn());
const restoreMock = vi.hoisted(() => vi.fn());
const syncFollowsMock = vi.hoisted(() => vi.fn());
const syncFollowersMock = vi.hoisted(() => vi.fn());

vi.mock('@/logic/HandleOauthClientNode', () => ({
    verifySignedDid: verifySignedDidMock,
    getOAuthClient: getOAuthClientMock,
}));
vi.mock('@atproto/api', () => ({
    Agent: class {},
}));
vi.mock('@/logic/GraphSyncUtil', () => ({
    syncFollows: syncFollowsMock,
    syncFollowers: syncFollowersMock,
}));

import { POST } from '@app/api/graph/sync/route';

beforeEach(() => {
    verifySignedDidMock.mockReset();
    getOAuthClientMock.mockReset().mockResolvedValue({ restore: restoreMock });
    restoreMock.mockReset().mockResolvedValue({});
    syncFollowsMock.mockReset().mockResolvedValue(1);
    syncFollowersMock.mockReset().mockResolvedValue(1);
});

afterEach(() => {
    vi.restoreAllMocks();
});

function makeReq(body: unknown, cookie = 'USER_DID=signed') {
    return new NextRequest('https://rito.blue/api/graph/sync', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
        body: JSON.stringify(body),
    });
}

describe('API: /api/graph/sync', () => {
    it('returns 401 when cookie missing, signature invalid, or session restore fails', async () => {
        expect((await POST(makeReq({ type: 'follows' }, ''))).status).toBe(401);

        verifySignedDidMock.mockReturnValueOnce(null);
        expect((await POST(makeReq({ type: 'follows' }))).status).toBe(401);

        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        verifySignedDidMock.mockReturnValueOnce('did:plc:alice');
        restoreMock.mockRejectedValueOnce(new Error('expired'));
        expect((await POST(makeReq({ type: 'follows' }))).status).toBe(401);
        expect(errorSpy).toHaveBeenCalled();
    });

    it('syncs follows, followers, or both based on request type', async () => {
        verifySignedDidMock.mockReturnValue('did:plc:alice');

        expect((await POST(makeReq({ type: 'follows' }))).status).toBe(200);
        expect(syncFollowsMock).toHaveBeenCalledTimes(1);
        expect(syncFollowersMock).not.toHaveBeenCalled();

        syncFollowsMock.mockClear();
        expect((await POST(makeReq({ type: 'followers' }))).status).toBe(200);
        expect(syncFollowsMock).not.toHaveBeenCalled();
        expect(syncFollowersMock).toHaveBeenCalledTimes(1);

        syncFollowersMock.mockClear();
        expect((await POST(makeReq({ type: 'both' }))).status).toBe(200);
        expect(syncFollowsMock).toHaveBeenCalledTimes(1);
        expect(syncFollowersMock).toHaveBeenCalledTimes(1);
    });

    it('returns 500 with error message when sync throws', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        verifySignedDidMock.mockReturnValueOnce('did:plc:alice');
        syncFollowsMock.mockRejectedValueOnce(new Error('Upstream failed'));

        const res = await POST(makeReq({ type: 'follows' }));
        expect(res.status).toBe(500);
        expect(await res.text()).toBe('Upstream failed');

        verifySignedDidMock.mockReturnValueOnce('did:plc:alice');
        syncFollowersMock.mockRejectedValueOnce('string error');
        const res2 = await POST(makeReq({ type: 'followers' }));
        expect(res2.status).toBe(500);
        expect(await res2.text()).toBe('Internal Server Error');
        expect(errorSpy).toHaveBeenCalled();
    });
});
