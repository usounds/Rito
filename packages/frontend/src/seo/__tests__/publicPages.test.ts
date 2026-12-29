import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/i18n/routing', () => ({
    routing: { locales: ['ja', 'en'], defaultLocale: 'ja' },
}));

import {
    getBaseUrl,
    getDefaultOgImage,
    getPublicPageAlternates,
    getPublicPageLanguages,
    getPublicPageUrl,
} from '../publicPages';

afterEach(() => {
    vi.unstubAllEnvs();
});

describe('publicPages SEO helpers', () => {
    it('returns configured base URL or falls back to https://rito.blue', () => {
        vi.stubEnv('NEXT_PUBLIC_URL', '');
        expect(getBaseUrl()).toBe('https://rito.blue');

        vi.stubEnv('NEXT_PUBLIC_URL', 'https://staging.rito.blue');
        expect(getBaseUrl()).toBe('https://staging.rito.blue');
    });

    it('builds localized URLs, alternates, and default OG image', () => {
        vi.stubEnv('NEXT_PUBLIC_URL', 'https://rito.blue');
        expect(getPublicPageUrl('ja', '/about')).toBe('https://rito.blue/ja/about');
        expect(getPublicPageLanguages('/privacy')).toEqual({
            ja: 'https://rito.blue/ja/privacy',
            en: 'https://rito.blue/en/privacy',
            'x-default': 'https://rito.blue/ja/privacy',
        });
        expect(getPublicPageAlternates('en', '')).toEqual({
            canonical: 'https://rito.blue/en',
            languages: {
                ja: 'https://rito.blue/ja',
                en: 'https://rito.blue/en',
                'x-default': 'https://rito.blue/ja',
            },
        });
        expect(getDefaultOgImage()).toEqual({
            url: 'https://rito.blue/rito_ogp.png',
            width: 1200,
            height: 630,
        });
    });
});
