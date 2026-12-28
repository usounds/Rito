import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@/test-utils';
import type { Bookmark } from '@/type/ApiTypes';

const fetchCategoryBookmarksMock = vi.hoisted(() => vi.fn());
const setViewModeMock = vi.hoisted(() => vi.fn());
let mockViewMode: 'grid' | 'list' = 'grid';
let mockIntersecting = false;

vi.mock('@app/actions/fetchCategoryBookmarks', () => ({
    fetchCategoryBookmarks: fetchCategoryBookmarksMock,
}));
vi.mock('@/state/useBookmarkViewMode', () => ({
    useBookmarkViewMode: () => [mockViewMode, setViewModeMock],
}));
vi.mock('@mantine/hooks', async () => {
    const actual = await vi.importActual<typeof import('@mantine/hooks')>('@mantine/hooks');
    return {
        ...actual,
        useIntersection: () => ({ ref: () => {}, entry: { isIntersecting: mockIntersecting } }),
    };
});
vi.mock('@/components/bookmarkcard/Article', () => ({
    Article: ({ title, tags }: { title: string; tags: string[] }) => (
        <div data-testid="grid-article">{title}:{tags.join(',')}</div>
    ),
}));
vi.mock('@/components/bookmarkcard/ArticleListItem', () => ({
    ArticleListItem: ({ title, tags }: { title: string; tags: string[] }) => (
        <div data-testid="list-article">{title}:{tags.join(',')}</div>
    ),
}));

import DiscoverFeed from '../DiscoverFeed';

const makeBookmark = (overrides: Partial<Bookmark> = {}): Bookmark => ({
    uri: 'at://did:plc:1/blue.rito.feed.bookmark/1',
    did: 'did:plc:1',
    handle: 'alice.bsky.social',
    subject: 'https://example.com/article/',
    tags: ['tech'],
    ogpTitle: 'OGP Title',
    ogpDescription: 'OGP Desc',
    ogpImage: 'https://example.com/img.png',
    indexedAt: '2025-01-01T00:00:00.000Z',
    createdAt: '2025-01-01T00:00:00.000Z',
    moderations: ['mod1'],
    likes: [],
    comments: [{ lang: 'ja', title: 'タイトル1', comment: 'コメント1', moderations: [] }],
    commentCount: 1,
    ...overrides,
});

beforeEach(() => {
    vi.useFakeTimers();
    fetchCategoryBookmarksMock.mockReset();
    setViewModeMock.mockReset();
    mockViewMode = 'grid';
    mockIntersecting = false;
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe('DiscoverFeed', () => {
    it('renders grid and list view modes and switches view mode', () => {
        const { unmount } = render(
            <DiscoverFeed initialBookmarks={[makeBookmark()]} category="tech" locale="ja" />
        );
        expect(screen.getByTestId('grid-article')).toHaveTextContent('タイトル1:tech');
        fireEvent.click(screen.getByRole('button', { name: 'List view' }));
        expect(setViewModeMock).toHaveBeenCalledWith('list');
        unmount();

        mockViewMode = 'list';
        render(<DiscoverFeed initialBookmarks={[makeBookmark({ comments: [] })]} category="food" locale="ja" />);
        expect(screen.getByTestId('list-article')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Grid view' }));
        expect(setViewModeMock).toHaveBeenCalledWith('grid');
    });

    it('loads more bookmarks, skips duplicate URI, merges tags for duplicate normalized subject, and stops when empty', async () => {
        mockIntersecting = true;
        fetchCategoryBookmarksMock
            .mockResolvedValueOnce([
                makeBookmark(), // duplicate URI
                makeBookmark({
                    uri: 'at://did:plc:2/blue.rito.feed.bookmark/2',
                    subject: 'https://example.com/article?utm_source=x',
                    tags: ['Verified', 'news'],
                }),
                makeBookmark({
                    uri: 'at://did:plc:3/blue.rito.feed.bookmark/3',
                    subject: 'https://example.com/second',
                    comments: [{ lang: 'en', title: 'Second', comment: '', moderations: [] }],
                }),
            ])
            .mockResolvedValueOnce([]);

        render(<DiscoverFeed initialBookmarks={[makeBookmark()]} category="tech" locale="ja" />);

        await act(async () => {
            await vi.runAllTimersAsync();
        });

        const articles = screen.getAllByTestId('grid-article');
        expect(articles).toHaveLength(2);
        expect(articles[0]).toHaveTextContent('Verified');
        expect(articles[1]).toHaveTextContent('Second');
    });

    it('logs fetch error gracefully', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        mockIntersecting = true;
        fetchCategoryBookmarksMock.mockRejectedValueOnce(new Error('network fail'));

        render(<DiscoverFeed initialBookmarks={[makeBookmark()]} category="tech" locale="ja" />);
        await act(async () => {
            await vi.runAllTimersAsync();
        });
        expect(errorSpy).toHaveBeenCalledWith('Failed to fetch more bookmarks', expect.any(Error));
    });
});
