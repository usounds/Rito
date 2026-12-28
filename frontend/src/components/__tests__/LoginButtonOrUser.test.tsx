import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@/test-utils';
import messages from '@/messages/ja.json';
import { SCOPE } from '@/type/OauthConstants';

const routerPushMock = vi.hoisted(() => vi.fn());
const loaderDoneMock = vi.hoisted(() => vi.fn());
const loaderStartMock = vi.hoisted(() => vi.fn());
const notifyShowMock = vi.hoisted(() => vi.fn());
const notifyCleanMock = vi.hoisted(() => vi.fn());
const resolveHttpMock = vi.hoisted(() => vi.fn());
const resolveDoHMock = vi.hoisted(() => vi.fn());
const useBookmarkPollingMock = vi.hoisted(() => vi.fn());

let mockPathname = '/ja/about';

const xrpcState = vi.hoisted(() => ({
    activeDid: null as string | null,
    isLoginProcess: false,
    userProf: null as { did: string; handle: string; displayName?: string; avatar?: string } | null,
    handle: null as string | null,
    setIsLoginProcess: vi.fn(),
    setActiveDid: vi.fn(),
    setUserProf: vi.fn(),
    setHandle: vi.fn(),
}));

const myBookmarkState = vi.hoisted(() => ({
    isNeedReload: false,
    tagRanking: [] as { tag: string; count: number }[],
    setMyBookmark: vi.fn(),
    setIsNeedReload: vi.fn(),
    setTagRanking: vi.fn(),
}));

vi.mock('next/navigation', () => ({
    useRouter: () => ({ push: routerPushMock }),
    usePathname: () => mockPathname,
}));
vi.mock('next-intl', () => ({
    useLocale: () => 'ja',
    useMessages: () => messages,
}));
vi.mock('nextjs-toploader', () => ({
    useTopLoader: () => ({ done: loaderDoneMock, start: loaderStartMock }),
}));
vi.mock('@mantine/notifications', () => ({
    notifications: {
        show: notifyShowMock,
        clean: notifyCleanMock,
    },
}));
vi.mock('@/components/Authentication', () => ({
    Authentication: ({ lang }: { lang: string }) => <div>AuthForm:{lang}</div>,
}));
vi.mock('@/logic/HandleDidredolver', () => ({
    resolveHandleViaHttp: resolveHttpMock,
    resolveHandleViaDoH: resolveDoHMock,
}));
vi.mock('@/logic/useBookmarkPolling', () => ({
    useBookmarkPolling: useBookmarkPollingMock,
}));
vi.mock('@/state/XrpcAgent', () => ({
    useXrpcAgentStore: (selector: (s: typeof xrpcState) => unknown) => selector(xrpcState),
}));
vi.mock('@/state/MyBookmark', () => ({
    useMyBookmark: (selector: (s: typeof myBookmarkState) => unknown) => selector(myBookmarkState),
}));

import { LoginButtonOrUser } from '../header/LoginButtonOrUser';

const fetchMock = vi.mocked(fetch);

beforeEach(() => {
    mockPathname = '/ja/about';
    window.history.replaceState({}, '', '/ja/about');
    fetchMock.mockReset();
    routerPushMock.mockReset();
    loaderDoneMock.mockReset();
    loaderStartMock.mockReset();
    notifyShowMock.mockReset();
    notifyCleanMock.mockReset();
    resolveHttpMock.mockReset().mockResolvedValue('did:plc:alice');
    resolveDoHMock.mockReset().mockResolvedValue('did:plc:alice');
    useBookmarkPollingMock.mockReset();

    xrpcState.activeDid = null;
    xrpcState.isLoginProcess = false;
    xrpcState.userProf = null;
    xrpcState.handle = null;
    xrpcState.setIsLoginProcess.mockReset();
    xrpcState.setActiveDid.mockReset();
    xrpcState.setUserProf.mockReset();
    xrpcState.setHandle.mockReset();

    myBookmarkState.isNeedReload = false;
    myBookmarkState.tagRanking = [];
    myBookmarkState.setMyBookmark.mockReset();
    myBookmarkState.setIsNeedReload.mockReset();
    myBookmarkState.setTagRanking.mockReset();
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe('LoginButtonOrUser', () => {
    it('opens login modal automatically for ?login=atpassport and clears query param', async () => {
        window.history.replaceState({}, '', '/ja/about?login=atpassport');
        fetchMock
            .mockResolvedValueOnce(Response.json([{ tag: 'tech', count: 1 }])) // tagRanking
            .mockResolvedValueOnce(Response.json({ diffMinutes: 0 })) // status
            .mockResolvedValueOnce(Response.json({ profile: null })); // me

        render(<LoginButtonOrUser />);

        expect(await screen.findByText('AuthForm:ja')).toBeInTheDocument();
        expect(window.location.search).toBe('');
        expect(notifyCleanMock).toHaveBeenCalled();
        expect(loaderDoneMock).toHaveBeenCalled();
        await waitFor(() => expect(myBookmarkState.setTagRanking).toHaveBeenCalledWith([{ tag: 'tech', count: 1 }]));
    });

    it('shows delay notification and handles unauthenticated /api/me non-ok', async () => {
        fetchMock
            .mockResolvedValueOnce(Response.json([]))
            .mockResolvedValueOnce(Response.json({ diffMinutes: 10 }))
            .mockResolvedValueOnce(new Response('err', { status: 500 }));

        render(<LoginButtonOrUser />);

        await waitFor(() => expect(notifyShowMock).toHaveBeenCalledWith(expect.objectContaining({
            id: 'bookmark-delay',
        })));
        await waitFor(() => expect(xrpcState.setActiveDid).toHaveBeenCalledWith(null));

        // Open/close login modal manually
        fireEvent.click(screen.getByRole('button', { name: messages.login.title }));
        expect(await screen.findByText('AuthForm:ja')).toBeInTheDocument();
    });

    it('resumes session, warns on missing scope, and fetches actor bookmarks', async () => {
        fetchMock
            .mockResolvedValueOnce(Response.json([]))
            .mockResolvedValueOnce(Response.json({ diffMinutes: 0 }))
            .mockResolvedValueOnce(Response.json({
                profile: { did: 'did:plc:alice', handle: 'alice.bsky.social' },
                scope: 'atproto', // missing required scope
            }))
            .mockResolvedValueOnce(Response.json([{ uri: 'at://1' }]));

        const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
        render(<LoginButtonOrUser />);

        await waitFor(() => expect(xrpcState.setActiveDid).toHaveBeenCalledWith('did:plc:alice'));
        expect(notifyShowMock).toHaveBeenCalledWith(expect.objectContaining({
            message: messages.error.missingscope,
        }));
        await waitFor(() => expect(myBookmarkState.setMyBookmark).toHaveBeenCalledWith([{ uri: 'at://1' }]));
        expect(logSpy).toHaveBeenCalled();
    });

    it('accepts full expanded permissionSet scope without warning', async () => {
        myBookmarkState.tagRanking = [{ tag: 'cached', count: 2 }];
        const expandedScope = [
            ...SCOPE.filter(s => s !== 'include:blue.rito.permissionSet'),
            'repo?collection=blue.rito.feed.bookmark&collection=blue.rito.feed.like&collection=blue.rito.service.schema',
            'rpc?lxm=blue.rito.preference.getPreference&lxm=blue.rito.preference.putPreference&aud=*',
        ];
        fetchMock
            .mockResolvedValueOnce(Response.json({ diffMinutes: 0 }))
            .mockResolvedValueOnce(Response.json({
                profile: { did: 'did:plc:alice', handle: 'alice.bsky.social' },
                scope: expandedScope,
            }))
            .mockResolvedValueOnce(Response.json([]));

        vi.spyOn(console, 'log').mockImplementation(() => {});
        render(<LoginButtonOrUser />);

        await waitFor(() => expect(xrpcState.setActiveDid).toHaveBeenCalledWith('did:plc:alice'));
        expect(notifyShowMock).not.toHaveBeenCalled();
    });

    it('handles auto-login when handle is set and DoH fallback fails', async () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        xrpcState.handle = 'alice.bsky.social';
        resolveHttpMock.mockRejectedValueOnce(new Error('http fail'));
        resolveDoHMock.mockRejectedValueOnce(new Error('doh fail'));
        fetchMock
            .mockResolvedValueOnce(Response.json([]))
            .mockResolvedValueOnce(Response.json({ diffMinutes: 0 }))
            .mockResolvedValueOnce(Response.json({ profile: null }));

        render(<LoginButtonOrUser />);

        await waitFor(() => expect(resolveDoHMock).toHaveBeenCalledWith('alice.bsky.social'));
        expect(warnSpy).toHaveBeenCalled();
        expect(errorSpy).toHaveBeenCalled();
    });

    it('renders user menu, handles logout, register button click, and scroll visibility', async () => {
        xrpcState.activeDid = 'did:plc:alice';
        xrpcState.userProf = { did: 'did:plc:alice', handle: 'alice.bsky.social', displayName: 'Alice' };
        myBookmarkState.tagRanking = [{ tag: 'a', count: 1 }];
        fetchMock
            .mockResolvedValueOnce(Response.json({ diffMinutes: 0 }))
            .mockResolvedValueOnce(Response.json({ ok: true })); // logout

        Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 2000 });
        Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
        Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: 500 });

        const closeDrawer = vi.fn();
        render(<LoginButtonOrUser closeDrawer={closeDrawer} />);

        // Trigger resize & scroll
        act(() => {
            window.dispatchEvent(new Event('resize'));
            window.dispatchEvent(new Event('scroll'));
        });

        // Register floating button
        const registBtn = await screen.findByRole('button', { name: messages.create.title });
        fireEvent.click(registBtn);
        expect(routerPushMock).toHaveBeenCalledWith('/ja/bookmark/register');

        // Scroll to bottom hides it
        Object.defineProperty(window, 'scrollY', { configurable: true, value: 1200 });
        act(() => {
            window.dispatchEvent(new Event('scroll'));
        });

        // Open user menu and logout
        fireEvent.click(screen.getByRole('button', { name: 'Alice' }));
        fireEvent.click(await screen.findByText(messages.header.items.logout));
        await waitFor(() => expect(xrpcState.setActiveDid).toHaveBeenCalledWith(null));
        expect(xrpcState.setUserProf).toHaveBeenCalledWith(null);
        expect(xrpcState.setHandle).toHaveBeenCalledWith(null);
    });

    it('reloads bookmarks after delay when isNeedReload is true', async () => {
        vi.useFakeTimers();
        xrpcState.activeDid = 'did:plc:alice';
        xrpcState.userProf = { did: 'did:plc:alice', handle: 'alice.bsky.social' };
        myBookmarkState.tagRanking = [{ tag: 'a', count: 1 }];
        myBookmarkState.isNeedReload = true;
        fetchMock
            .mockResolvedValueOnce(Response.json({ diffMinutes: 0 }))
            .mockResolvedValueOnce(Response.json([{ uri: 'at://reloaded' }]));

        render(<LoginButtonOrUser />);

        await act(async () => {
            await vi.advanceTimersByTimeAsync(4000);
        });
        expect(myBookmarkState.setMyBookmark).toHaveBeenCalledWith([{ uri: 'at://reloaded' }]);
        expect(myBookmarkState.setIsNeedReload).toHaveBeenCalledWith(false);
    });

    it('logs initialization error and handles logout failure gracefully', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        xrpcState.activeDid = 'did:plc:alice';
        xrpcState.userProf = { did: 'did:plc:alice', handle: 'alice.bsky.social' };
        myBookmarkState.tagRanking = [{ tag: 'a', count: 1 }];
        fetchMock
            .mockRejectedValueOnce(new Error('status boom'))
            .mockResolvedValueOnce(Response.json({ ok: false }, { status: 500 }));

        render(<LoginButtonOrUser />);
        await waitFor(() => expect(xrpcState.setActiveDid).toHaveBeenCalledWith(null));

        fireEvent.click(screen.getByRole('button', { name: 'alice.bsky.social' }));
        fireEvent.click(await screen.findByText(messages.header.items.logout));
        await waitFor(() => expect(errorSpy).toHaveBeenCalledWith('Logout failed:', { ok: false }));
    });
});
