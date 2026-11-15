import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fetchSafeRemoteBytes, SafeRemoteHtmlError } from '@/logic/safeRemoteHtml';
import { GET } from '@app/api/resolveHandle/route';
vi.mock('@/logic/safeRemoteHtml', async (original) => ({
  ...await original<typeof import('@/logic/safeRemoteHtml')>(), fetchSafeRemoteBytes: vi.fn(),
}));
beforeEach(() => vi.clearAllMocks());
const request = (handle: string) => new Request(`http://localhost/api/resolveHandle?handle=${encodeURIComponent(handle)}`);
describe('resolveHandle', () => {
  it('resolves a valid handle with bounded, pinned transport and no redirects', async () => {
    vi.mocked(fetchSafeRemoteBytes).mockResolvedValue({ body: Buffer.from('did:plc:testuser123'), headers: {}, finalUrl: '' });
    const response = await GET(request('user.bsky.social'));
    expect(await response.json()).toEqual({ did: 'did:plc:testuser123' });
    expect(fetchSafeRemoteBytes).toHaveBeenCalledWith('https://user.bsky.social/.well-known/atproto-did', { maxBytes: 2048, maxRedirects: 0 });
  });
  it.each(['', 'localhost', '127.0.0.1', '[::1]', 'a.test:443', 'a.test/private', 'a@b.test', 'a.test?x', '-a.test'])('rejects malformed handle %s before transport', async handle => {
    expect((await GET(request(handle))).status).toBe(400);
    expect(fetchSafeRemoteBytes).not.toHaveBeenCalled();
  });
  it('propagates a blocked DNS destination', async () => {
    vi.mocked(fetchSafeRemoteBytes).mockRejectedValue(new SafeRemoteHtmlError('blocked', 403));
    expect((await GET(request('internal.test'))).status).toBe(403);
  });
  it('rejects a non-DID response', async () => {
    vi.mocked(fetchSafeRemoteBytes).mockResolvedValue({ body: Buffer.from('<html>hello</html>'), headers: {}, finalUrl: '' });
    expect((await GET(request('a.test'))).status).toBe(502);
  });
});
