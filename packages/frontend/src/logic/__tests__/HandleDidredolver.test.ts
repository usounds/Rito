import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getPdsUrl, resolveHandleViaDoH, resolveHandleViaHttp } from '../HandleDidredolver';

const did = 'did:plc:abcdefghijklmnopqrstuvwx';
const fetchMock = vi.mocked(fetch);
const answer = (data: string, type = 16) => ({ name: '_atproto.example.com', type, data, TTL: 60 });
const dns = (data: unknown) => Response.json(data, { headers: { 'content-type': 'application/dns-json' } });

beforeEach(() => fetchMock.mockReset());

describe('DID resolution', () => {
    it('selects the PDS endpoint rather than unrelated services', async () => {
        fetchMock.mockResolvedValueOnce(Response.json({ service: [{ type: 'Other', serviceEndpoint: 'other' }, { type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.example' }] }));
        expect(await getPdsUrl(did)).toBe('https://pds.example');
        fetchMock.mockResolvedValueOnce(Response.json({ service: [] }));
        expect(await getPdsUrl(did)).toBeUndefined();
    });
    it('validates HTTP DID responses', async () => {
        fetchMock.mockResolvedValueOnce(Response.json({ did }));
        expect(await resolveHandleViaHttp('example.com')).toBe(did);
        expect(fetchMock).toHaveBeenCalledWith('/api/resolveHandle?handle=example.com');
        fetchMock.mockResolvedValueOnce(Response.json({ did: 'invalid' }));
        await expect(resolveHandleViaHttp('example.com')).rejects.toThrow('failed to resolve');
        fetchMock.mockResolvedValueOnce(Response.json({}, { status: 503 }));
        await expect(resolveHandleViaHttp('example.com')).rejects.toThrow('domain is unreachable');
    });
    it('resolves a quoted TXT value while ignoring unrelated DNS answers', async () => {
        fetchMock.mockResolvedValueOnce(dns({ Status: 0, Answer: [answer('other', 1), answer('unrelated'), answer(`"did=${did}"`)] }));
        expect(await resolveHandleViaDoH('example.com')).toBe(did);
        const requestUrl = fetchMock.mock.calls[0][0] as URL;
        expect(requestUrl.searchParams.get('name')).toBe('_atproto.example.com');
    });
    it('reports multiple DID values and invalid DID values', async () => {
        fetchMock.mockResolvedValueOnce(dns({ Status: 0, Answer: [answer(`did=${did}`), answer(`did=${did}`)] }));
        await expect(resolveHandleViaDoH('example.com')).rejects.toThrow('multiple did values');
        fetchMock.mockResolvedValueOnce(dns({ Status: 0, Answer: [answer('did=invalid')] }));
        await expect(resolveHandleViaDoH('example.com')).rejects.toThrow('failed to resolve');
        fetchMock.mockResolvedValueOnce(dns({ Status: 0 }));
        await expect(resolveHandleViaDoH('example.com')).rejects.toThrow('failed to resolve');
    });
    it.each([null, {}, { Status: '0' }, { Status: 0, Answer: null }, { Status: 0, Answer: [null] }, { Status: 0, Answer: [{}] }])('rejects malformed DNS data %j', async value => {
        fetchMock.mockResolvedValueOnce(dns(value));
        await expect(resolveHandleViaDoH('example.com')).rejects.toThrow('unexpected DoH response');
    });
    it('handles errors and unexpected content types', async () => {
        fetchMock.mockResolvedValueOnce(new Response('DNS unavailable', { status: 503, headers: { 'content-type': 'text/plain' } }));
        await expect(resolveHandleViaDoH('example.com')).rejects.toThrow('DNS unavailable');
        fetchMock.mockResolvedValueOnce(Response.json({}, { status: 503 }));
        await expect(resolveHandleViaDoH('example.com')).rejects.toThrow('failed to resolve');
        fetchMock.mockResolvedValueOnce(Response.json({ Status: 0 }));
        await expect(resolveHandleViaDoH('example.com')).rejects.toThrow('unexpected response');
    });
});
