import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const bookmarkAllMock = vi.hoisted(() => vi.fn());
vi.mock('@/logic/HandlePrismaClient', () => ({
    models: {
        Bookmark: {
            where: () => ({
                include: () => ({
                    orderBy: () => ({ all: bookmarkAllMock }),
                }),
            }),
        },
    },
}));

import { GET } from '@app/api/app-bookmarks/route';

beforeEach(() => {
    bookmarkAllMock.mockReset();
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('API: /api/app-bookmarks', () => {
    it('returns 400 when nsids parameter is missing', async () => {
        const res = await GET(new NextRequest('https://rito.blue/api/app-bookmarks'));
        expect(res.status).toBe(400);
    });

    it('prefers Verified bookmark, merges tags, picks earliest created_at, and reports missing nsids', async () => {
        bookmarkAllMock.mockResolvedValueOnce([
            {
                subject: 'https://example.com/',
                ogp_title: 'Latest',
                ogp_description: 'desc latest',
                ogp_image: null,
                moderation_result: null,
                created_at: new Date('2025-05-01T00:00:00.000Z'),
                tags: [{ tag: { name: 'latest' } }],
            },
            {
                subject: 'https://example.com',
                ogp_title: 'Verified Title',
                ogp_description: 'desc verified',
                ogp_image: 'https://example.com/og.png',
                moderation_result: JSON.stringify([{ label: 'ok' }]),
                created_at: new Date('2025-01-01T00:00:00.000Z'),
                tags: [{ tag: { name: 'Verified' } }, { tag: { name: 'app' } }],
            },
        ]);

        const res = await GET(new NextRequest('https://rito.blue/api/app-bookmarks?nsids=com.example.app,org.missing.app'));
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.results['com.example.app']).toEqual({
            nsid: 'com.example.app',
            ogpTitle: 'Verified Title',
            ogpDescription: 'desc verified',
            ogpImage: 'https://example.com/og.png',
            tags: ['latest', 'Verified', 'app'],
            moderations: [{ label: 'ok' }],
            verified: true,
            indexedAt: '2025-01-01T00:00:00.000Z',
        });
        expect(body.results['org.missing.app']).toEqual({
            nsid: 'org.missing.app',
            error: 'No bookmark found',
        });
    });

    it('selects the first bookmark when none is Verified and returns 500 on error', async () => {
        bookmarkAllMock.mockResolvedValueOnce([
            {
                subject: 'https://foo.example/',
                ogp_title: 'First',
                ogp_description: 'd',
                ogp_image: null,
                moderation_result: null,
                created_at: new Date('2025-03-01T00:00:00.000Z'),
                tags: [{ tag: { name: 'tool' } }],
            },
        ]);
        const res = await GET(new NextRequest('https://rito.blue/api/app-bookmarks?nsids=example.foo.app'));
        const body = await res.json();
        expect(body.results['example.foo.app'].verified).toBe(false);
        expect(body.results['example.foo.app'].moderations).toEqual([]);

        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        bookmarkAllMock.mockRejectedValueOnce(new Error('db fail'));
        expect((await GET(new NextRequest('https://rito.blue/api/app-bookmarks?nsids=com.example.app'))).status).toBe(500);
        expect(errorSpy).toHaveBeenCalled();
    });
});
