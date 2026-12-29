"use client";
import { useCallback, useSyncExternalStore } from 'react';

export type BookmarkViewMode = 'grid' | 'list';

const VIEW_MODE_KEY = 'rito_bookmark_view_mode';
const VIEW_MODE_EVENT = 'rito_view_mode_changed';

function subscribe(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener(VIEW_MODE_EVENT, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(VIEW_MODE_EVENT, callback);
  };
}

function getSnapshot(): BookmarkViewMode {
  if (typeof window === 'undefined') return 'grid';
  const saved = localStorage.getItem(VIEW_MODE_KEY);
  return saved === 'list' ? 'list' : 'grid';
}

function getServerSnapshot(): BookmarkViewMode {
  return 'grid';
}

/**
 * ブラウザの localStorage に保存された表示モード（grid / list）と同期するフック
 */
export function useBookmarkViewMode() {
  const viewMode = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const setViewMode = useCallback((mode: BookmarkViewMode) => {
    localStorage.setItem(VIEW_MODE_KEY, mode);
    window.dispatchEvent(new Event(VIEW_MODE_EVENT));
  }, []);

  return [viewMode, setViewMode] as const;
}
