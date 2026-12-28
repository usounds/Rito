import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const browserMock = vi.hoisted(() => ({
    cookies: { get: vi.fn() },
    i18n: {
        getMessage: vi.fn((key: string) => key),
    },
}));

const detectAllMock = vi.hoisted(() => vi.fn());
const tidNowMock = vi.hoisted(() => vi.fn(() => '3ltesttid0000'));

vi.mock('wxt/browser', () => ({ browser: browserMock }));
vi.mock('@atcute/tid', () => ({ now: tidNowMock }));
vi.mock('tinyld', () => ({ detectAll: detectAllMock }));

import {
    checkDomain,
    checkDuplicate,
    fetchCsrfToken,
    fetchOgp,
    getLatestTags,
    getSession,
    getUserTags,
    saveBookmark,
} from '../rito';

const fetchMock = vi.fn();

beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    browserMock.cookies.get.mockReset();
    browserMock.i18n.getMessage.mockClear();
    detectAllMock.mockReset();
    detectAllMock.mockReturnValue([
        { lang: 'en', accuracy: 0.4 },
        { lang: 'ja', accuracy: 0.9 },
        { lang: 'fr', accuracy: 0.1 },
    ]);
    tidNowMock.mockReturnValue('3ltesttid0000');
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('getSession', () => {
    it('returns null when USER_DID cookie is missing', async () => {
        browserMock.cookies.get.mockResolvedValueOnce(null);
        await expect(getSession()).resolves.toBeNull();
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('returns null when /api/me responds non-ok', async () => {
        browserMock.cookies.get.mockResolvedValueOnce({ value: 'did:plc:alice.sig' });
        fetchMock.mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }));
        await expect(getSession()).resolves.toBeNull();
    });

    it('returns null when /api/me throws', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        browserMock.cookies.get.mockResolvedValueOnce({ value: 'did:plc:alice.sig' });
        fetchMock.mockRejectedValueOnce(new Error('network error'));
        await expect(getSession()).resolves.toBeNull();
        expect(errorSpy).toHaveBeenCalled();
    });

    it('strips signature suffix from decoded cookie value', async () => {
        browserMock.cookies.get.mockResolvedValueOnce({ value: encodeURIComponent('did:plc:alice.sig123') });
        fetchMock.mockResolvedValueOnce(Response.json({ profile: {} }));
        await expect(getSession()).resolves.toBe('did:plc:alice');
    });

    it('returns full decoded value when no dot is present', async () => {
        browserMock.cookies.get.mockResolvedValueOnce({ value: encodeURIComponent('did:plc:alice') });
        fetchMock.mockResolvedValueOnce(Response.json({ profile: {} }));
        await expect(getSession()).resolves.toBe('did:plc:alice');
    });
});

describe('fetchCsrfToken & fetchOgp & tags', () => {
    it('fetches CSRF token and throws on failure', async () => {
        fetchMock.mockResolvedValueOnce(Response.json({ csrfToken: 'tok123' }));
        await expect(fetchCsrfToken()).resolves.toBe('tok123');

        fetchMock.mockResolvedValueOnce(new Response('err', { status: 500 }));
        await expect(fetchCsrfToken()).rejects.toThrow('Failed to fetch CSRF token');
    });

    it('fetches OGP data and returns null on non-ok', async () => {
        fetchMock.mockResolvedValueOnce(Response.json({ result: { ogTitle: 'Hello' } }));
        await expect(fetchOgp('https://example.com')).resolves.toEqual({ result: { ogTitle: 'Hello' } });

        fetchMock.mockResolvedValueOnce(new Response('err', { status: 404 }));
        await expect(fetchOgp('https://example.com')).resolves.toBeNull();
    });

    it('gets latest tags and returns empty array on failure', async () => {
        fetchMock.mockResolvedValueOnce(Response.json([{ tag: 'tech', count: 5 }, { tag: 'news', count: 2 }]));
        await expect(getLatestTags()).resolves.toEqual(['tech', 'news']);

        fetchMock.mockResolvedValueOnce(new Response('err', { status: 500 }));
        await expect(getLatestTags()).resolves.toEqual([]);
    });

    it('gets unique user tags excluding Verified and handles missing tags / errors', async () => {
        fetchMock.mockResolvedValueOnce(Response.json([
            { tags: ['tech', 'Verified', 'news'] },
            { tags: ['tech', 'design'] },
            {},
        ]));
        await expect(getUserTags('did:plc:alice')).resolves.toEqual(['tech', 'news', 'design']);

        fetchMock.mockResolvedValueOnce(new Response('err', { status: 500 }));
        await expect(getUserTags('did:plc:alice')).resolves.toEqual([]);
    });
});

describe('checkDomain & checkDuplicate', () => {
    it('returns boolean result from checkDomain and false on non-ok or error', async () => {
        fetchMock.mockResolvedValueOnce(Response.json({ result: true }));
        await expect(checkDomain('blocked.example')).resolves.toBe(true);

        fetchMock.mockResolvedValueOnce(Response.json({ result: false }));
        await expect(checkDomain('ok.example')).resolves.toBe(false);

        fetchMock.mockResolvedValueOnce(new Response('err', { status: 500 }));
        await expect(checkDomain('ok.example')).resolves.toBe(false);

        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        fetchMock.mockRejectedValueOnce(new Error('offline'));
        await expect(checkDomain('ok.example')).resolves.toBe(false);
        expect(errorSpy).toHaveBeenCalled();
    });

    it('returns true only when checkDuplicate returns a non-empty array', async () => {
        fetchMock.mockResolvedValueOnce(Response.json([{ uri: 'at://x' }]));
        await expect(checkDuplicate('https://example.com', 'did:plc:alice')).resolves.toBe(true);

        fetchMock.mockResolvedValueOnce(Response.json([]));
        await expect(checkDuplicate('https://example.com', 'did:plc:alice')).resolves.toBe(false);

        fetchMock.mockResolvedValueOnce(new Response('err', { status: 500 }));
        await expect(checkDuplicate('https://example.com', 'did:plc:alice')).resolves.toBe(false);

        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        fetchMock.mockRejectedValueOnce(new Error('offline'));
        await expect(checkDuplicate('https://example.com', 'did:plc:alice')).resolves.toBe(false);
        expect(errorSpy).toHaveBeenCalled();
    });
});

describe('saveBookmark', () => {
    const baseData = {
        url: 'https://example.com/post',
        title: 'Example Title',
        tags: ['tech', 'bad tag'],
        comment: 'Great article',
        lang: 'ja',
    };

    function mockLoggedIn() {
        browserMock.cookies.get.mockResolvedValueOnce({ value: 'did:plc:alice.sig' });
        fetchMock.mockResolvedValueOnce(Response.json({ profile: {} })); // /api/me
        fetchMock.mockResolvedValueOnce(Response.json({ csrfToken: 'csrf-1' })); // /api/csrf
    }

    it('throws when not logged in', async () => {
        browserMock.cookies.get.mockResolvedValueOnce(null);
        await expect(saveBookmark(baseData)).rejects.toThrow('Not logged in to Rito');
    });

    it('saves bookmark only when isPostToBluesky is false', async () => {
        mockLoggedIn();
        fetchMock.mockResolvedValueOnce(Response.json({ results: [] }));

        await expect(saveBookmark({ ...baseData, tags: [], comment: undefined })).resolves.toEqual({ results: [] });

        const call = fetchMock.mock.calls[2]!;
        const body = JSON.parse(call[1].body);
        expect(body.repo).toBe('did:plc:alice');
        expect(body.writes).toHaveLength(1);
        expect(body.writes[0].value.tags).toBeUndefined();
        expect(body.writes[0].value.comments[0].comment).toBe('');
    });

    it('posts to Bluesky with original link, thumb upload, and strips whitespace tags', async () => {
        mockLoggedIn();
        const blob = new Blob(['img'], { type: 'image/png' });
        fetchMock.mockResolvedValueOnce(new Response(blob, { status: 200 })); // proxyImage
        fetchMock.mockResolvedValueOnce(Response.json({ blob: { ref: 'cid123' } })); // uploadBlob
        fetchMock.mockResolvedValueOnce(Response.json({ ok: true })); // applyWrites

        await saveBookmark({
            ...baseData,
            ogpTitle: 'OGP Title',
            ogpDescription: 'OGP Desc',
            ogpImage: 'https://example.com/thumb.png',
            isPostToBluesky: true,
            isUseOriginalLink: true,
        });

        const call = fetchMock.mock.calls[4]!;
        const body = JSON.parse(call[1].body);
        expect(body.writes).toHaveLength(2);
        const post = body.writes[1].value;
        expect(post.text).toContain('msgReferInRito');
        expect(post.text).toContain('#tech');
        expect(post.text).toContain('#rito.blue');
        expect(post.text).not.toContain('#bad tag');
        expect(post.langs).toEqual(['ja', 'en']);
        expect(post.embed.external.uri).toBe('https://example.com/post');
        expect(post.embed.external.title).toBe('OGP Title');
        expect(post.embed.external.thumb).toEqual({ ref: 'cid123' });
    });

    it('posts to Bluesky without original link and falls back when ogpTitle is missing or language list is empty', async () => {
        detectAllMock.mockReturnValueOnce([]);
        mockLoggedIn();
        fetchMock.mockResolvedValueOnce(Response.json({ ok: true })); // applyWrites

        await saveBookmark({
            ...baseData,
            comment: undefined,
            tags: ['rito.blue'],
            isPostToBluesky: true,
            isUseOriginalLink: false,
        });

        const call = fetchMock.mock.calls[2]!;
        const body = JSON.parse(call[1].body);
        const post = body.writes[1].value;
        expect(post.text).toContain('msgBookmark');
        expect(post.langs).toEqual([]);
        expect(post.embed.external.uri).toContain('https://rito.blue/ja/bookmark/details?uri=');
        expect(post.embed.external.title).toBe('msgOriginalSource : example.com');
    });

    it('handles ogpTitle with isUseOriginalLink false and uploadBlob failures gracefully', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        // proxyImage non-ok
        mockLoggedIn();
        fetchMock.mockResolvedValueOnce(new Response('no', { status: 404 }));
        fetchMock.mockResolvedValueOnce(Response.json({ ok: true }));
        await saveBookmark({
            ...baseData,
            ogpTitle: 'Title',
            ogpImage: 'https://example.com/a.png',
            isPostToBluesky: true,
            isUseOriginalLink: false,
        });
        expect(JSON.parse(fetchMock.mock.calls[3]![1].body).writes[1].value.embed.external.title)
            .toBe('msgOriginalSource : example.com - Title');
        expect(JSON.parse(fetchMock.mock.calls[3]![1].body).writes[1].value.embed.external.thumb).toBeUndefined();

        // empty blob
        fetchMock.mockReset();
        mockLoggedIn();
        fetchMock.mockResolvedValueOnce({ ok: true, blob: async () => ({ size: 0, type: 'image/png' }) });
        fetchMock.mockResolvedValueOnce(Response.json({ ok: true }));
        await saveBookmark({
            ...baseData,
            ogpImage: 'https://example.com/empty.png',
            isPostToBluesky: true,
            isUseOriginalLink: true,
        });
        expect(JSON.parse(fetchMock.mock.calls[3]![1].body).writes[1].value.embed.external.title).toBe('example.com');
        expect(JSON.parse(fetchMock.mock.calls[3]![1].body).writes[1].value.embed.external.thumb).toBeUndefined();

        // uploadBlob non-ok
        fetchMock.mockReset();
        mockLoggedIn();
        fetchMock.mockResolvedValueOnce({ ok: true, blob: async () => ({ size: 3, type: 'image/png' }) });
        fetchMock.mockResolvedValueOnce(new Response('fail', { status: 500 }));
        fetchMock.mockResolvedValueOnce(Response.json({ ok: true }));
        await saveBookmark({
            ...baseData,
            ogpImage: 'https://example.com/fail.png',
            isPostToBluesky: true,
        });
        expect(JSON.parse(fetchMock.mock.calls[4]![1].body).writes[1].value.embed.external.thumb).toBeUndefined();
        expect(errorSpy).toHaveBeenCalledTimes(3);
    });

    it('formats applyWrites errors for string, object, and invalid JSON responses', async () => {
        mockLoggedIn();
        fetchMock.mockResolvedValueOnce(Response.json({ error: 'BadRequest' }, { status: 400 }));
        await expect(saveBookmark(baseData)).rejects.toThrow('BadRequest');

        mockLoggedIn();
        fetchMock.mockResolvedValueOnce(Response.json({ error: { code: 'E1' } }, { status: 400 }));
        await expect(saveBookmark(baseData)).rejects.toThrow('{"code":"E1"}');

        mockLoggedIn();
        fetchMock.mockResolvedValueOnce(new Response('not json', { status: 500 }));
        await expect(saveBookmark(baseData)).rejects.toThrow('Failed to save bookmark');
    });
});
