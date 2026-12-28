import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const verifyJWTMock = vi.hoisted(() => vi.fn());
const webResolverMock = vi.hoisted(() => vi.fn());
const resolveMock = vi.hoisted(() => vi.fn());

vi.mock('did-jwt', () => ({ verifyJWT: verifyJWTMock }));
vi.mock('web-did-resolver', () => ({ getResolver: () => ({ web: webResolverMock }) }));
vi.mock('did-resolver', () => ({
    Resolver: class {
        resolve = resolveMock;
    },
}));

import {
    fetchDiDDocument,
    fetchServiceEndpoint,
    getResolver,
    getSubFromJWT,
    verifyJWT,
} from '../HandleJWT';

const fetchMock = vi.mocked(fetch);

beforeEach(() => {
    fetchMock.mockReset();
    verifyJWTMock.mockReset();
    resolveMock.mockReset();
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('HandleJWT', () => {
    it('resolves did:plc documents from plc.directory', async () => {
        const doc = { id: 'did:plc:alice' };
        fetchMock.mockResolvedValueOnce(Response.json(doc));
        const resolver = getResolver();
        await expect(resolver.DidPlcResolver('did:plc:alice')).resolves.toEqual(doc);
        expect(fetchMock).toHaveBeenCalledWith('https://plc.directory/did%3Aplc%3Aalice');
    });

    it('strips Bearer prefix and delegates to didJWT.verifyJWT', async () => {
        verifyJWTMock.mockResolvedValueOnce({ payload: { sub: 'did:plc:alice' } });
        await expect(verifyJWT('Bearer token123 ', 'did:web:rito.blue')).resolves.toEqual({
            payload: { sub: 'did:plc:alice' },
        });
        expect(verifyJWTMock).toHaveBeenCalledWith('token123', expect.objectContaining({
            audience: 'did:web:rito.blue',
        }));
    });

    it('fetchDiDDocument returns document or logs and returns undefined on error', async () => {
        const doc = { id: 'did:plc:alice' };
        resolveMock.mockResolvedValueOnce(doc);
        await expect(fetchDiDDocument('did:plc:alice')).resolves.toEqual(doc);

        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        resolveMock.mockRejectedValueOnce(new Error('resolve failed'));
        await expect(fetchDiDDocument('did:plc:bad')).resolves.toBeUndefined();
        expect(errorSpy).toHaveBeenCalled();
    });

    it('fetchServiceEndpoint returns #atproto_pds endpoint or undefined on missing/error', async () => {
        resolveMock.mockResolvedValueOnce({
            id: 'did:plc:alice',
            service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.example' }],
        });
        await expect(fetchServiceEndpoint('did:plc:alice')).resolves.toBe('https://pds.example');

        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        resolveMock.mockResolvedValueOnce({ id: 'did:plc:alice', service: [] });
        await expect(fetchServiceEndpoint('did:plc:alice')).resolves.toBeUndefined();

        resolveMock.mockRejectedValueOnce(new Error('boom'));
        await expect(fetchServiceEndpoint('did:plc:alice')).resolves.toBeUndefined();
        expect(errorSpy).toHaveBeenCalled();
    });

    it('getSubFromJWT decodes sub, strips DPoP prefix, and handles invalid tokens', () => {
        const header = Buffer.from(JSON.stringify({ alg: 'ES256' })).toString('base64');
        const payload = Buffer.from(JSON.stringify({ sub: 'did:plc:alice' })).toString('base64');
        expect(getSubFromJWT(`DPoP ${header}.${payload}.sig`)).toBe('did:plc:alice');

        const emptySub = Buffer.from(JSON.stringify({})).toString('base64');
        expect(getSubFromJWT(`${header}.${emptySub}.sig`)).toBe('');

        expect(getSubFromJWT('invalid.token')).toBe('');

        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(getSubFromJWT('a.!!!notjson!!!.c')).toBe('');
        expect(errorSpy).toHaveBeenCalled();
    });
});
