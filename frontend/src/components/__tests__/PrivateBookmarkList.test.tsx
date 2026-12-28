import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@/test-utils';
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
  TagSuggestion: ({ tags }: { tags: string[] }) => (
    <div data-testid="tag-suggest">{tags.join(',')}</div>
  ),
}));

vi.mock('@/components/bookmarkcard/Article', () => ({
  Article: ({
    title,
    actionSection,
  }: {
    title: string;
    actionSection?: React.ReactNode;
  }) => (
    <div data-testid="private-article-card">
      <span>{title}</span>
      {actionSection}
    </div>
  ),
}));

vi.mock('@/components/bookmarkcard/ArticleListItem', () => ({
  ArticleListItem: ({
    title,
    actionSection,
  }: {
    title: string;
    actionSection?: React.ReactNode;
  }) => (
    <div data-testid="private-article-list-item">
      <span>{title}</span>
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
  createdAt: '2026-12-28T00:00:00Z',
};

const item2: PrivateBookmarkItem = {
  uri: 'at:space/did:plc:alice/blue.rito.space.bookmark/self/2',
  rkey: '2',
  subject: 'https://example.com/2',
  comments: [{ lang: 'ja', title: 'Second Bookmark', comment: 'beta note' }],
  tags: ['news'],
  createdAt: '2026-12-28T01:00:00Z',
};

describe('PrivateBookmarkList', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    usePrivateBookmark.getState().reset();
    useXrpcAgentStore.setState({ activeDid: null });
  });

  it('fetches and renders bookmarks, toggles view mode, loads more, refreshes, and deletes', async () => {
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

    // Switch to list view
    fireEvent.click(screen.getByRole('button', { name: 'List view' }));
    expect(await screen.findAllByTestId('private-article-list-item')).toHaveLength(2);

    // Filter by search query
    fireEvent.change(screen.getByPlaceholderText('ブックマークを検索'), {
      target: { value: 'alpha' },
    });
    expect(screen.getByText('First Bookmark')).toBeInTheDocument();
    expect(screen.queryByText('Second Bookmark')).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('ブックマークを検索'), {
      target: { value: '' },
    });

    // Delete item in list view
    const deleteButtons = screen.getAllByRole('button', { name: 'Delete private bookmark' });
    fireEvent.click(deleteButtons[0]);
    const confirmDeleteButton = await screen.findByRole('button', { name: /削除する/ });
    fireEvent.click(confirmDeleteButton);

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
  });

  it('initializes space when capability status is needs_space', async () => {
    useXrpcAgentStore.setState({ activeDid: 'did:plc:alice' });
    mocks.checkSpaceCapability
      .mockResolvedValueOnce({ status: 'needs_space', message: null })
      .mockResolvedValueOnce({ status: 'ready', message: null });
    mocks.initializeSpace.mockResolvedValue({ success: true });
    mocks.listPrivateBookmarks.mockResolvedValue({ bookmarks: [], cursor: null, error: null });

    render(<PrivateBookmarkList />);

    const initButton = await screen.findByRole('button', { name: /Spaceを作成して有効化/ });
    fireEvent.click(initButton);

    await waitFor(() => {
      expect(mocks.initializeSpace).toHaveBeenCalledWith('did:plc:alice');
    });
    expect(mocks.notifyShow).toHaveBeenCalledWith(
      expect.objectContaining({ color: 'green' })
    );
    expect(await screen.findByText(/非公開のブックマークはありません/)).toBeInTheDocument();
  });

  it('triggers OAuth authorization and shows error notification on failure', async () => {
    useXrpcAgentStore.setState({ activeDid: 'did:plc:alice' });
    mocks.checkSpaceCapability.mockResolvedValue({ status: 'needs_auth', message: null });
    mocks.requestPrivateAuthorization.mockRejectedValue(new Error('oauth failed'));

    render(<PrivateBookmarkList />);

    const authButton = await screen.findByRole('button', { name: /非公開機能を認可する/ });
    fireEvent.click(authButton);

    await waitFor(() => {
      expect(mocks.requestPrivateAuthorization).toHaveBeenCalledTimes(1);
    });
    expect(mocks.notifyShow).toHaveBeenCalledWith(
      expect.objectContaining({ color: 'red', message: 'oauth failed' })
    );
  });

  it('shows error alert when fetching bookmarks rejects', async () => {
    useXrpcAgentStore.setState({ activeDid: 'did:plc:alice' });
    mocks.checkSpaceCapability.mockRejectedValue(new Error('capability failed'));

    render(<PrivateBookmarkList />);

    expect(await screen.findByText('capability failed')).toBeInTheDocument();
  });
});
