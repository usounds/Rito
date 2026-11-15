import { describe, it, expect, vi, beforeEach } from 'vitest';
import sharp from 'sharp';
import { fetchSafeRemoteBytes, SafeRemoteHtmlError } from '@/logic/safeRemoteHtml';
import { GET } from '@app/api/proxyImage/route';
vi.mock('@/logic/safeRemoteHtml', async original => ({
  ...await original<typeof import('@/logic/safeRemoteHtml')>(), fetchSafeRemoteBytes: vi.fn(),
}));
beforeEach(() => vi.clearAllMocks());
const request = () => new Request('http://localhost/api/proxyImage?url=https://attacker.test/image');
const remote = (body: Buffer, type: string) => vi.mocked(fetchSafeRemoteBytes).mockResolvedValue({body, headers: {'content-type': type}, finalUrl: ''});
describe('proxyImage security', () => {
  it.each(['text/html', 'image/svg+xml'])('rejects active content %s', async type => {
    remote(Buffer.from('<script>alert(1)</script>'), type);
    expect((await GET(request())).status).toBe(415);
  });
  it('rejects markup disguised as PNG', async () => {
    remote(Buffer.from('<html><script>alert(1)</script></html>'), 'image/png');
    expect((await GET(request())).status).toBe(415);
  });
  it('rejects SVG disguised as a raster image', async () => {
    remote(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>'), 'image/png');
    expect((await GET(request())).status).toBe(415);
  });
  it('re-encodes actual image bytes and sets browser isolation headers', async () => {
    remote(await sharp({create: {width: 2, height: 2, channels: 3, background: 'red'}}).png().toBuffer(), 'image/png');
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/webp');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('content-security-policy')).toContain('sandbox');
    expect((await sharp(Buffer.from(await response.arrayBuffer())).metadata()).format).toBe('webp');
    expect(fetchSafeRemoteBytes).toHaveBeenCalledWith(expect.any(String), {maxBytes: 8 * 1024 * 1024});
  });
  it.each([403, 413, 504])('handles blocked/oversized/timed out upstream (%s)', async status => {
    vi.mocked(fetchSafeRemoteBytes).mockRejectedValue(new SafeRemoteHtmlError('rejected', status));
    expect((await GET(request())).status).toBe(status);
  });
});
