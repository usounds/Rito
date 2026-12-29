import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const browserMock = vi.hoisted(() => ({
    tabs: { query: vi.fn() },
    storage: {
        local: {
            get: vi.fn(),
            set: vi.fn(),
        },
    },
    i18n: {
        getMessage: vi.fn((key: string) => key),
        getUILanguage: vi.fn(() => 'ja'),
    },
}));

const ritoMock = vi.hoisted(() => ({
    getSession: vi.fn(),
    saveBookmark: vi.fn(),
    getUserTags: vi.fn(),
    fetchOgp: vi.fn(),
    checkDomain: vi.fn(),
    checkDuplicate: vi.fn(),
}));

vi.mock('wxt/browser', () => ({ browser: browserMock }));
vi.mock('@/lib/rito', () => ritoMock);

const popupHtml = readFileSync(resolve(import.meta.dirname, '../index.html'), 'utf-8');
const bodyMatch = popupHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
const bodySource = bodyMatch?.[1] ?? popupHtml;
const parsedBodyDoc = new DOMParser().parseFromString(bodySource, 'text/html');
parsedBodyDoc.querySelectorAll('script').forEach((script) => script.remove());
const bodyMarkup = parsedBodyDoc.body.innerHTML;

async function flushPromises() {
    for (let i = 0; i < 6; i++) {
        await Promise.resolve();
    }
}

async function bootPopup() {
    vi.resetModules();
    await import('../main');
    await flushPromises();
}

beforeEach(() => {
    document.body.innerHTML = bodyMarkup;
    browserMock.tabs.query.mockReset();
    browserMock.storage.local.get.mockReset();
    browserMock.storage.local.set.mockReset();
    browserMock.storage.local.set.mockResolvedValue(undefined);
    browserMock.i18n.getMessage.mockClear();
    browserMock.i18n.getUILanguage.mockReturnValue('ja');

    Object.values(ritoMock).forEach((fn) => fn.mockReset());
    ritoMock.getUserTags.mockResolvedValue([]);
    ritoMock.fetchOgp.mockResolvedValue(null);
    ritoMock.checkDomain.mockResolvedValue(false);
    ritoMock.checkDuplicate.mockResolvedValue(false);
    ritoMock.saveBookmark.mockResolvedValue({ ok: true });
    browserMock.storage.local.get.mockResolvedValue({});
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe('popup main', () => {
    it('shows startup error for non-http tab URL', async () => {
        browserMock.tabs.query.mockResolvedValueOnce([{ url: 'chrome://settings', title: 'Settings' }]);
        await bootPopup();

        expect(document.getElementById('error-display')?.textContent).toBe('errorNotHttp');
        expect(document.getElementById('error-display')?.classList.contains('hidden')).toBe(false);
        expect(document.getElementById('login-prompt')?.classList.contains('hidden')).toBe(true);
        expect(document.getElementById('main-form')?.classList.contains('hidden')).toBe(true);
    });

    it('shows login prompt when user is not logged in', async () => {
        browserMock.tabs.query.mockResolvedValueOnce([{ url: 'https://example.com/?utm_source=x', title: 'Ex' }]);
        ritoMock.getSession.mockResolvedValueOnce(null);

        await bootPopup();

        expect(document.getElementById('login-prompt')?.classList.contains('hidden')).toBe(false);
        expect(document.getElementById('login-prompt-text')?.textContent).toBe('loginPrompt');
        expect(document.getElementById('login-link-text')?.textContent).toBe('loginLink');
        expect(document.getElementById('main-form')?.classList.contains('hidden')).toBe(true);
    });

    it('initializes logged-in state, restores preferences, fills OGP title for New Tab, and renders tag suggestions', async () => {
        browserMock.tabs.query.mockResolvedValueOnce([{ url: 'https://example.com/a?utm_campaign=1', title: 'New Tab' }]);
        ritoMock.getSession.mockResolvedValueOnce('did:plc:alice');
        ritoMock.getUserTags.mockResolvedValueOnce(['tech', 'news', 'design', 'art', 'music', 'food', 'travel', 'life', 'game']);
        ritoMock.fetchOgp.mockResolvedValueOnce({
            result: {
                ogTitle: 'OGP Loaded Title',
                ogDescription: 'OGP Desc',
                ogImage: [{ url: 'https://example.com/img.png' }],
            },
        });
        browserMock.storage.local.get.mockResolvedValueOnce({
            isPostToBluesky: true,
            isUseOriginalLink: true,
        });

        await bootPopup();

        expect(document.getElementById('main-form')?.classList.contains('hidden')).toBe(false);
        expect((document.getElementById('input-title') as HTMLInputElement).value).toBe('OGP Loaded Title');
        expect((document.getElementById('check-post-bluesky') as HTMLInputElement).checked).toBe(true);
        expect((document.getElementById('check-use-original-link') as HTMLInputElement).checked).toBe(true);
        expect((document.getElementById('check-use-original-link') as HTMLInputElement).disabled).toBe(false);
        expect(document.querySelectorAll('#suggestions-list .suggestion-tag')).toHaveLength(8);
    });

    it('logs errors when OGP fetch or init fails', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        browserMock.tabs.query.mockResolvedValueOnce([{ url: 'https://example.com/a', title: 'Title' }]);
        ritoMock.getSession.mockResolvedValueOnce('did:plc:alice');
        ritoMock.fetchOgp.mockRejectedValueOnce(new Error('ogp boom'));

        await bootPopup();
        expect(errorSpy).toHaveBeenCalledWith('Failed to fetch OGP:', expect.any(Error));

        errorSpy.mockClear();
        document.body.innerHTML = bodyMarkup;
        browserMock.tabs.query.mockRejectedValueOnce(new Error('tabs boom'));
        await bootPopup();
        expect(errorSpy).toHaveBeenCalledWith(expect.any(Error));
    });

    it('supports inputs, adding/removing tags, clicking suggestions, refreshing, and toggling checkboxes', async () => {
        browserMock.tabs.query.mockResolvedValueOnce([{ url: 'https://example.com/a', title: 'Initial' }]);
        ritoMock.getSession.mockResolvedValueOnce('did:plc:alice');
        ritoMock.getUserTags.mockResolvedValueOnce(['alpha', 'beta']);

        await bootPopup();

        const titleInput = document.getElementById('input-title') as HTMLInputElement;
        const commentInput = document.getElementById('input-comment') as HTMLTextAreaElement;
        const tagInput = document.getElementById('input-tag') as HTMLInputElement;
        const postCheck = document.getElementById('check-post-bluesky') as HTMLInputElement;
        const origCheck = document.getElementById('check-use-original-link') as HTMLInputElement;

        titleInput.value = 'Custom Title';
        titleInput.dispatchEvent(new Event('input'));
        commentInput.value = 'Nice comment';
        commentInput.dispatchEvent(new Event('input'));

        // Add tag via Enter (strips leading #)
        tagInput.value = '##custom';
        tagInput.dispatchEvent(new Event('input'));
        tagInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
        expect(document.querySelectorAll('#tags-list .tag-badge')).toHaveLength(1);
        expect(document.querySelector('#tags-list .tag-badge')?.textContent).toBe('custom');

        // Duplicate tag ignored
        tagInput.value = 'custom';
        tagInput.dispatchEvent(new Event('input'));
        tagInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
        expect(document.querySelectorAll('#tags-list .tag-badge')).toHaveLength(1);

        // Click suggestion tag
        (document.querySelector('#suggestions-list .suggestion-tag') as HTMLButtonElement).click();
        expect(document.querySelectorAll('#tags-list .tag-badge')).toHaveLength(2);

        // Remove first tag
        (document.querySelector('#tags-list .tag-badge .icon-container') as HTMLElement).click();
        expect(document.querySelectorAll('#tags-list .tag-badge')).toHaveLength(1);

        // Refresh suggestions
        document.getElementById('refresh-suggestions')!.click();
        expect(document.querySelectorAll('#suggestions-list .suggestion-tag').length).toBeGreaterThan(0);

        // Toggle checkboxes
        postCheck.checked = true;
        postCheck.dispatchEvent(new Event('change'));
        expect(browserMock.storage.local.set).toHaveBeenCalledWith({ isPostToBluesky: true });

        origCheck.checked = true;
        origCheck.dispatchEvent(new Event('change'));
        expect(browserMock.storage.local.set).toHaveBeenCalledWith({ isUseOriginalLink: true });
    });

    it('guards submit when title is empty and handles blocked domain & duplicate errors', async () => {
        browserMock.tabs.query.mockResolvedValueOnce([{ url: 'https://example.com/a', title: '' }]);
        ritoMock.getSession.mockResolvedValueOnce('did:plc:alice');

        await bootPopup();

        const submitBtn = document.getElementById('submit-btn') as HTMLButtonElement;
        submitBtn.click();
        await flushPromises();
        expect(ritoMock.checkDomain).not.toHaveBeenCalled();

        const titleInput = document.getElementById('input-title') as HTMLInputElement;
        titleInput.value = 'Valid Title';
        titleInput.dispatchEvent(new Event('input'));

        // Blocked domain
        ritoMock.checkDomain.mockResolvedValueOnce(true);
        submitBtn.click();
        await flushPromises();
        expect(document.getElementById('error-display')?.textContent).toBe('errorBlockUrl');

        // Duplicate bookmark
        ritoMock.checkDomain.mockResolvedValueOnce(false);
        ritoMock.checkDuplicate.mockResolvedValueOnce(true);
        submitBtn.click();
        await flushPromises();
        expect(document.getElementById('error-display')?.textContent).toBe('errorDuplicate');
    });

    it('submits bookmark successfully and closes popup after timeout', async () => {
        vi.useFakeTimers();
        const closeSpy = vi.spyOn(window, 'close').mockImplementation(() => {});
        browserMock.i18n.getUILanguage.mockReturnValue('en-US');
        browserMock.tabs.query.mockResolvedValueOnce([{ url: 'https://example.com/a?fbclid=1', title: 'Page Title' }]);
        ritoMock.getSession.mockResolvedValueOnce('did:plc:alice');

        await bootPopup();

        document.getElementById('submit-btn')!.click();
        await flushPromises();

        expect(ritoMock.saveBookmark).toHaveBeenCalledWith(expect.objectContaining({
            url: 'https://example.com/a',
            title: 'Page Title',
            lang: 'en',
        }));
        expect(document.getElementById('success-overlay')?.classList.contains('hidden')).toBe(false);
        expect(document.getElementById('success-text')?.textContent).toBe('msgAdded');

        vi.advanceTimersByTime(1500);
        expect(closeSpy).toHaveBeenCalled();
    });

    it('displays parsed JSON and plain string save errors', async () => {
        browserMock.tabs.query.mockResolvedValueOnce([{ url: 'https://example.com/a', title: 'Page Title' }]);
        ritoMock.getSession.mockResolvedValueOnce('did:plc:alice');
        await bootPopup();

        const submitBtn = document.getElementById('submit-btn') as HTMLButtonElement;

        ritoMock.saveBookmark.mockRejectedValueOnce(new Error(JSON.stringify({ message: 'Rate limited' })));
        submitBtn.click();
        await flushPromises();
        expect(document.getElementById('error-display')?.textContent).toBe('Rate limited');

        ritoMock.saveBookmark.mockRejectedValueOnce(new Error('Plain failure'));
        submitBtn.click();
        await flushPromises();
        expect(document.getElementById('error-display')?.textContent).toBe('Plain failure');
    });
});
