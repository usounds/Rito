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

    it('covers relogin error, preference update errors, space failure paths, and cancel delete', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        // relogin failure
        fetchMock.mockImplementation((input) => {
            const url = String(input);
            if (url.includes('/api/oauth/login')) return Promise.resolve(new Response('err', { status: 500 }));
            return mockStatusFetch(url);
        });
        const { unmount } = render(<Auto />);
        const reloginBtn = await screen.findByRole('button', { name: messages.settings.section.user.relogin });
        await waitFor(() => expect(reloginBtn).not.toBeDisabled());
        fireEvent.click(reloginBtn);
        await waitFor(() => expect(errorSpy).toHaveBeenCalledWith('Relogin failed', expect.any(Error)));

        // changeenableAutoGenerateBookmark + saveModerationSettings errors
        fetchMock.mockImplementation((input) => {
            const url = String(input);
            if (url.includes('putPreference') && url.includes('xrpc')) return Promise.resolve(new Response('err', { status: 500 }));
            return mockStatusFetch(url);
        });
        const autoSwitch = await screen.findByRole('switch', { name: new RegExp(messages.settings.section.enableAutoGenerateBookmark.enable) });
        await waitFor(() => expect(autoSwitch).not.toBeDisabled());
        fireEvent.click(autoSwitch);
        await waitFor(() => expect(errorSpy).toHaveBeenCalledWith('Failed to update preference', 500));

        fireEvent.click(screen.getByRole('button', { name: messages.create.button.regist }));
        await waitFor(() => expect(notifyUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ color: 'red' })));

        // delete space cancel and failure
        deleteSpaceMock.mockResolvedValueOnce({ success: false });
        const leaveBtn = await screen.findByRole('button', {
            name: messages.settings.section.privateBookmark?.button?.leave || 'プライベートブックマークを退会',
        });
        fireEvent.click(leaveBtn);
        fireEvent.click(await screen.findByRole('button', {
            name: messages.settings.section.privateBookmark?.deleteModal?.cancel || 'キャンセル',
        }));
        fireEvent.click(leaveBtn);
        fireEvent.click(await screen.findByRole('button', {
            name: messages.settings.section.privateBookmark?.deleteModal?.confirm || 'Spaceを削除して退会',
        }));
        await waitFor(() => expect(notifyShowMock).toHaveBeenCalledWith(expect.objectContaining({ color: 'red' })));
        unmount();

        // initializeSpace failure + getPreference non-ok
        checkSpaceMock.mockResolvedValueOnce({ status: 'needs_space' });
        initSpaceMock.mockResolvedValueOnce({ success: false, error: 'space init failed' });
        fetchMock.mockImplementation((input) => {
            const url = String(input);
            if (url.includes('getPreference') && url.includes('xrpc')) return Promise.resolve(new Response('err', { status: 500 }));
            if (url.includes('/api/session-info')) return Promise.reject(new Error('session fail'));
            return mockStatusFetch(url);
        });
        render(<Auto />);
        const enableBtn = await screen.findByRole('button', {
            name: messages.settings.section.privateBookmark?.button?.enable || '有効化',
        });
        fireEvent.click(enableBtn);
        await waitFor(() => expect(notifyShowMock).toHaveBeenCalledWith(expect.objectContaining({ message: 'space init failed' })));
        await waitFor(() => expect(errorSpy).toHaveBeenCalledWith('Failed to fetch session info', expect.any(Error)));
    });

    it('covers fetchStatus exception, toggleLocalCategory, and unsupported space text', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        checkSpaceMock.mockResolvedValueOnce({ status: 'unsupported' });
        fetchMock.mockImplementation((input) => {
            const url = String(input);
            if (url.includes('/api/csrf')) return Promise.reject(new Error('csrf boom'));
            return mockStatusFetch(url);
        });
        const { unmount } = render(<Auto />);
        await waitFor(() => expect(errorSpy).toHaveBeenCalledWith('Error fetching status:', expect.any(Error)));
        expect(screen.getByText(
            messages.settings.section.privateBookmark?.descriptionUnsupported || 'あなたのアカウントが属するPDSは、atproto spacesに未対応です。'
        )).toBeInTheDocument();
        unmount();

        checkSpaceMock.mockResolvedValueOnce({ status: 'ready' });
        fetchMock.mockImplementation((input) => mockStatusFetch(String(input)));
        render(<Auto />);
        const unblurButtons = await screen.findAllByText(messages.settings.section.unblurModeration.options.unblur);
        fireEvent.click(unblurButtons[0]!);
        const blurButtons = await screen.findAllByText(messages.settings.section.unblurModeration.options.blur);
        fireEvent.click(blurButtons[0]!);
    });
});
