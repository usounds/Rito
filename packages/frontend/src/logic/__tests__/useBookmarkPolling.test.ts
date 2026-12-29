import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useMyBookmark } from '@/state/MyBookmark';
import { useBookmarkPolling } from '../useBookmarkPolling';

const fetchMock = vi.mocked(fetch);

beforeEach(() => {
    fetchMock.mockReset();
    useMyBookmark.getState().setMyBookmark([]);
});

afterEach(() => vi.useRealTimers());

describe('bookmark polling', () => {
    it('does not request bookmarks without a session', () => {
        renderHook(() => useBookmarkPolling(null));
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('loads and refreshes the signed-in account every ten seconds', async () => {
        vi.useFakeTimers();
        fetchMock.mockResolvedValueOnce(Response.json([{ uri: 'first' }])).mockResolvedValueOnce(Response.json([{ uri: 'second' }]));
        const { unmount } = renderHook(() => useBookmarkPolling('did:plc:alice'));
        await act(async () => vi.advanceTimersByTimeAsync(0));
        expect(useMyBookmark.getState().myBookmark).toEqual([{ uri: 'first' }]);
        expect(fetchMock).toHaveBeenCalledWith('/xrpc/blue.rito.feed.getActorBookmarks?actor=did%3Aplc%3Aalice');
        await act(async () => vi.advanceTimersByTimeAsync(10_000));
        expect(useMyBookmark.getState().myBookmark).toEqual([{ uri: 'second' }]);
        unmount();
        await vi.advanceTimersByTimeAsync(20_000);
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('preserves the current bookmarks on HTTP and network errors', async () => {
        vi.useFakeTimers();
        const log = vi.spyOn(console, 'error').mockImplementation(() => {});
        fetchMock.mockResolvedValueOnce(Response.json([{ uri: 'first' }])).mockResolvedValueOnce(Response.json({}, { status: 503 })).mockRejectedValueOnce(new Error('offline'));
        const { unmount } = renderHook(() => useBookmarkPolling('did:plc:alice'));
        try {
            await act(async () => vi.advanceTimersByTimeAsync(20_000));
            expect(useMyBookmark.getState().myBookmark).toEqual([{ uri: 'first' }]);
            expect(log).toHaveBeenCalledWith('Failed to refresh bookmarks:', expect.any(Error));
        } finally {
            unmount();
            log.mockRestore();
        }
    });

    it('discards an in-flight response after switching accounts', async () => {
        let finish!: (response: Response) => void;
        fetchMock.mockReturnValueOnce(new Promise(resolve => { finish = resolve; })).mockResolvedValueOnce(Response.json([{ uri: 'new' }]));
        const { rerender } = renderHook(({ did }) => useBookmarkPolling(did), { initialProps: { did: 'did:plc:alice' } });
        rerender({ did: 'did:plc:bob' });
        await waitFor(() => expect(useMyBookmark.getState().myBookmark).toEqual([{ uri: 'new' }]));
        await act(async () => finish(Response.json([{ uri: 'old' }])));
        expect(useMyBookmark.getState().myBookmark).toEqual([{ uri: 'new' }]);
    });
});
