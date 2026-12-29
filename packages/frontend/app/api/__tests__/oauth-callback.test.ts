import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '@app/api/oauth/callback/route';

const mocks = vi.hoisted(() => ({ callback: vi.fn(), authorize: vi.fn(), getProfile: vi.fn(), update: vi.fn(), signDid: vi.fn() }));
vi.mock('@/logic/HandleOauthClientNode', () => ({ getOAuthClient: async () => ({ callback: mocks.callback, authorize: mocks.authorize }) }));
vi.mock('@/logic/HandlePrismaClient', () => ({ models: { NodeOAuthSession: { where: () => ({ updateFirst: mocks.update }) } } }));
vi.mock('@atproto/api', () => ({ Agent: class { did = 'did:plc:alice'; getProfile = mocks.getProfile; } }));
vi.mock('@/logic/signedDid', () => ({ signDid: mocks.signDid }));

function request(returnTo?: string, query = 'code=example', handle?: string) {
    const req = new NextRequest(`https://rito.blue/api/oauth/callback?${query}`);
    if (returnTo !== undefined) req.cookies.set('REDIRECT_TO', returnTo);
    if (handle) req.cookies.set('HANDLE', handle);
    return req;
}

beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('NEXT_PUBLIC_URL', 'https://rito.blue');
    mocks.callback.mockResolvedValue({ session: { did: 'did:plc:alice', sub: 'did:plc:alice' } });
    mocks.update.mockResolvedValue(undefined);
    mocks.signDid.mockReturnValue('signed');
});
afterEach(() => vi.unstubAllEnvs());

describe('OAuth callback', () => {
    it.each(['/ja/my/bookmark', 'https://evil.example/'])('validates redirects after successful login: %s', async target => {
        const res = await GET(request(target));
        expect(res.headers.get('location')).toBe(target.startsWith('/') ? `https://rito.blue${target}` : 'https://rito.blue/');
        expect(res.cookies.get('USER_DID')?.value).toBe('signed');
        expect(mocks.update).toHaveBeenCalled();
    });
    it.each(['/ja/my/bookmark', 'https://evil.example/', undefined])('validates redirects after callback failure: %s', async target => {
        mocks.callback.mockRejectedValue(new Error('cancelled'));
        const res = await GET(request(target));
        expect(res.headers.get('location')).toBe(target?.startsWith('/') ? `https://rito.blue${target}` : 'https://rito.blue/');
        expect(mocks.signDid).not.toHaveBeenCalled();
    });
    it.each(['//evil.example/', '/\\evil.example', 'https://rito.blue//evil.example/', '/ja\r\n/evil'])('rejects unsafe redirect targets after successful login: %s', async target => {
        const res = await GET(request(target));
        expect(res.headers.get('location')).toBe('https://rito.blue/');
    });
    it.each(['//evil.example/', '/\\evil.example', 'https://rito.blue//evil.example/'])('rejects unsafe redirect targets after callback failure: %s', async target => {
        mocks.callback.mockRejectedValue(new Error('cancelled'));
        const res = await GET(request(target));
        expect(res.headers.get('location')).toBe('https://rito.blue/');
    });
    it.each(['https://evil.example/', 'not a handle'])('rejects invalid HANDLE cookie on consent retry: %s', async handle => {
        const res = await GET(request(undefined, 'error=consent_required', handle));
        expect(res.headers.get('location')).toBe('https://rito.blue/');
        expect(mocks.authorize).not.toHaveBeenCalled();
        expect(res.cookies.get('HANDLE')?.value).toBe('');
    });
    it.each(['javascript:alert(1)', 'http://evil.example/authorize', 'https://user:pass@pds.example/authorize'])('rejects unsafe authorize URL on consent retry: %s', async badUrl => {
        mocks.authorize.mockResolvedValue(new URL(badUrl));
        const res = await GET(request(undefined, 'error=consent_required', 'alice.example'));
        expect(res.headers.get('location')).toBe('https://rito.blue/');
    });
    it('redirects safely to home when authorize throws on consent retry', async () => {
        mocks.authorize.mockRejectedValue(new Error('authorize failed'));
        const res = await GET(request(undefined, 'error=consent_required', 'alice.example'));
        expect(res.headers.get('location')).toBe('https://rito.blue/');
    });
    it('retries consent with the remembered handle', async () => {
        mocks.authorize.mockResolvedValue(new URL('https://pds.example/authorize'));
        expect((await GET(request(undefined, 'error=consent_required', 'alice.example'))).headers.get('location')).toBe('https://pds.example/authorize');
        expect(mocks.authorize).toHaveBeenCalledWith('alice.example');
        expect((await GET(request(undefined, 'error=login_required'))).headers.get('location')).toBe('https://rito.blue/');
    });
    it('still returns a signed session when the timestamp update fails', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            mocks.update.mockRejectedValue(new Error('db'));
            const res = await GET(request());
            expect(res.cookies.get('USER_DID')?.value).toBe('signed');
            expect(log).toHaveBeenCalled();
        } finally { log.mockRestore(); }
    });
});
