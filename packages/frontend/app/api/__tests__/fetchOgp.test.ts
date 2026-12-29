import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const { mockFetchSafeRemoteHtml } = vi.hoisted(() => ({
    mockFetchSafeRemoteHtml: vi.fn(),
}));

vi.mock('@/logic/safeRemoteHtml', async (importOriginal) => {
    const original = await importOriginal<typeof import('@/logic/safeRemoteHtml')>();
    return {
        ...original,
        fetchSafeRemoteHtml: mockFetchSafeRemoteHtml,
    };
});

vi.mock('@/logic/HandleOauthClientNode', () => ({
    verifySignedDid: vi.fn((value: string) => value === 'did:plc:test.signature' ? 'did:plc:test' : null),
}));

import { GET } from '@app/api/fetchOgp/route';

describe('API: /api/fetchOgp', () => {
    function createRequest(url: string, authenticated = true) {
        const request = new NextRequest(url);
        if (authenticated) {
            request.cookies.set('USER_DID', 'did:plc:test.signature');
        }
        return request;
    }

    beforeEach(() => {
        vi.clearAllMocks();
        mockFetchSafeRemoteHtml.mockResolvedValue({
            html: `<title>Fallback</title>
                <meta property="og:title" content="Example &amp; Test">
                <meta property="og:description" content="Example Description">
                <meta property="og:image" content="data:image/png;base64,xyz">
                <meta property="og:image" content="/image.jpg">`,
            finalUrl: 'https://example.com/page',
        });
    });

    it('OGPデータを取得する', async () => {
        const req = createRequest('http://localhost/api/fetchOgp?url=https://example.com');
        const response = await GET(req);
        const data = await response.json();

        expect(response.status).toBe(200);
        expect(data.result.ogTitle).toBe('Example & Test');
        expect(data.result.ogDescription).toBe('Example Description');
        expect(data.result.ogImage[0].url).toBe('https://example.com/image.jpg');
        expect(data.html).toBeUndefined();
        expect(response.headers.get('Cache-Control')).toContain('no-store');
    });

    it('OGP がない場合は通常のメタデータを使い、文字数と画像のスキームを制限する', async () => {
        mockFetchSafeRemoteHtml.mockResolvedValueOnce({
            html: `<title>記事</title><meta name="description" content="${'あ'.repeat(300)}">
                <img src="javascript:void(0)"><img src="cover.jpg">`,
            finalUrl: 'https://example.org/posts/1',
        });
        const response = await GET(createRequest('http://localhost/api/fetchOgp?url=https://example.com'));
        expect((await response.json()).result).toEqual({
            ogTitle: '記事',
            ogDescription: 'あ'.repeat(255),
            ogImage: [{ url: 'https://example.org/posts/cover.jpg' }],
        });
    });

    it('urlパラメータなしは400エラー', async () => {
        const req = createRequest('http://localhost/api/fetchOgp');
        const response = await GET(req);

        expect(response.status).toBe(400);
    });

    it('取得失敗時は500エラー', async () => {
        mockFetchSafeRemoteHtml.mockRejectedValueOnce(new Error('Failed to fetch OGP'));
        const req = createRequest('http://localhost/api/fetchOgp?url=https://invalid-url.test');
        const response = await GET(req);

        expect(response.status).toBe(500);
    });

    it('未認証リクエストは401を返す', async () => {
        const req = createRequest('http://localhost/api/fetchOgp?url=https://example.com', false);

        const response = await GET(req);

        expect(response.status).toBe(401);
        expect(mockFetchSafeRemoteHtml).not.toHaveBeenCalled();
    });
});
