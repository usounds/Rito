import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@/test-utils';
import messages from '@/messages/ja.json';
import type { Bookmark } from '@/type/ApiTypes';

const replaceMock = vi.hoisted(() => vi.fn());
const setViewModeMock = vi.hoisted(() => vi.fn());
let currentSearch = '';
let mockViewMode: 'grid' | 'list' = 'grid';
let mockCapability = 'unsupported';

const xrpcState = vi.hoisted(() => ({
    activeDid: 'did:plc:alice' as string | null,
}));
const myBookmarkState = vi.hoisted(() => ({
    myBookmark: [] as Bookmark[],
}));

vi.mock('next/navigation', () => ({
    useRouter: () => ({ replace: replaceMock }),
    usePathname: () => '/ja/my/bookmark',
    useSearchParams: () => new URLSearchParams(currentSearch),
}));
vi.mock('next-intl', () => ({
    useLocale: () => 'ja',
    useMessages: () => messages,
}));
vi.mock('@/state/XrpcAgent', () => ({
    useXrpcAgentStore: (selector: (s: typeof xrpcState) => unknown) => selector(xrpcState),
}));
vi.mock('@/state/MyBookmark', () => ({
    useMyBookmark: (selector: (s: typeof myBookmarkState) => unknown) => selector(myBookmarkState),
}));
vi.mock('@/state/useBookmarkViewMode', () => ({
    useBookmarkViewMode: () => [mockViewMode, setViewModeMock],
}));
vi.mock('@/logic/privateBookmark/useSpaceCapability', () => ({
    useSpaceCapability: () => mockCapability,
}));
vi.mock('@/components/header/LoginButtonOrUser', () => ({
    LoginButtonOrUser: () => <button>LoginMock</button>,
}));
vi.mock('@/components/TagSuggest', () => ({
    TagSuggestion: ({ tags, setTags }: { tags: string[]; setTags: (t: string[]) => void }) => (
        <div>
            {tags.map(tag => (
                <button key={tag} onClick={() => setTags([tag])}>Tag:{tag}</button>
            ))}
        </div>
    ),
}));
vi.mock('@/components/privateBookmark/PrivateBookmarkList', () => ({
    PrivateBookmarkList: () => <div data-testid="private-list">PrivateList</div>,
}));
vi.mock('@/components/bookmarkcard/Article', () => ({
    Article: ({ title }: { title: string }) => <div data-testid="grid-item">{title}</div>,
}));
vi.mock('@/components/bookmarkcard/ArticleListItem', () => ({
    ArticleListItem: ({ title }: { title: string }) => <div data-testid="list-item">{title}</div>,
}));

import { MyBookmark } from '../MyBookmark';

const sampleBookmarks: Bookmark[] = [
    {
        uri: 'at://1',
        did: 'did:plc:alice',
        handle: 'alice.bsky.social',
        subject: 'https://example.com/1',
        tags: ['tech', 'news'],
        ogpTitle: '',
        ogpDescription: '',
        ogpImage: '',
        indexedAt: '2025-01-01T00:00:00.000Z',
        createdAt: '2025-01-01T00:00:00.000Z',
        moderations: [],
        likes: [],
        comments: [{ lang: 'ja', title: 'React入門', comment: 'とても良い', moderations: [] }],
    },
    {
        uri: 'at://2',
        did: 'did:plc:alice',
        handle: 'alice.bsky.social',
        subject: 'https://example.com/2',
        tags: ['food'],
        ogpTitle: '',
        ogpDescription: '',
        ogpImage: '',
        indexedAt: '2025-01-02T00:00:00.000Z',
        createdAt: '2025-01-02T00:00:00.000Z',
        moderations: [],
        likes: [],
        comments: [{ lang: 'en', title: 'Ramen', comment: 'Delicious', moderations: [] }],
    },
];

beforeEach(() => {
    replaceMock.mockReset();
    setViewModeMock.mockReset();
    currentSearch = '';
    mockViewMode = 'grid';
    mockCapability = 'unsupported';
    xrpcState.activeDid = 'did:plc:alice';
    myBookmarkState.myBookmark = sampleBookmarks;
});

describe('MyBookmark', () => {
    it('shows login prompt when unauthenticated and empty alert when no bookmarks', () => {
        xrpcState.activeDid = null;
        const { unmount } = render(<MyBookmark />);
        expect(screen.getByText(messages.mybookmark.login)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'LoginMock' })).toBeInTheDocument();
        unmount();

        xrpcState.activeDid = 'did:plc:alice';
        myBookmarkState.myBookmark = [];
        render(<MyBookmark />);
        expect(screen.getByText(messages.mybookmark.empty)).toBeInTheDocument();
    });

    it('filters by tag and search query and toggles grid/list view', () => {
        const { unmount } = render(<MyBookmark />);
        expect(screen.getAllByTestId('grid-item')).toHaveLength(2);

        fireEvent.click(screen.getByRole('button', { name: 'Tag:tech' }));
        expect(screen.getAllByTestId('grid-item')).toHaveLength(1);
        expect(screen.getByTestId('grid-item')).toHaveTextContent('React入門');

        const searchInput = screen.getByLabelText(messages.mybookmark.field.search.title);
        fireEvent.change(searchInput, { target: { value: 'nomatch' } });
        expect(screen.queryAllByTestId('grid-item')).toHaveLength(0);

        fireEvent.click(screen.getByRole('button', { name: 'List view' }));
        expect(setViewModeMock).toHaveBeenCalledWith('list');
        unmount();

        mockViewMode = 'list';
        render(<MyBookmark />);
        fireEvent.change(screen.getByLabelText(messages.mybookmark.field.search.title), { target: { value: 'とても良い' } });
        expect(screen.getByTestId('list-item')).toHaveTextContent('React入門');
    });

    it('switches between public and private tabs when space capability is ready', () => {
        mockCapability = 'ready';
        render(<MyBookmark />);

        const privateTab = screen.getByText(messages.mybookmark?.tab?.private || '自分のみ');
        fireEvent.click(privateTab);
        expect(screen.getByTestId('private-list')).toBeInTheDocument();
        expect(replaceMock).toHaveBeenCalledWith('/ja/my/bookmark?isPrivate=true', { scroll: false });

        const publicTab = screen.getByText(messages.mybookmark?.tab?.public || '公開');
        fireEvent.click(publicTab);
        expect(replaceMock).toHaveBeenCalledWith('/ja/my/bookmark', { scroll: false });
    });
});
