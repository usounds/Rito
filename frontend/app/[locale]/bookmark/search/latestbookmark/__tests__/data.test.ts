import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock prisma - must be defined before vi.mock
vi.mock('@/logic/HandlePrismaClient', () => ({
    prisma: {
        bookmark: {
            search: vi.fn().mockResolvedValue([]),
            count: vi.fn().mockResolvedValue(0),
        },
    },
}));

vi.mock('@/logic/HandleBookmark', () => ({
    enrichBookmarks: vi.fn().mockImplementation(async (bookmarks) => bookmarks.map((b: Record<string, unknown>) => ({
        uri: b.uri,
        subject: b.subject,
        handle: b.handle ?? '',
        ogpTitle: b.ogp_title ?? '',
        ogpDescription: b.ogp_description ?? '',
        ogpImage: b.ogp_image ?? '',
        createdAt: new Date().toISOString(),
        indexedAt: new Date().toISOString(),
        moderations: [],
        comments: b.comments ?? [],
        tags: [],
        likes: [],
        commentCount: 0,
    }))),
}));

import { fetchBookmarks } from '../data';
import { prisma } from '@/logic/HandlePrismaClient';

const mockSearch = vi.mocked(prisma.bookmark.search);
const mockCount = vi.mocked(prisma.bookmark.count);

describe('latestbookmark/data.ts - fetchBookmarks', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockSearch.mockResolvedValue([]);
        mockCount.mockResolvedValue(0);
    });

    it('デフォルトパラメータでブックマークを取得', async () => {
        const result = await fetchBookmarks({});

        expect(result.items).toEqual([]);
        expect(result.totalPages).toBe(0);
        expect(result.totalCount).toBe(0);
        expect(result.hasMore).toBe(false);
    });

    it('ページネーションが正しく動作', async () => {
        mockCount.mockResolvedValue(24);
        mockSearch.mockResolvedValue([{
            uri: 'test',
            subject: 'https://example.com',
            did: 'did:plc:test',
            handle: 'user.bsky.social',
            ogp_title: 'Test',
            ogp_description: 'Desc',
            ogp_image: null,
            created_at: new Date(),
            indexed_at: new Date(),
            moderation_result: null,
            comments: [],
            tags: []
        }] as never);

        const result = await fetchBookmarks({ page: 1 });

        expect(result.totalPages).toBe(2);
        expect(result.hasMore).toBe(true);
    });

    it('タグフィルタが正しく適用される', async () => {
        await fetchBookmarks({ tag: ['test'] });

        expect(mockSearch.mock.calls[0][0]).toMatchObject({ tags: ['test'] });
    });

    it('除外タグ（-prefix）が正しく処理される', async () => {
        await fetchBookmarks({ tag: ['-excluded'] });

        expect(mockSearch.mock.calls[0][0]).toMatchObject({ excludeTags: ['excluded'] });
    });

    it('ハンドルフィルタが正しく適用される', async () => {
        await fetchBookmarks({ handle: ['user.bsky.social'] });

        expect(mockSearch.mock.calls[0][0]).toMatchObject({ handles: ['user.bsky.social'] });
    });

    it('除外ハンドル（-prefix）が正しく処理される', async () => {
        await fetchBookmarks({ handle: ['-excluded.user'] });

        expect(mockSearch.mock.calls[0][0]).toMatchObject({ excludeHandles: ['excluded.user'] });
    });

    it('DIDフィルタが正しく適用される（did:で始まる場合）', async () => {
        await fetchBookmarks({ did: 'did:plc:testuser' });

        expect(mockSearch.mock.calls[0][0]).toMatchObject({ did: 'did:plc:testuser' });
    });

    it('DID以外の場合はhandle検索に変換', async () => {
        await fetchBookmarks({ did: 'user.bsky.social' });

        expect(mockSearch.mock.calls[0][0]).toMatchObject({ handles: ['user.bsky.social'] });
    });

    it('ソート順がupdatedの場合indexed_atでソート', async () => {
        await fetchBookmarks({ sort: 'updated' });

        expect(mockSearch.mock.calls[0][1]).toBe('indexed_at');
    });

    it('デフォルトソートはcreated_at', async () => {
        await fetchBookmarks({});

        expect(mockSearch.mock.calls[0][1]).toBe('created_at');
    });
});
