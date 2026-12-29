import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type StoreMock = {
    upsert: ReturnType<typeof vi.fn<(...args: unknown[]) => unknown>>;
    where: ReturnType<typeof vi.fn<(...args: unknown[]) => unknown>>;
    first: ReturnType<typeof vi.fn<(...args: unknown[]) => unknown>>;
    deleteFirst: ReturnType<typeof vi.fn<(...args: unknown[]) => unknown>>;
};

const stateStoreDb = vi.hoisted((): StoreMock => ({
    upsert: vi.fn(),
    where: vi.fn(),
    first: vi.fn(),
    deleteFirst: vi.fn(),
}));
const sessionStoreDb = vi.hoisted((): StoreMock => ({
    upsert: vi.fn(),
    where: vi.fn(),
    first: vi.fn(),
    deleteFirst: vi.fn(),
}));
const fromImportableMock = vi.hoisted(() => vi.fn(async () => ({ kid: 'key1' })));
const oauthCtorMock = vi.hoisted(() => vi.fn());

vi.mock('@atproto/jwk-jose', () => ({
    JoseKey: { fromImportable: fromImportableMock },
}));
vi.mock('@atproto/oauth-client-node', () => ({
    NodeOAuthClient: class {
        constructor(config: unknown) {
            oauthCtorMock(config);
            Object.assign(this, config);
        }
    },
}));
vi.mock('@/logic/HandlePrismaClient', () => ({
    models: {
        NodeOAuthState: {
            upsert: stateStoreDb.upsert,
            where: (arg: unknown) => {
                stateStoreDb.where(arg);
                return { first: stateStoreDb.first, deleteFirst: stateStoreDb.deleteFirst };
            },
        },
        NodeOAuthSession: {
            upsert: sessionStoreDb.upsert,
            where: (arg: unknown) => {
                sessionStoreDb.where(arg);
                return { first: sessionStoreDb.first, deleteFirst: sessionStoreDb.deleteFirst };
            },
        },
    },
}));

import { getOAuthClient } from '../HandleOauthClientNode';

beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_URL', 'https://rito.blue');
    vi.stubEnv('OAUTH_PRIVATE_JWK', '{"kty":"EC"}');
    oauthCtorMock.mockReset();
    fromImportableMock.mockClear();
    [stateStoreDb, sessionStoreDb].forEach(db => {
        db.upsert.mockReset().mockResolvedValue({});
        db.where.mockReset();
        db.first.mockReset();
        db.deleteFirst.mockReset().mockResolvedValue({});
    });
});

afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
});

describe('HandleOauthClientNode', () => {
    it('configures clientMetadata, stateStore, sessionStore, and requestLock', async () => {
        await getOAuthClient();
        expect(fromImportableMock).toHaveBeenCalledWith('{"kty":"EC"}', 'key1');
        expect(oauthCtorMock).toHaveBeenCalledTimes(1);

        const config = oauthCtorMock.mock.calls[0][0];
        expect(config.clientMetadata.client_id).toBe('https://rito.blue/api/client-metadata.json');
        expect(config.clientMetadata.redirect_uris).toEqual(['https://rito.blue/api/oauth/callback']);
        expect(config.clientMetadata.jwks_uri).toBe('https://rito.blue/api/jwks.json');

        // requestLock executes callback directly
        await expect(config.requestLock('k', async () => 'done')).resolves.toBe('done');

        // stateStore
        await config.stateStore.set('s1', { ok: true });
        expect(stateStoreDb.upsert).toHaveBeenCalled();

        stateStoreDb.first.mockResolvedValueOnce(null);
        await expect(config.stateStore.get('s1')).resolves.toBeUndefined();

        stateStoreDb.first.mockResolvedValueOnce({ state: '{"ok":true}' });
        await expect(config.stateStore.get('s1')).resolves.toEqual({ ok: true });

        stateStoreDb.first.mockResolvedValueOnce({ state: '{bad json' });
        await expect(config.stateStore.get('s1')).resolves.toBeUndefined();

        stateStoreDb.deleteFirst.mockRejectedValueOnce(new Error('not found'));
        await expect(config.stateStore.del('s1')).resolves.toBeUndefined();

        // sessionStore
        await config.sessionStore.set('did:plc:alice', { tokenSet: {} });
        expect(sessionStoreDb.upsert).toHaveBeenCalled();

        sessionStoreDb.first.mockResolvedValueOnce(null);
        await expect(config.sessionStore.get('did:plc:alice')).resolves.toBeUndefined();

        sessionStoreDb.first.mockResolvedValueOnce({ session: '{"active":true}' });
        await expect(config.sessionStore.get('did:plc:alice')).resolves.toEqual({ active: true });

        sessionStoreDb.first.mockResolvedValueOnce({ session: '{broken' });
        await expect(config.sessionStore.get('did:plc:alice')).resolves.toBeUndefined();

        sessionStoreDb.deleteFirst.mockRejectedValueOnce(new Error('not found'));
        await expect(config.sessionStore.del('did:plc:alice')).resolves.toBeUndefined();
    });
});
