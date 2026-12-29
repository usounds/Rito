import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const resolverAllMock = vi.hoisted(() => vi.fn());
const getOAuthClientMock = vi.hoisted(() => vi.fn());

vi.mock('@/logic/HandlePrismaClient', () => ({
    escapeLike: (s: string) => s,
    models: {
        Resolver: {
            where: () => ({ all: resolverAllMock }),
        },
    },
}));
vi.mock('@/logic/HandleOauthClientNode', () => ({
    getOAuthClient: getOAuthClientMock,
}));
vi.mock('@/i18n/routing', () => ({
    routing: { locales: ['ja', 'en'], defaultLocale: 'ja' },
}));

import { GET as getResolvers } from '@app/api/resolvers/route';
import { GET as getJwks } from '@app/api/jwks.json/route';
import { GET as getClientMetadata } from '@app/api/client-metadata.json/route';
import { GET as getDidJson } from '@app/.well-known/did.json/route';
import manifest from '@app/manifest';
import robots from '@app/robots';
import sitemap from '@app/sitemap';

beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_URL', 'https://rito.blue');
    resolverAllMock.mockReset();
    getOAuthClientMock.mockReset();
});

afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
});

describe('metadata and discovery routes', () => {
    it('/api/resolvers returns sorted resolvers and handles errors', async () => {
        resolverAllMock.mockResolvedValueOnce([
            { nsid: 'com.a', verified: false },
            { nsid: 'com.b', verified: true },
        ]);
        const res = await getResolvers(new NextRequest('https://rito.blue/api/resolvers?nsid=com'));
        expect(res.status).toBe(200);
        expect((await res.json())[0].nsid).toBe('com.b');

        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        resolverAllMock.mockRejectedValueOnce(new Error('db fail'));
        expect((await getResolvers(new NextRequest('https://rito.blue/api/resolvers'))).status).toBe(500);
        expect(errorSpy).toHaveBeenCalled();
    });

    it('/api/jwks.json returns EC P-256 public key', async () => {
        const res = await getJwks();
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.keys[0].kid).toBe('key1');
    });

    it('/api/client-metadata.json returns oauth client metadata', async () => {
        getOAuthClientMock.mockResolvedValueOnce({ clientMetadata: { client_name: 'Rito' } });
        const res = await getClientMetadata();
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ client_name: 'Rito' });
    });

    it('/.well-known/did.json switches appViewHost by NODE_ENV', async () => {
        vi.stubEnv('NODE_ENV', 'production');
        const prod = await (await getDidJson(new Request('https://rito.blue/.well-known/did.json', {
            headers: { host: 'rito.blue' },
        }))).json();
        expect(prod.id).toBe('did:web:rito.blue');
        expect(prod.service[0].serviceEndpoint).toBe('https://rito.blue');

        vi.stubEnv('NODE_ENV', 'development');
        const dev = await (await getDidJson(new Request('https://dev.rito.blue/.well-known/did.json', {
            headers: { host: 'dev.rito.blue' },
        }))).json();
        expect(dev.service[0].serviceEndpoint).toBe('https://dev.rito.blue');
    });

    it('manifest, robots, and sitemap generate expected metadata', () => {
        expect(manifest().name).toBe('Rito');

        const robotsData = robots();
        expect(robotsData.sitemap).toBe('https://rito.blue/sitemap.xml');

        const sitemapData = sitemap();
        expect(sitemapData.length).toBeGreaterThan(0);
        expect(sitemapData[0].priority).toBe(1.0);
        expect(sitemapData.some(item => item.priority === 0.8)).toBe(true);
    });
});
