import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const resolverAllMock = vi.hoisted(() => vi.fn());
const bookmarkAllMock = vi.hoisted(() => vi.fn());

vi.mock('@/logic/HandlePrismaClient', () => ({
    escapeLike: (s: string) => s,
    models: {
        Resolver: {
            where: () => ({
                orderBy: () => ({ all: resolverAllMock }),
            }),
        },
        Bookmark: {
            where: () => ({
                orderBy: () => ({
                    include: () => ({
                        include: () => ({ all: bookmarkAllMock }),
                    }),
                }),
            }),
        },
    },
}));

import { GET } from '@app/xrpc/blue.rito.service.getSchema/route';

beforeEach(() => {
    resolverAllMock.mockReset();
    bookmarkAllMock.mockReset();
});

afterEach(() => {
    vi.restoreAllMocks();
});

const sampleBookmark = (verified: boolean) => ({
    ogp_title: verified ? 'Verified App' : 'Regular App',
    ogp_description: 'desc',
    moderation_result: null,
    tags: verified ? [{ tag: { name: 'Verified' } }] : [{ tag: { name: 'app' } }],
    comments: [{ lang: 'ja', title: 'T', comment: 'C', moderation_result: null }],
});

describe('XRPC: blue.rito.service.getSchema', () => {
    it('returns 400 when nsid is missing and 404 when resolver or bookmark is missing or schema is invalid', async () => {
        expect((await GET(new Request('https://rito.blue/xrpc/blue.rito.service.getSchema'))).status).toBe(400);

        resolverAllMock.mockResolvedValueOnce([]);
        expect((await GET(new Request('https://rito.blue/xrpc/blue.rito.service.getSchema?nsid=com.a'))).status).toBe(404);

        resolverAllMock.mockResolvedValueOnce([{ verified: true, schema: 'not-a-url' }]);
        expect((await GET(new Request('https://rito.blue/xrpc/blue.rito.service.getSchema?nsid=com.a'))).status).toBe(404);

        resolverAllMock.mockResolvedValueOnce([{ verified: true, schema: 'https://example.com/{did}/{rkey}' }]);
        bookmarkAllMock.mockResolvedValueOnce([]);
        expect((await GET(new Request('https://rito.blue/xrpc/blue.rito.service.getSchema?nsid=com.a'))).status).toBe(404);
    });

    it('prefers verified resolver and verified bookmark', async () => {
        resolverAllMock.mockResolvedValueOnce([
            { verified: false, schema: 'https://other.example/{did}/{rkey}' },
            { verified: true, schema: 'https://verified.example/{did}/{rkey}' },
        ]);
        bookmarkAllMock.mockResolvedValueOnce([sampleBookmark(false), sampleBookmark(true)]);

        const res = await GET(new Request('https://rito.blue/xrpc/blue.rito.service.getSchema?nsid=com.a'));
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.schema).toBe('https://verified.example/{did}/{rkey}');
        expect(body.ogpTitle).toBe('Verified App');
        expect(body.verified).toBe(true);
    });

    it('selects majority schema, or latest on tie, and handles DB error', async () => {
        resolverAllMock.mockResolvedValueOnce([
            { verified: false, schema: 'https://a.example/{did}/{rkey}' },
            { verified: false, schema: 'https://b.example/{did}/{rkey}' },
            { verified: false, schema: 'https://b.example/{did}/{rkey}' },
        ]);
        bookmarkAllMock.mockResolvedValueOnce([sampleBookmark(false)]);
        const majority = await (await GET(new Request('https://rito.blue/xrpc/blue.rito.service.getSchema?nsid=com.a'))).json();
        expect(majority.schema).toBe('https://b.example/{did}/{rkey}');
        expect(majority.verified).toBe(false);

        resolverAllMock.mockResolvedValueOnce([
            { verified: false, schema: 'https://latest.example/{did}/{rkey}' },
            { verified: false, schema: 'https://older.example/{did}/{rkey}' },
        ]);
        bookmarkAllMock.mockResolvedValueOnce([sampleBookmark(false)]);
        const tied = await (await GET(new Request('https://rito.blue/xrpc/blue.rito.service.getSchema?nsid=com.a'))).json();
        expect(tied.schema).toBe('https://latest.example/{did}/{rkey}');

        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        resolverAllMock.mockRejectedValueOnce(new Error('db fail'));
        expect((await GET(new Request('https://rito.blue/xrpc/blue.rito.service.getSchema?nsid=com.a'))).status).toBe(500);
        expect(errorSpy).toHaveBeenCalled();
    });
});
