import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const getOAuthClientMock = vi.hoisted(() => vi.fn());
const verifySignedDidMock = vi.hoisted(() => vi.fn());
const restoreMock = vi.hoisted(() => vi.fn());
const uploadBlobMock = vi.hoisted(() => vi.fn());

vi.mock('@/logic/HandleOauthClientNode', () => ({
    getOAuthClient: getOAuthClientMock,
    verifySignedDid: verifySignedDidMock,
}));
vi.mock('@atproto/api', () => ({
    Agent: class {
        uploadBlob = uploadBlobMock;
    },
}));

import { POST } from '@app/xrpc/com.atproto.repo.uploadBlob/route';

beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_URL', 'https://rito.blue');
    getOAuthClientMock.mockReset().mockResolvedValue({ restore: restoreMock });
    verifySignedDidMock.mockReset().mockReturnValue('did:plc:alice');
    restoreMock.mockReset().mockResolvedValue({});
    uploadBlobMock.mockReset();
});

afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
});

function makeReq(headers: Record<string, string> = {}) {
    return new NextRequest('https://rito.blue/xrpc/com.atproto.repo.uploadBlob', {
        method: 'POST',
        headers: {
            cookie: 'CSRF_TOKEN=t1; USER_DID=signed',
            'x-csrf-token': 't1',
            'content-type': 'image/png',
            ...headers,
        },
        body: new Uint8Array([1, 2, 3]),
    });
}

describe('XRPC: com.atproto.repo.uploadBlob', () => {
    it('rejects invalid CSRF, referer, missing cookie, and invalid signature', async () => {
        expect((await POST(makeReq({ 'x-csrf-token': 'wrong' }))).status).toBe(403);
        expect((await POST(makeReq({ referer: 'https://evil.example/' }))).status).toBe(403);
        expect((await POST(makeReq({ cookie: 'CSRF_TOKEN=t1' }))).status).toBe(401);

        verifySignedDidMock.mockReturnValueOnce(null);
        expect((await POST(makeReq())).status).toBe(401);
    });

    it('uploads blob and returns 200 on success or 500 on failure/exception', async () => {
        uploadBlobMock.mockResolvedValueOnce({ success: true, data: { blob: { ref: 'cid' } } });
        const okRes = await POST(makeReq());
        expect(okRes.status).toBe(200);
        expect(await okRes.json()).toEqual({ blob: { ref: 'cid' } });

        uploadBlobMock.mockResolvedValueOnce({ success: false, data: { error: 'bad' } });
        expect((await POST(makeReq())).status).toBe(500);

        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        uploadBlobMock.mockRejectedValueOnce(new Error('pds down'));
        const errRes = await POST(makeReq());
        expect(errRes.status).toBe(500);
        expect(await errRes.json()).toEqual({ error: 'Error: pds down' });
        expect(errorSpy).toHaveBeenCalled();
    });
});
