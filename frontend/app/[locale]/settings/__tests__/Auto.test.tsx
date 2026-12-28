import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@/test-utils';
import messages from '@/messages/ja.json';
import type { PdsCapabilityStatus } from '@/logic/privateBookmark/types';

const notifyShowMock = vi.hoisted(() => vi.fn());
const notifyUpdateMock = vi.hoisted(() => vi.fn());
const notifyCleanMock = vi.hoisted(() => vi.fn());
const checkSpaceMock = vi.hoisted(() => vi.fn());
const initSpaceMock = vi.hoisted(() => vi.fn());
const deleteSpaceMock = vi.hoisted(() => vi.fn());
const reqAuthMock = vi.hoisted(() => vi.fn());

const xrpcState = vi.hoisted(() => ({
    isLoginProcess: false,
    userProf: { did: 'did:plc:alice', handle: 'alice.bsky.social', displayName: 'Alice' } as {
        did: string;
        handle: string;
        displayName?: string;
        avatar?: string;
    } | null,
    activeDid: 'did:plc:alice' as string | null,
}));

const prefState = vi.hoisted(() => ({
    unblurModerationCategories: ['nsfw'],
    setUnblurModerationCategories: vi.fn(),
    isHydrated: true,
}));

vi.mock('next-intl', () => ({
    useLocale: () => 'ja',
    useMessages: () => messages,
}));
vi.mock('@mantine/notifications', () => ({
    notifications: {
        show: notifyShowMock,
        update: notifyUpdateMock,
        clean: notifyCleanMock,
    },
}));
vi.mock('@/components/Authentication', () => ({
    Authentication: () => <div>AuthMock</div>,
}));
vi.mock('@/state/XrpcAgent', () => ({
    useXrpcAgentStore: (selector: (s: typeof xrpcState) => unknown) => selector(xrpcState),
}));
vi.mock('@/state/Preference', () => ({
    usePreferenceStore: (selector: (s: typeof prefState) => unknown) => selector(prefState),
}));
vi.mock('@/logic/privateBookmark/pdsClient', () => ({
    checkSpaceCapability: checkSpaceMock,
    initializeSpace: initSpaceMock,
    deletePrivateBookmarkSpace: deleteSpaceMock,
    requestPrivateAuthorization: reqAuthMock,
}));

import { Auto } from '../Auto';

const fetchMock = vi.mocked(fetch);

beforeEach(() => {
    fetchMock.mockReset();
    notifyShowMock.mockReset();
    notifyUpdateMock.mockReset();
    notifyCleanMock.mockReset();
    checkSpaceMock.mockReset().mockResolvedValue({ status: 'ready' as PdsCapabilityStatus });
    initSpaceMock.mockReset();
    deleteSpaceMock.mockReset();
    reqAuthMock.mockReset();
    xrpcState.isLoginProcess = false;
    xrpcState.userProf = { did: 'did:plc:alice', handle: 'alice.bsky.social', displayName: 'Alice' };
    xrpcState.activeDid = 'did:plc:alice';
    prefState.unblurModerationCategories = ['nsfw'];
    prefState.setUnblurModerationCategories.mockReset();
    prefState.isHydrated = true;
});

afterEach(() => {
    vi.restoreAllMocks();
});

function mockStatusFetch(url: string) {
    if (url.includes('/api/session-info')) return Promise.resolve(Response.json({ updatedAt: '2026-01-01T00:00:00.000Z' }));
    if (url.includes('/api/csrf')) return Promise.resolve(Response.json({ csrfToken: 'c1' }));
    if (url.includes('/api/oauth/getServideAuth')) return Promise.resolve(Response.json({ token: 't1' }));
    if (url.includes('getPreference')) {
        return Promise.resolve(Response.json({
            enableAutoGenerateBookmark: true,
            unblurModerationCategories: ['nsfw'],
        }));
    }
    if (url.includes('putPreference')) {
        return Promise.resolve(Response.json({ enableAutoGenerateBookmark: false }));
    }
    return Promise.resolve(Response.json({}));
}

describe('Auto settings', () => {
    it('shows login button and opens modal when logged out', async () => {
        xrpcState.userProf = null;
        xrpcState.activeDid = null;
        render(<Auto />);
        fireEvent.click(screen.getByRole('button', { name: messages.login.title }));
        expect(await screen.findByText('AuthMock')).toBeInTheDocument();
    });

    it('loads preferences, toggles auto-generate, bulk-edits and saves moderation settings', async () => {
        fetchMock.mockImplementation((input) => mockStatusFetch(String(input)));
        render(<Auto />);

        const autoSwitch = await screen.findByRole('switch', { name: new RegExp(messages.settings.section.enableAutoGenerateBookmark.enable) });
        await waitFor(() => expect(autoSwitch).not.toBeDisabled());
        expect(autoSwitch).toBeChecked();

        fireEvent.click(autoSwitch);
        await waitFor(() => expect(autoSwitch).not.toBeChecked());

        fireEvent.click(screen.getByRole('button', { name: messages.settings.section.unblurModeration.bulkAction.unblurAll }));
        fireEvent.click(screen.getByRole('button', { name: messages.settings.section.unblurModeration.bulkAction.blurAll }));

        fireEvent.click(screen.getByRole('button', { name: messages.create.button.regist }));
        await waitFor(() => expect(notifyUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ color: 'teal' })));
    });

    it('handles delete space flow when status is ready', async () => {
        fetchMock.mockImplementation((input) => mockStatusFetch(String(input)));
        deleteSpaceMock.mockResolvedValueOnce({ success: true });
        render(<Auto />);

        const leaveBtn = await screen.findByRole('button', {
            name: messages.settings.section.privateBookmark?.button?.leave || 'プライベートブックマークを退会',
        });
        fireEvent.click(leaveBtn);

        const confirmBtn = await screen.findByRole('button', {
            name: messages.settings.section.privateBookmark?.deleteModal?.confirm || 'Spaceを削除して退会',
        });
        fireEvent.click(confirmBtn);

        await waitFor(() => expect(deleteSpaceMock).toHaveBeenCalledWith('did:plc:alice'));
        expect(notifyShowMock).toHaveBeenCalledWith(expect.objectContaining({ color: 'green' }));
    });

    it('handles needs_space initialize and needs_auth authorize and error retry', async () => {
        fetchMock.mockImplementation((input) => mockStatusFetch(String(input)));
        checkSpaceMock.mockResolvedValueOnce({ status: 'needs_space' }).mockResolvedValueOnce({ status: 'ready' });
        initSpaceMock.mockResolvedValueOnce({ success: true });
        const { unmount } = render(<Auto />);

        const enableBtn = await screen.findByRole('button', {
            name: messages.settings.section.privateBookmark?.button?.enable || '有効化',
        });
        fireEvent.click(enableBtn);
        await waitFor(() => expect(initSpaceMock).toHaveBeenCalledWith('did:plc:alice'));
        unmount();

        checkSpaceMock.mockResolvedValueOnce({ status: 'needs_auth' });
        reqAuthMock.mockRejectedValueOnce(new Error('auth cancelled'));
        const { unmount: unmount2 } = render(<Auto />);
        const authBtn = await screen.findByRole('button', {
            name: messages.settings.section.privateBookmark?.button?.authorize || '非公開機能を認可する',
        });
        fireEvent.click(authBtn);
        await waitFor(() => expect(notifyShowMock).toHaveBeenCalledWith(expect.objectContaining({ message: 'auth cancelled' })));
        unmount2();

        checkSpaceMock.mockClear();
        checkSpaceMock.mockRejectedValueOnce(new Error('check boom')).mockResolvedValueOnce({ status: 'unsupported' });
        render(<Auto />);
        const retryBtn = await screen.findByRole('button', { name: '再確認' });
        fireEvent.click(retryBtn);
        await waitFor(() => expect(checkSpaceMock).toHaveBeenCalledTimes(2));
    });

    it('sets error state when getServideAuth fails on initial load', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        fetchMock.mockImplementation((input) => {
            const url = String(input);
            if (url.includes('/api/oauth/getServideAuth')) return Promise.resolve(new Response('err', { status: 403 }));
            return mockStatusFetch(url);
        });
        render(<Auto />);
        await waitFor(() => expect(errorSpy).toHaveBeenCalledWith('Failed to get service auth', 403));
    });
});
