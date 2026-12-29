'use client';

import { useEffect } from 'react';
import { useMyBookmark } from '@/state/MyBookmark';
import type { Bookmark } from '@/type/ApiTypes';

export function useBookmarkPolling(activeDid: string | null) {
    const setMyBookmark = useMyBookmark(state => state.setMyBookmark);

    useEffect(() => {
        if (!activeDid) return;

        let cancelled = false;
        const fetchBookmarks = async () => {
            try {
                const res = await fetch(`/xrpc/blue.rito.feed.getActorBookmarks?actor=${encodeURIComponent(activeDid)}`);
                if (!res.ok) return;

                const bookmarks: Bookmark[] = await res.json();
                if (!cancelled) setMyBookmark(bookmarks);
            } catch (error) {
                console.error('Failed to refresh bookmarks:', error);
            }
        };

        void fetchBookmarks();
        const id = setInterval(() => { void fetchBookmarks(); }, 10_000);

        return () => {
            cancelled = true;
            clearInterval(id);
        };
    }, [activeDid, setMyBookmark]);
}
