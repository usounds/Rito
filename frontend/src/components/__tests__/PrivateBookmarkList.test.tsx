import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@/test-utils';
import messages from '@/messages/ja.json';
import { useXrpcAgentStore } from '@/state/XrpcAgent';
import { usePrivateBookmark } from '@/state/PrivateBookmark';
import type { PrivateBookmarkItem } from '@/logic/privateBookmark/types';

const mocks = vi.hoisted(() => ({
  checkSpaceCapability: vi.fn(),
  initializeSpace: vi.fn(),
  listPrivateBookmarks: vi.fn(),
  deletePrivateBookmarkRecord: vi.fn(),
  requestPrivateAuthorization: vi.fn(),
  notifyShow: vi.fn(),
}));

vi.mock('next-intl', () => ({
  useLocale: () => 'ja',
  useMessages: () => messages,
}));

vi.mock('@mantine/notifications', () => ({
  notifications: { show: mocks.notifyShow },
}));

vi.mock('@/logic/privateBookmark/pdsClient', () => ({
  checkSpaceCapability: mocks.checkSpaceCapability,
  initializeSpace: mocks.initializeSpace,
  listPrivateBookmarks: mocks.listPrivateBookmarks,
  deletePrivateBookmarkRecord: mocks.deletePrivateBookmarkRecord,
  requestPrivateAuthorization: mocks.requestPrivateAuthorization,
}));

vi.mock('@/components/TagSuggest', () => ({
  TagSuggestion: ({
    tags,
    setTags,
  }: {
    tags: string[];
    setTags: (tags: string[]) => void;
  }) => (
    <button data-testid="tag-suggest" onClick={() => setTags(['dev'])}>
      {tags.join(',')}
    </button>
  ),
}));

vi.mock('@/components/bookmarkcard/Article', () => ({
  Article: ({
    title,
    badge,
    actionSection,
  }: {
    title: string;
    badge?: React.ReactNode;
    actionSection?: React.ReactNode;
  }) => (
    <div data-testid="private-article-card">
      <span>{title}</span>
      {badge}
      {actionSection}
    </div>
  ),
}));

vi.mock('@/components/bookmarkcard/ArticleListItem', () => ({
  ArticleListItem: ({
    title,
    badge,
    actionSection,
  }: {
    title: string;
    badge?: React.ReactNode;
    actionSection?: React.ReactNode;
  }) => (
    <div data-testid="private-article-list-item">
      <span>{title}</span>
      {badge}
      {actionSection}
    </div>
  ),
}));

import { PrivateBookmarkList } from '../privateBookmark/PrivateBookmarkList';

const item1: PrivateBookmarkItem = {
  uri: 'at:space/did:plc:alice/blue.rito.space.bookmark/self/1',
  rkey: '1',
  subject: 'https://example.com/1',
  comments: [{ lang: 'ja', title: 'First Bookmark', comment: 'alpha note' }],
  tags: ['dev'],
  ogpImage: 'https://example.com/ogp.png',
  createdAt: '2026-12-28T00:00:00Z',
};

const item2: PrivateBookmarkItem = {
  uri: 'at:space/did:plc:alice/blue.rito.space.bookmark/self/2',
  rkey: '2',
  subject: 'https://example.com/2',
  comments: [{ lang: 'en', title: 'Second Bookmark' }],
  tags: ['news'],
  createdAt: '2026-12-28T01:00:00Z',
};

describe('PrivateBookmarkList', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    window.localStorage.clear();
    usePrivateBookmark.getState().reset();
    useXrpcAgentStore.setState({ activeDid: null });
  });

  it('fetches and renders bookmarks, filters, toggles views, paginates, refreshes, and deletes', async () => {
    useXrpcAgentStore.setState({ activeDid: 'did:plc:alice' });
    mocks.checkSpaceCapability.mockResolvedValue({ status: 'ready', message: null });
    mocks.listPrivateBookmarks
      .mockResolvedValueOnce({ bookmarks: [item1], cursor: 'cursor-1', error: null })
      .mockResolvedValueOnce({ bookmarks: [item2], cursor: null, error: null })
      .mockResolvedValueOnce({ bookmarks: [item1, item2], cursor: null, error: null });
    mocks.deletePrivateBookmarkRecord.mockResolvedValue({ success: true, error: null });

    render(<PrivateBookmarkList />);

    expect(await screen.findByText('First Bookmark')).toBeInTheDocument();
    expect(screen.getAllByTestId('private-article-card')).toHaveLength(1);

    // Load more pagination
    fireEvent.click(screen.getByRole('button', { name: /さらに読み込む/ }));
    expect(await screen.findByText('Second Bookmark')).toBeInTheDocument();
    expect(mocks.listPrivateBookmarks).toHaveBeenCalledWith('did:plc:alice', 'cursor-1');

    // Switch to list view and back to grid view
    fireEvent.click(screen.getByRole('button', { name: 'List view' }));
    expect(await screen.findAllByTestId('private-article-list-item')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Grid view' }));
    expect(await screen.findAllByTestId('private-article-card')).toHaveLength(2);

    // Filter by tag and search query
    fireEvent.click(screen.getByTestId('tag-suggest'));
    expect(screen.getByText('First Bookmark')).toBeInTheDocument();
    expect(screen.queryByText('Second Bookmark')).not.toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('検索する単語を入力'), {
      target: { value: 'alpha' },
    });
    expect(screen.getByText('First Bookmark')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('検索する単語を入力'), {
      target: { value: '' },
    });

    // Delete item in grid view
    const deleteButtons = screen.getAllByRole('button', { name: 'Delete private bookmark' });
    fireEvent.click(deleteButtons[0]);
    fireEvent.click(await screen.findByRole('button', { name: /削除する/ }));

    await waitFor(() => {
      expect(mocks.deletePrivateBookmarkRecord).toHaveBeenCalledWith('did:plc:alice', '1');
    });
    await waitFor(() => {
      expect(screen.queryByText('First Bookmark')).not.toBeInTheDocument();
    });
    expect(mocks.notifyShow).toHaveBeenCalledWith(
      expect.objectContaining({ color: 'blue' })
    );

    // Refresh
    fireEvent.click(screen.getByRole('button', { name: 'Refresh private bookmarks' }));
    await waitFor(() => {
      expect(mocks.listPrivateBookmarks).toHaveBeenCalledTimes(3);
    });

    // Clear activeDid resets store
    act(() => {
      useXrpcAgentStore.setState({ activeDid: null });
    });
    await waitFor(() => {
      expect(usePrivateBookmark.getState().bookmarks).toEqual([]);
    });
  });

  it('handles space initialization success and failure', async () => {
    useXrpcAgentStore.setState({ activeDid: 'did:plc:alice' });
    mocks.checkSpaceCapability
      .mockResolvedValueOnce({ status: 'needs_space', message: null })
      .mockResolvedValueOnce({ status: 'ready', message: null });
    mocks.initializeSpace
      .mockResolvedValueOnce({ success: false, error: 'create failed' })
      .mockResolvedValueOnce({ success: true });
    mocks.listPrivateBookmarks.mockResolvedValue({ bookmarks: [], cursor: null, error: null });

    render(<PrivateBookmarkList />);

    const initButton = await screen.findByRole('button', { name: /Spaceを作成して有効化/ });
    fireEvent.click(initButton);

    await waitFor(() => {
      expect(mocks.notifyShow).toHaveBeenCalledWith(
        expect.objectContaining({ color: 'red', message: 'create failed' })
      );
    });

    fireEvent.click(initButton);
    await waitFor(() => {
      expect(mocks.notifyShow).toHaveBeenCalledWith(
        expect.objectContaining({ color: 'green' })
      );
    });
    expect(await screen.findByText(/非公開のブックマークはありません/)).toBeInTheDocument();
  });

  it('handles OAuth authorization success and failure', async () => {
    useXrpcAgentStore.setState({ activeDid: 'did:plc:alice' });
    mocks.checkSpaceCapability.mockResolvedValue({ status: 'needs_auth', message: null });
    mocks.requestPrivateAuthorization
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('oauth failed'));

    render(<PrivateBookmarkList />);

    const authButton = await screen.findByRole('button', { name: /非公開機能を認可する/ });
    fireEvent.click(authButton);
    await waitFor(() => {
      expect(mocks.requestPrivateAuthorization).toHaveBeenCalledTimes(1);
    });

    fireEvent.click(authButton);
    await waitFor(() => {
      expect(mocks.notifyShow).toHaveBeenCalledWith(
        expect.objectContaining({ color: 'red', message: 'oauth failed' })
      );
    });
  });

  it('handles fetch errors, load-more errors, delete failure, and capability rejection', async () => {
    useXrpcAgentStore.setState({ activeDid: 'did:plc:alice' });
    mocks.checkSpaceCapability
      .mockResolvedValueOnce({ status: 'ready', message: null })
      .mockResolvedValueOnce({ status: 'ready', message: null })
      .mockRejectedValueOnce(new Error('capability failed'));
    mocks.listPrivateBookmarks
      .mockResolvedValueOnce({ bookmarks: [], cursor: null, error: 'initial fetch failed' })
      .mockResolvedValueOnce({ bookmarks: [item1], cursor: 'cursor-2', error: null })
      .mockResolvedValueOnce({ bookmarks: [], cursor: null, error: 'load more failed' });
    mocks.deletePrivateBookmarkRecord.mockResolvedValue({ success: false, error: 'delete error' });

    render(<PrivateBookmarkList />);

    expect(await screen.findByText('initial fetch failed')).toBeInTheDocument();

    // Refresh succeeds with 1 item and cursor
    fireEvent.click(screen.getByRole('button', { name: 'Refresh private bookmarks' }));
    expect(await screen.findByText('First Bookmark')).toBeInTheDocument();

    // Load more returns error
    fireEvent.click(screen.getByRole('button', { name: /さらに読み込む/ }));
    expect(await screen.findByText('load more failed')).toBeInTheDocument();

    // Delete fails
    fireEvent.click(screen.getByRole('button', { name: 'Delete private bookmark' }));
    fireEvent.click(await screen.findByRole('button', { name: /削除する/ }));
    await waitFor(() => {
      expect(mocks.notifyShow).toHaveBeenCalledWith(
        expect.objectContaining({ color: 'red', message: 'delete error' })
      );
    });

    // Refresh throws
    fireEvent.click(screen.getByRole('button', { name: 'Refresh private bookmarks' }));
    expect(await screen.findByText('capability failed')).toBeInTheDocument();
  });
});
