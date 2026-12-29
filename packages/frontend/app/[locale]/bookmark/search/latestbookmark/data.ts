import { prisma } from '@/logic/HandlePrismaClient';
import { enrichBookmarks } from '@/logic/HandleBookmark';


export type BookmarkQuery = {
    sort?: 'created' | 'updated';
    tag?: string[];
    handle?: string[];
    page?: number;
    comment?: string;
    did?: string;
    relationship?: 'following' | 'followers' | 'mutual';
    userDid?: string;
};

export async function fetchBookmarks(query: BookmarkQuery) {
    const page = query.page ?? 1;
    const take = 12;
    const skip = (page - 1) * take;
    const orderField = query.sort === 'updated' ? 'indexed_at' : 'created_at';

    const actor = query.did && decodeURIComponent(query.did);
    const did = actor && actor.startsWith('did') ? actor : undefined;
    const handles = query.handle?.filter(h => !h.startsWith('-')) ?? [];
    if (actor && !did && !handles.length) handles.push(actor);
    let dids: string[] | undefined;
    if (!did && query.relationship && query.userDid) {
        const { userDid, relationship } = query;
        if (relationship !== 'followers') {
            dids = (await prisma.socialGraph.following(userDid)).map(f => f.targetDid);
        }
        if (relationship !== 'following') {
            const following = dids && new Set(dids);
            dids = (await prisma.socialGraph.followers(userDid)).map(f => f.observerDid)
                .filter(id => !following || following.has(id));
        }
    }

    const filters = {
        did, dids, handles,
        excludeHandles: query.handle?.filter(h => h.startsWith('-')).map(h => h.slice(1)) ?? [],
        tags: query.tag?.filter(t => !t.startsWith('-')) ?? [],
        excludeTags: query.tag?.filter(t => t.startsWith('-')).map(t => t.slice(1)) ?? [],
    };
    const bookmarks = await prisma.bookmark.search(filters, orderField, take, skip);
    const totalCount = await prisma.bookmark.count(filters);
    const totalPages = Math.ceil(totalCount / take);
    const items = await enrichBookmarks(bookmarks, prisma);

    return {
        items,
        totalPages,
        totalCount,
        hasMore: page < totalPages
    };
}
