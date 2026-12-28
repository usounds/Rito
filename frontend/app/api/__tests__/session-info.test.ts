import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const verifySignedDidMock = vi.hoisted(() => vi.fn());
const getOAuthClientMock = vi.hoisted(() => vi.fn());
const sessionFirstMock = vi.hoisted(() => vi.fn());
const restoreMock = vi.hoisted(() => vi.fn());
const getTokenInfoMock = vi.hoisted(() => vi.fn());

vi.mock('@/logic/HandleOauthClientNode', () => ({
    verifySignedDid: verifySignedDidMock,
    getOAuthClient: getOAuthClientMock,
}));
vi.mock('@/logic/HandlePrismaClient', () => ({
    models: {
        NodeOAuthSession: {
            where: () => ({ first: sessionFirstMock }),
        },
    },
}));

import { GET } from '@app/api/session-info/route';

beforeEach(() => {
    verifySignedDidMock.mockReset();
    getOAuthClientMock.mockReset().mockResolvedValue({ restore: restoreMock });
    sessionFirstMock.mockReset();
    restoreMock.mockReset().mockResolvedValue({ getTokenInfo: getTokenInfoMock });
    getTokenInfoMock.mockReset();
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('API: /api/session-info', () => {
    it('returns 401 when cookie is missing or signature is invalid', async () => {
        expect((await GET(new NextRequest('https://rito.blue/api/session-info'))).status).toBe(401);

        verifySignedDidMock.mockReturnValueOnce(null);
        const req = new NextRequest('https://rito.blue/api/session-info', {
            headers: { cookie: 'USER_DID=bad' },
        });
        expect((await GET(req)).status).toBe(401);
    });

    it('returns 404 when session record does not exist', async () => {
        verifySignedDidMock.mockReturnValueOnce('did:plc:alice');
        sessionFirstMock.mockResolvedValueOnce(null);
        const req = new NextRequest('https://rito.blue/api/session-info', {
            headers: { cookie: 'USER_DID=signed' },
        });
        expect((await GET(req)).status).toBe(404);
    });

    it('returns session info with hasSpaceScope true when space scope is present', async () => {
        verifySignedDidMock.mockReturnValueOnce('did:plc:alice');
        sessionFirstMock.mockResolvedValueOnce({ updatedAt: '2026-01-01T00:00:00.000Z' });
        getTokenInfoMock.mockResolvedValueOnce({ scope: 'atproto space:write' });

        const req = new NextRequest('https://rito.blue/api/session-info', {
            headers: { cookie: 'USER_DID=signed' },
        });
        const res = await GET(req);
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({
            updatedAt: '2026-01-01T00:00:00.000Z',
            did: 'did:plc:alice',
            scope: 'atproto space:write',
            hasSpaceScope: true,
        });
    });

    it('falls back to empty scope when restoring token info fails', async () => {
        verifySignedDidMock.mockReturnValueOnce('did:plc:alice');
        sessionFirstMock.mockResolvedValueOnce({ updatedAt: '2026-01-01T00:00:00.000Z' });
        restoreMock.mockRejectedValueOnce(new Error('restore failed'));

        const req = new NextRequest('https://rito.blue/api/session-info', {
            headers: { cookie: 'USER_DID=signed' },
        });
        const res = await GET(req);
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({
            updatedAt: '2026-01-01T00:00:00.000Z',
            did: 'did:plc:alice',
            scope: '',
            hasSpaceScope: false,
        });
    });

    it('returns 500 when database query fails', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        verifySignedDidMock.mockReturnValueOnce('did:plc:alice');
        sessionFirstMock.mockRejectedValueOnce(new Error('db fail'));

        const req = new NextRequest('https://rito.blue/api/session-info', {
            headers: { cookie: 'USER_DID=signed' },
        });
        const res = await GET(req);
        expect(res.status).toBe(500);
        expect(errorSpy).toHaveBeenCalled();
    });
});
