import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const getOAuthClientMock = vi.hoisted(() => vi.fn());
const verifySignedDidMock = vi.hoisted(() => vi.fn());
const getProfileMock = vi.hoisted(() => vi.fn());
const restoreMock = vi.hoisted(() => vi.fn());
const getTokenInfoMock = vi.hoisted(() => vi.fn());

vi.mock('@/logic/HandleOauthClientNode', () => ({
    getOAuthClient: getOAuthClientMock,
    verifySignedDid: verifySignedDidMock,
}));
vi.mock('@atproto/api', () => ({
    Agent: class {
        did = 'did:plc:alice';
        getProfile = getProfileMock;
    },
}));

import { GET } from '@app/api/me/route';

beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_URL', 'https://rito.blue');
    getOAuthClientMock.mockReset().mockResolvedValue({ restore: restoreMock });
    verifySignedDidMock.mockReset();
    getProfileMock.mockReset();
    restoreMock.mockReset().mockResolvedValue({ getTokenInfo: getTokenInfoMock });
    getTokenInfoMock.mockReset().mockResolvedValue({ scope: 'atproto' });
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
});

describe('API: /api/me', () => {
    it('returns 403 for invalid referer', async () => {
        const req = new NextRequest('https://rito.blue/api/me', {
            headers: { referer: 'https://evil.example/' },
        });
        const res = await GET(req);
        expect(res.status).toBe(403);
    });

    it('returns null profile and deletes cookie when USER_DID is missing', async () => {
        const req = new NextRequest('https://rito.blue/api/me');
        const res = await GET(req);
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ profile: null });
        expect(res.headers.get('set-cookie')).toContain('USER_DID=;');
    });

    it('returns null profile and deletes cookie when signature is invalid', async () => {
        verifySignedDidMock.mockReturnValueOnce(null);
        const req = new NextRequest('https://rito.blue/api/me', {
            headers: { cookie: 'USER_DID=bad' },
        });
        const res = await GET(req);
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ profile: null });
        expect(res.headers.get('set-cookie')).toContain('USER_DID=;');
    });

    it('returns profile and scope after retrying transient getProfile failure', async () => {
        vi.useFakeTimers();
        verifySignedDidMock.mockReturnValueOnce('did:plc:alice');
        getProfileMock
            .mockRejectedValueOnce(new Error('temporary'))
            .mockResolvedValueOnce({ data: { handle: 'alice.bsky.social' } });

        const req = new NextRequest('https://rito.blue/api/me', {
            headers: { cookie: 'USER_DID=signed', referer: 'https://rito.blue/ja' },
        });
        const promise = GET(req);
        await vi.runAllTimersAsync();
        const res = await promise;

        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({
            profile: { handle: 'alice.bsky.social' },
            scope: 'atproto',
        });
        expect(getProfileMock).toHaveBeenCalledTimes(2);
    });

    it('throws after exhausting retries', async () => {
        vi.useFakeTimers();
        verifySignedDidMock.mockReturnValueOnce('did:plc:alice');
        getProfileMock.mockRejectedValue(new Error('permanent'));

        const req = new NextRequest('https://rito.blue/api/me', {
            headers: { cookie: 'USER_DID=signed' },
        });
        const promise = GET(req);
        const expectation = expect(promise).rejects.toThrow('permanent');
        await vi.runAllTimersAsync();
        await expectation;
        expect(getProfileMock).toHaveBeenCalledTimes(3);
    });
});
