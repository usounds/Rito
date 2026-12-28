import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@/test-utils';
import messages from '@/messages/ja.json';

const pushMock = vi.hoisted(() => vi.fn());
const loaderStartMock = vi.hoisted(() => vi.fn());
const notifyShowMock = vi.hoisted(() => vi.fn());
const setViewModeMock = vi.hoisted(() => vi.fn());
const agentGetMock = vi.hoisted(() => vi.fn());

let currentSearch = 'tag=tech';
let mockViewMode: 'grid' | 'list' = 'grid';

const xrpcState = vi.hoisted(() => ({
    publicAgent: { get: agentGetMock },
    activeDid: 'did:plc:alice' as string | null,
    lastSyncedAt: 1700000000000 as number | null,
    setLastSyncedAt: vi.fn(),
    isLoginProcess: false,
}));

vi.mock('next/navigation', () => ({
    useRouter: () => ({ push: pushMock }),
    usePathname: () => '/ja/bookmark/search',
    useSearchParams: () => new URLSearchParams(currentSearch),
}));
vi.mock('next-intl', () => ({
    useMessages: () => messages,
}));
vi.mock('nextjs-toploader', () => ({
    useTopLoader: () => ({ start: loaderStartMock }),
}));
vi.mock('@mantine/notifications', () => ({
    notifications: { show: notifyShowMock },
}));
vi.mock('@/state/XrpcAgent', () => ({
    useXrpcAgentStore: (selector: (s: typeof xrpcState) => unknown) => selector(xrpcState),
}));
vi.mock('@/state/useBookmarkViewMode', () => ({
    useBookmarkViewMode: () => [mockViewMode, setViewModeMock],
}));
vi.mock('@/components/TagSuggest', () => ({
    TagSuggestion: () => <div data-testid="tag-suggest" />,
}));

import { SearchForm } from '../SearchForm';

const fetchMock = vi.mocked(fetch);

beforeEach(() => {
    vi.useFakeTimers();
    currentSearch = 'tag=tech';
    mockViewMode = 'grid';
    pushMock.mockReset();
    loaderStartMock.mockReset();
    notifyShowMock.mockReset();
    setViewModeMock.mockReset();
    agentGetMock.mockReset();
    fetchMock.mockReset().mockResolvedValue(Response.json([{ tag: 'news', count: 3 }]));
    xrpcState.activeDid = 'did:plc:alice';
    xrpcState.lastSyncedAt = 1700000000000;
    xrpcState.setLastSyncedAt.mockReset();
    Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe('SearchForm', () => {
    it('fetches related tags, submits query with comment priority, copies URL, and toggles view mode', async () => {
        render(<SearchForm locale="ja" defaultTags={['tech']} />);

        await act(async () => {
            await vi.runOnlyPendingTimersAsync();
        });
        expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/xrpc/blue.rito.feed.getLatestBookmarkTag?tags=tech'));

        fireEvent.click(screen.getByLabelText(messages.search.field.commentpriority.title));
        fireEvent.click(screen.getByRole('button', { name: messages.search.button.search }));
        expect(loaderStartMock).toHaveBeenCalled();
        expect(pushMock).toHaveBeenCalledWith('/ja/bookmark/search?tag=tech&comment=ogp');

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: messages.search.button.urlcopy }));
        });
        expect(navigator.clipboard.writeText).toHaveBeenCalledWith(expect.stringContaining('/ja/bookmark/search?tag=tech'));
        expect(screen.getByRole('button', { name: messages.search.button.urlcopyed })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'List view' }));
        expect(setViewModeMock).toHaveBeenCalledWith('list');
    });

    it('supports specified handles with typeahead and relationship sync success/error', async () => {
        currentSearch = 'handle=alice.bsky.social';
        agentGetMock.mockResolvedValueOnce({ ok: true, data: { actors: [{ handle: 'bob.bsky.social' }] } });
        const { unmount } = render(<SearchForm locale="ja" />);
        await act(async () => {
            await vi.runOnlyPendingTimersAsync();
        });

        const handleInput = screen.getByPlaceholderText(messages.search.field.user.placeholder);
        fireEvent.input(handleInput, { target: { value: 'bob' } });
        await act(async () => {
            await Promise.resolve();
        });
        expect(agentGetMock).toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: messages.search.button.search }));
        expect(pushMock).toHaveBeenCalledWith('/ja/bookmark/search?handle=alice.bsky.social');
        unmount();

        // relationship=following sync success & error
        currentSearch = 'relationship=following';
        fetchMock
            .mockResolvedValueOnce(Response.json([{ tag: 'Verified', count: 1 }])) // related tags
            .mockResolvedValueOnce(Response.json({ success: true })) // sync ok
            .mockResolvedValueOnce(new Response('err', { status: 500 })); // sync fail
        vi.useRealTimers();
        render(<SearchForm locale="ja" />);

        const syncBtn = await screen.findByRole('button', { name: messages.search.field.sync.button });
        fireEvent.click(syncBtn);
        await waitFor(() => expect(xrpcState.setLastSyncedAt).toHaveBeenCalled());
        expect(notifyShowMock).toHaveBeenCalledWith(expect.objectContaining({ color: 'teal' }));

        fireEvent.click(syncBtn);
        await waitFor(() => expect(notifyShowMock).toHaveBeenCalledWith(expect.objectContaining({ color: 'red' })));

        // Empty handle input clears suggestions and clipboard failure logs error
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.mocked(navigator.clipboard.writeText).mockRejectedValueOnce(new Error('denied'));
        fireEvent.click(screen.getByRole('button', { name: messages.search.button.urlcopy }));
        await waitFor(() => expect(errorSpy).toHaveBeenCalled());
    });
});
