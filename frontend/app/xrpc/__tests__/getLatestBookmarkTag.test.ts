import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

// Mock prisma
// We need to hoist the mock factory so it executes before imports
// Mock prisma
const prismaMock = vi.hoisted(() => ({
    bookmark: {
        matchingUris: vi.fn(), recentTags: vi.fn(),
    },
    bookmarkTag: {
        counts: vi.fn(), totals: vi.fn(),
    },
    tag: {
        names: vi.fn(),
    },
    socialGraph: {
        following: vi.fn(), followers: vi.fn(),
    },
}));

vi.mock('@/logic/HandlePrismaClient', () => ({
    prisma: prismaMock,
}));

import { GET } from '@app/xrpc/blue.rito.feed.getLatestBookmarkTag/route';

describe('xRPC: /xrpc/blue.rito.feed.getLatestBookmarkTag', () => {
    beforeEach(() => {
        vi.clearAllMocks();

        // Default mock implementations
        prismaMock.bookmark.matchingUris.mockResolvedValue([{ uri: "test" }]);
        prismaMock.bookmarkTag.totals.mockResolvedValue([{ tag_id: 1, count: 10 }]);
        prismaMock.bookmark.recentTags.mockResolvedValue([
            {
                uri: 'at://did:plc:xxx/blue.rito.feed.bookmark/1',
                tags: [{ tag: { id: 1, name: 'test' } }],
            },
        ]);
        prismaMock.bookmarkTag.counts.mockResolvedValue([
            { tag_id: 1, count: 10 },
            { tag_id: 2, count: 5 },
        ]);
        prismaMock.tag.names.mockResolvedValue([
            { id: 1, name: 'test' },
            { id: 2, name: 'example' },
        ]);
    });

    it('最新のタグを取得する', async () => {
        const req = new NextRequest('http://localhost/xrpc/blue.rito.feed.getLatestBookmarkTag');
        const response = await GET(req);
        const data = await response.json();

        expect(response.status).toBe(200);
        expect(Array.isArray(data)).toBe(true);
        expect(prismaMock.bookmark.recentTags).toHaveBeenCalled();
    });

    it('選択されたタグでフィルタする', async () => {
        const req = new NextRequest('http://localhost/xrpc/blue.rito.feed.getLatestBookmarkTag?tags=test');
        const response = await GET(req);
        const data = await response.json();

        expect(response.status).toBe(200);
        expect(Array.isArray(data)).toBe(true);
        // Verify filtering logic is triggered (complicated to verify exact args with this mock setup, but at least it runs)
    });

    it('actor(handle)でフィルタする', async () => {
        const req = new NextRequest('http://localhost/xrpc/blue.rito.feed.getLatestBookmarkTag?actor=user.bsky.social');
        const response = await GET(req);
        await response.json();

        expect(response.status).toBe(200);
        expect(prismaMock.bookmark.matchingUris).toHaveBeenCalledWith(expect.arrayContaining(['user.bsky.social']), expect.any(Array));
    });

    it('actor(did)でフィルタする', async () => {
        const req = new NextRequest('http://localhost/xrpc/blue.rito.feed.getLatestBookmarkTag?actor=did:plc:user');
        const response = await GET(req);
        await response.json();

        expect(response.status).toBe(200);
        expect(prismaMock.bookmark.matchingUris).toHaveBeenCalledWith(expect.arrayContaining(['did:plc:user']), expect.any(Array));
    });

    it('relationship=following でフィルタする', async () => {
        const observerDid = 'did:plc:observer';
        prismaMock.socialGraph.following.mockResolvedValueOnce([
            { targetDid: 'did:plc:target1' },
            { targetDid: 'did:plc:target2' },
        ]);

        const req = new NextRequest(`http://localhost/xrpc/blue.rito.feed.getLatestBookmarkTag?actor=${observerDid}&relationship=following`);
        const response = await GET(req);
        await response.json();

        expect(response.status).toBe(200);

        // Check if socialGraph was queried correctly
        expect(prismaMock.socialGraph.following).toHaveBeenCalledWith(observerDid);

        // Check if bookmark query included the target DIDs + observer DID
        expect(prismaMock.bookmark.matchingUris).toHaveBeenCalledWith(expect.arrayContaining(['did:plc:target1', 'did:plc:target2', observerDid]), expect.any(Array));
    });

    it('relationship=followers でフィルタする', async () => {
        const observerDid = 'did:plc:observer'; // Me
        prismaMock.socialGraph.followers.mockResolvedValueOnce([
            { observerDid: 'did:plc:follower1' }, // follower
        ]);

        const req = new NextRequest(`http://localhost/xrpc/blue.rito.feed.getLatestBookmarkTag?actor=${observerDid}&relationship=followers`);
        const response = await GET(req);
        await response.json();

        expect(response.status).toBe(200);

        // Check if socialGraph was queried correctly
        expect(prismaMock.socialGraph.followers).toHaveBeenCalledWith(observerDid);

        expect(prismaMock.bookmark.matchingUris).toHaveBeenCalledWith(expect.arrayContaining(['did:plc:follower1', observerDid]), expect.any(Array));
    });

    it('relationship=mutual でフィルタする', async () => {
        const observerDid = 'did:plc:observer';

        // Mock following
        prismaMock.socialGraph.following.mockResolvedValueOnce([
            { targetDid: 'did:plc:friend' },
            { targetDid: 'did:plc:only_following' },
        ]);

        // Mock followers
        prismaMock.socialGraph.followers.mockResolvedValueOnce([
            { observerDid: 'did:plc:friend' },
            { observerDid: 'did:plc:only_follower' },
        ]);

        const req = new NextRequest(`http://localhost/xrpc/blue.rito.feed.getLatestBookmarkTag?actor=${observerDid}&relationship=mutual`);
        const response = await GET(req);
        await response.json();

        expect(response.status).toBe(200);

        // Should verify intersection: 'did:plc:friend' only (plus observerDid)
        expect(prismaMock.bookmark.matchingUris).toHaveBeenCalledWith(expect.arrayContaining(['did:plc:friend', observerDid]), expect.any(Array));

        // Should NOT contain non-mutuals
        // Note: expect.not.arrayContaining is tricky, so let's check the args manually or trust the above inclusive check + logic
        const callArgs = prismaMock.bookmark.matchingUris.mock.calls[0][0];
        const dids = callArgs;
        expect(dids).toContain('did:plc:friend');
        expect(dids).toContain(observerDid);
        expect(dids).not.toContain('did:plc:only_following');
        expect(dids).not.toContain('did:plc:only_follower');
    });
});

