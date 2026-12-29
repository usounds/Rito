import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LatestBookmark } from '../LatestBookmark';

const fetchBookmarks = vi.hoisted(() => vi.fn());
vi.mock('../data', () => ({ fetchBookmarks }));
vi.mock('@/components/InfiniteBookmarkList', () => ({ InfiniteBookmarkList: () => null }));

beforeEach(() => { fetchBookmarks.mockReset().mockResolvedValue({ items: [], hasMore: false }); });

describe('latest bookmarks', () => {
    it('passes the requested page and filters to the bookmark query', async () => {
        const result = await LatestBookmark({ params: { locale: 'ja' }, searchParams: { page: '2', tag: ['tech'], sort: 'updated' } });
        expect(fetchBookmarks).toHaveBeenCalledWith(expect.objectContaining({ page: 2, tag: ['tech'], sort: 'updated' }));
        expect(result.props.locale).toBe('ja');
    });
    it('uses page one when omitted', async () => {
        await LatestBookmark({ params: { locale: 'en' } });
        expect(fetchBookmarks).toHaveBeenCalledWith(expect.objectContaining({ page: 1 }));
    });
});
