import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const getOAuthClientMock = vi.hoisted(() => vi.fn());
const verifySignedDidMock = vi.hoisted(() => vi.fn());
const restoreMock = vi.hoisted(() => vi.fn());
const getTokenInfoMock = vi.hoisted(() => vi.fn());
const getServiceAuthMock = vi.hoisted(() => vi.fn());

vi.mock('@/logic/HandleOauthClientNode', () => ({
    getOAuthClient: getOAuthClientMock,
    verifySignedDid: verifySignedDidMock,
}));
vi.mock('@atproto/api', () => ({
    Agent: class {
        com = {
            atproto: {
                server: {
                    getServiceAuth: getServiceAuthMock,
                },
            },
        };
    },
}));

import { GET } from '@app/api/oauth/getServideAuth/route';

beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_URL', 'https://rito.blue');
    getOAuthClientMock.mockReset().mockResolvedValue({ restore: restoreMock });
    verifySignedDidMock.mockReset().mockReturnValue('did:plc:alice');
    restoreMock.mockReset().mockResolvedValue({ getTokenInfo: getTokenInfoMock });
    getTokenInfoMock.mockReset().mockResolvedValue({ scope: 'include:blue.rito.permissionSet' });
    getServiceAuthMock.mockReset();
});

afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
});

function makeReq(query = '?lxm=blue.rito.preference.getPreference', csrf = true, cookie = 'CSRF_TOKEN=t1; USER_DID=signed') {
    return new NextRequest(`https://rito.blue/api/oauth/getServideAuth${query}`, {
        headers: {
            ...(csrf ? { 'x-csrf-token': 't1' } : {}),
            ...(cookie ? { cookie } : {}),
        },
    });
}

describe('API: /api/oauth/getServideAuth', () => {
    it('rejects invalid CSRF, missing cookie, invalid signature, and missing lxm', async () => {
        expect((await GET(makeReq('?lxm=a', false))).status).toBe(403);
        expect((await GET(makeReq('?lxm=a', true, 'CSRF_TOKEN=t1'))).status).toBe(401);

        verifySignedDidMock.mockReturnValueOnce(null);
        expect((await GET(makeReq('?lxm=a'))).status).toBe(401);

        expect((await GET(makeReq(''))).status).toBe(400);
    });

    it('checks rpc scope and rejects missing scope', async () => {
        getTokenInfoMock.mockResolvedValueOnce({ scope: 'atproto rpc?lxm=other.method&aud=*' });
        expect((await GET(makeReq())).status).toBe(403);

        getTokenInfoMock.mockResolvedValueOnce({ scope: 'atproto rpc?lxm=blue.rito.preference.getPreference&aud=*' });
        getServiceAuthMock.mockResolvedValueOnce({ data: { token: 'svc-token' } });
        const res = await GET(makeReq());
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ token: 'svc-token' });
        expect(res.headers.get('set-cookie')).toContain('CSRF_TOKEN=;');
    });

    it('retries when getServiceAuth throws or returns empty token', async () => {
        getServiceAuthMock
            .mockRejectedValueOnce(new Error('transient'))
            .mockResolvedValueOnce({ data: { token: '' } })
            .mockResolvedValueOnce({ data: { token: 'retry-token' } });

        const res = await GET(makeReq());
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ token: 'retry-token' });
        expect(getServiceAuthMock).toHaveBeenCalledTimes(3);
    });
});
