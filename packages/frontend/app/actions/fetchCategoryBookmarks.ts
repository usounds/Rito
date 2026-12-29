'use server';

import { prisma } from '@/logic/HandlePrismaClient';
import { enrichBookmarks } from '@/logic/HandleBookmark';

export async function fetchCategoryBookmarks(category: string, page: number) {
    const TAKE = 50;
    const skip = page * TAKE;

    const bookmarks = await prisma.bookmark.category(category, TAKE, skip);

    const enrichedBookmarks = await enrichBookmarks(bookmarks, prisma);
    return enrichedBookmarks;
}
