import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const { mockFetch, mockRestore } = vi.hoisted(() => ({
  mockFetch: vi.fn(),
  mockRestore: vi.fn(),
}));

vi.mock('@/logic/HandleOauthClientNode', () => ({
  getOAuthClient: vi.fn().mockResolvedValue({
    restore: mockRestore,
  }),
  verifySignedDid: vi.fn((signedDid: string) => {
    if (signedDid === 'did:plc:valid.sig') return 'did:plc:valid';
    return null;
  }),
}));

vi.stubEnv('NEXT_PUBLIC_URL', 'http://localhost:3000');

import { GET as getSpaceGET } from '@app/xrpc/com.atproto.space.getSpace/route';
import { POST as createRecordPOST } from '@app/xrpc/com.atproto.space.createRecord/route';
import { GET as listRecordsGET } from '@app/xrpc/com.atproto.space.listRecords/route';
import { POST as deleteRecordPOST } from '@app/xrpc/com.atproto.space.deleteRecord/route';
import { POST as createSpacePOST } from '@app/xrpc/com.atproto.space.createSpace/route';
import { GET as listMembersGET } from '@app/xrpc/com.atproto.memberspace.listMembers/route';
import { POST as deleteSpacePOST } from '@app/xrpc/com.atproto.space.deleteSpace/route';
import { proxySpaceXrpc } from '@/logic/privateBookmark/serverSpaceProxy';

describe('xRPC: Space Proxy Routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockReset();
    mockRestore.mockResolvedValue({
      serverMetadata: { issuer: 'https://pds.example.com' },
      fetchHandler: mockFetch,
      fetch: mockFetch,
    });
  });

  describe('com.atproto.space.getSpace', () => {
    it.each([
      'at://did:plc:valid/space/blue.rito.space.bookmark/self',
      'at:space/example.com/blue.rito.space.bookmark/self',
      'at:space/did:plc:valid/blue.rito.space.bookmark',
      'at:space/did:plc:valid/blue.rito.space.bookmark/self/extra',
    ])('rejects invalid or legacy space params: %s', async (space) => {
      const req = new NextRequest(`http://localhost/xrpc/com.atproto.space.getSpace?${new URLSearchParams({ space })}`);
      req.cookies.set('USER_DID', 'did:plc:valid.sig');
      expect((await getSpaceGET(req)).status).toBe(400);
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('returns 401 when session cookie is missing', async () => {
      const req = new NextRequest('http://localhost/xrpc/com.atproto.space.getSpace?space=at:space/did:plc:valid/blue.rito.space.bookmark/self', {
        headers: { referer: 'http://localhost:3000/my/bookmark' },
      });
      const res = await getSpaceGET(req);
      expect(res.status).toBe(401);
    });

    it('returns 200 with Cache-Control no-store on successful PDS call', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ space: 'at:space/did:plc:valid/blue.rito.space.bookmark/self' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      const req = new NextRequest('http://localhost/xrpc/com.atproto.space.getSpace?space=at:space/did:plc:valid/blue.rito.space.bookmark/self', {
        headers: { referer: 'http://localhost:3000/my/bookmark' },
      });
      req.cookies.set('USER_DID', 'did:plc:valid.sig');

      const res = await getSpaceGET(req);
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(res.headers.get('Cache-Control')).toContain('no-store');
      expect(data.space).toBe('at:space/did:plc:valid/blue.rito.space.bookmark/self');
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/xrpc/com.atproto.space.getSpace?space='),
        expect.objectContaining({ method: 'GET' })
      );
    });

    it('returns 404 when space is not found', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'SpaceNotFound', message: 'Space does not exist' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      const req = new NextRequest('http://localhost/xrpc/com.atproto.space.getSpace?space=at:space/did:plc:valid/blue.rito.space.bookmark/self', {
        headers: { referer: 'http://localhost:3000/my/bookmark' },
      });
      req.cookies.set('USER_DID', 'did:plc:valid.sig');

      const res = await getSpaceGET(req);
      expect(res.status).toBe(404);
    });
  });

  describe('com.atproto.space.createRecord', () => {
    it('returns 403 when CSRF token is missing on procedure', async () => {
      const req = new NextRequest('http://localhost/xrpc/com.atproto.space.createRecord', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          referer: 'http://localhost:3000/bookmark/register',
        },
        body: JSON.stringify({
          space: 'at:space/did:plc:valid/blue.rito.space.bookmark/self',
          repo: 'did:plc:valid',
          collection: 'blue.rito.private.feed.bookmark',
          rkey: '123',
          record: { $type: 'blue.rito.private.feed.bookmark', subject: 'https://example.com' },
        }),
      });
      req.cookies.set('USER_DID', 'did:plc:valid.sig');

      const res = await createRecordPOST(req);
      expect(res.status).toBe(403);
    });

    it('returns 403 when CSRF token does not match cookie', async () => {
      const req = new NextRequest('http://localhost/xrpc/com.atproto.space.createRecord', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          referer: 'http://localhost:3000/bookmark/register',
          'X-CSRF-Token': 'tokenA',
        },
        body: JSON.stringify({
          space: 'at:space/did:plc:valid/blue.rito.space.bookmark/self',
          repo: 'did:plc:valid',
          collection: 'blue.rito.private.feed.bookmark',
          rkey: '123',
          record: { $type: 'blue.rito.private.feed.bookmark', subject: 'https://example.com' },
        }),
      });
      req.cookies.set('USER_DID', 'did:plc:valid.sig');
      req.cookies.set('CSRF_TOKEN', 'tokenB');

      const res = await createRecordPOST(req);
      expect(res.status).toBe(403);
    });

    it('proxies createRecord procedure to PDS with valid CSRF token and body', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            uri: 'at:space/did:plc:valid/blue.rito.space.bookmark/self/did:plc:valid/blue.rito.private.feed.bookmark/123',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

      const req = new NextRequest('http://localhost/xrpc/com.atproto.space.createRecord', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          referer: 'http://localhost:3000/bookmark/register',
          'X-CSRF-Token': 'valid-csrf-token',
        },
        body: JSON.stringify({
          space: 'at:space/did:plc:valid/blue.rito.space.bookmark/self',
          repo: 'did:plc:valid',
          collection: 'blue.rito.private.feed.bookmark',
          rkey: '123',
          record: { $type: 'blue.rito.private.feed.bookmark', subject: 'https://example.com' },
        }),
      });
      req.cookies.set('USER_DID', 'did:plc:valid.sig');
      req.cookies.set('CSRF_TOKEN', 'valid-csrf-token');

      const res = await createRecordPOST(req);
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.uri).toContain('blue.rito.private.feed.bookmark');
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/xrpc/com.atproto.space.createRecord'),
        expect.objectContaining({ method: 'POST' })
      );
    });

    it('rejects a record write targeting another DID', async () => {
      const req = new NextRequest('http://localhost/xrpc/com.atproto.space.createRecord', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          referer: 'http://localhost:3000/bookmark/register',
          'X-CSRF-Token': 'valid-csrf-token',
        },
        body: JSON.stringify({
          space: 'at:space/did:plc:other/blue.rito.space.bookmark/self',
          repo: 'did:plc:other',
          collection: 'blue.rito.private.feed.bookmark',
          rkey: '123',
          record: { $type: 'blue.rito.private.feed.bookmark', subject: 'https://example.com' },
        }),
      });
      req.cookies.set('USER_DID', 'did:plc:valid.sig');
      req.cookies.set('CSRF_TOKEN', 'valid-csrf-token');

      const res = await createRecordPOST(req);

      expect(res.status).toBe(400);
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  describe('com.atproto.space.listRecords', () => {
    it('rejects a query targeting another DID', async () => {
      const req = new NextRequest(
        'http://localhost/xrpc/com.atproto.space.listRecords?space=at%3Aspace%2Fdid%3Aplc%3Aother%2Fblue.rito.space.bookmark%2Fself&repo=did%3Aplc%3Aother&collection=blue.rito.private.feed.bookmark&limit=30',
        { headers: { referer: 'http://localhost:3000/my/bookmark' } },
      );
      req.cookies.set('USER_DID', 'did:plc:valid.sig');

      const res = await listRecordsGET(req);

      expect(res.status).toBe(400);
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  describe('com.atproto.space.deleteRecord', () => {
    it('proxies deleteRecord procedure to PDS with valid CSRF', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      const req = new NextRequest('http://localhost/xrpc/com.atproto.space.deleteRecord', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          referer: 'http://localhost:3000/my/bookmark',
          'X-CSRF-Token': 'delete-csrf-token',
        },
        body: JSON.stringify({
          space: 'at:space/did:plc:valid/blue.rito.space.bookmark/self',
          collection: 'blue.rito.private.feed.bookmark',
          rkey: '123',
          repo: 'did:plc:valid',
        }),
      });
      req.cookies.set('USER_DID', 'did:plc:valid.sig');
      req.cookies.set('CSRF_TOKEN', 'delete-csrf-token');

      const res = await deleteRecordPOST(req);
      expect(res.status).toBe(200);
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/xrpc/com.atproto.space.deleteRecord'),
        expect.objectContaining({ method: 'POST' })
      );
    });
  });

  describe('com.atproto.space.createSpace', () => {
    const policy = { $type: 'com.atproto.personalspace.policy' };
    const validBody = { spaceType: 'blue.rito.space.bookmark', skey: 'self', policy };
    it.each([
      [validBody, 200],
      [{ ...validBody, type: validBody.spaceType }, 400],
      [{ ...validBody, policy: { $type: 'com.atproto.memberspace.policy', publicRead: true } }, 400],
      [{ ...validBody, policy: { ...policy, publicWrite: true } }, 400],
    ])('validates the personalspace policy request %#', async (body, status) => {
      mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({ uri: 'space' })));
      const req = new NextRequest('http://localhost/xrpc/com.atproto.space.createSpace', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': 'csrf' }, body: JSON.stringify(body),
      });
      req.cookies.set('USER_DID', 'did:plc:valid.sig');
      req.cookies.set('CSRF_TOKEN', 'csrf');
      expect((await createSpacePOST(req)).status).toBe(status);
      if (status === 200) expect(mockFetch).toHaveBeenCalledWith('/xrpc/com.atproto.space.createSpace', expect.objectContaining({ body: JSON.stringify(body) }));
      else expect(mockFetch).not.toHaveBeenCalled();
    });

    it('rejects additional access-policy fields', async () => {
      const req = new NextRequest('http://localhost/xrpc/com.atproto.space.createSpace', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          referer: 'http://localhost:3000/my/bookmark',
          'X-CSRF-Token': 'valid-csrf-token',
        },
        body: JSON.stringify({
          spaceType: 'blue.rito.space.bookmark',
          skey: 'self',
          writePolicy: {
            $type: 'com.atproto.simplespace.defs#memberListPolicy',
          },
          readPolicy: {
            $type: 'com.atproto.simplespace.defs#memberListPolicy',
            members: ['did:plc:other'],
          },
          appAccess: { $type: 'com.atproto.simplespace.defs#open' },
        }),
      });
      req.cookies.set('USER_DID', 'did:plc:valid.sig');
      req.cookies.set('CSRF_TOKEN', 'valid-csrf-token');

      const res = await createSpacePOST(req);

      expect(res.status).toBe(400);
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  describe('member listing and error preservation', () => {
    it.each(['valid', 'other'])('restricts member inspection to the owner space: %s', async (owner) => {
      mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({ members: [] })));
      const params = new URLSearchParams({ space: `at:space/did:plc:${owner}/blue.rito.space.bookmark/self`, cursor: 'next', limit: '100' });
      const req = new NextRequest(`http://localhost/xrpc/com.atproto.memberspace.listMembers?${params}`);
      req.cookies.set('USER_DID', 'did:plc:valid.sig');
      const res = await listMembersGET(req);
      expect(res.status).toBe(owner === 'valid' ? 200 : 400);
      if (owner === 'valid') expect(res.headers.get('Cache-Control')).toContain('no-store');
      else expect(mockFetch).not.toHaveBeenCalled();
    });
    it('preserves an unknown endpoint 404 instead of reporting a missing space', async () => {
      mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'XRPCNotSupported' }), { status: 404 }));
      const req = new NextRequest('http://localhost/xrpc/com.atproto.space.getSpace?space=at:space/did:plc:valid/blue.rito.space.bookmark/self');
      req.cookies.set('USER_DID', 'did:plc:valid.sig');
      expect(await (await getSpaceGET(req)).json()).toMatchObject({ error: 'XRPCNotSupported' });
    });
  });

  describe('com.atproto.space.deleteSpace', () => {
    it('proxies deletion of the signed-in users private bookmark space', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({}), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      const req = new NextRequest('http://localhost/xrpc/com.atproto.space.deleteSpace', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          referer: 'http://localhost:3000/settings',
          'X-CSRF-Token': 'delete-space-csrf-token',
        },
        body: JSON.stringify({
          space: 'at:space/did:plc:valid/blue.rito.space.bookmark/self',
        }),
      });
      req.cookies.set('USER_DID', 'did:plc:valid.sig');
      req.cookies.set('CSRF_TOKEN', 'delete-space-csrf-token');

      const res = await deleteSpacePOST(req);

      expect(res.status).toBe(200);
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/xrpc/com.atproto.space.deleteSpace'),
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            space: 'at:space/did:plc:valid/blue.rito.space.bookmark/self',
          }),
        })
      );
    });

    it('rejects deletion of another users space', async () => {
      const req = new NextRequest('http://localhost/xrpc/com.atproto.space.deleteSpace', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          referer: 'http://localhost:3000/settings',
          'X-CSRF-Token': 'delete-space-csrf-token',
        },
        body: JSON.stringify({
          space: 'at:space/did:plc:other/blue.rito.space.bookmark/self',
        }),
      });
      req.cookies.set('USER_DID', 'did:plc:valid.sig');
      req.cookies.set('CSRF_TOKEN', 'delete-space-csrf-token');

      const res = await deleteSpacePOST(req);

      expect(res.status).toBe(400);
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('rejects unexpected deletion fields', async () => {
      const req = new NextRequest('http://localhost/xrpc/com.atproto.space.deleteSpace', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          referer: 'http://localhost:3000/settings',
          'X-CSRF-Token': 'delete-space-csrf-token',
        },
        body: JSON.stringify({
          space: 'at:space/did:plc:valid/blue.rito.space.bookmark/self',
          repo: 'did:plc:valid',
        }),
      });
      req.cookies.set('USER_DID', 'did:plc:valid.sig');
      req.cookies.set('CSRF_TOKEN', 'delete-space-csrf-token');

      const res = await deleteSpacePOST(req);

      expect(res.status).toBe(400);
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  describe('request validation and upstream failures', () => {
    const space = 'at:space/did:plc:valid/blue.rito.space.bookmark/self';
    const target = { space, repo: 'did:plc:valid', collection: 'blue.rito.private.feed.bookmark' };
    const record = { ...target, rkey: 'key', record: { $type: target.collection } };

    function query(method: string, params: Record<string, string>, cookie = 'did:plc:valid.sig', referer?: string) {
      const req = new NextRequest(`http://localhost/xrpc/${method}?${new URLSearchParams(params)}`, { headers: referer ? { referer } : {} });
      req.cookies.set('USER_DID', cookie);
      return proxySpaceXrpc(req, { method, type: 'query' });
    }

    function procedure(method: string, body: unknown, raw = false) {
      const req = new NextRequest(`http://localhost/xrpc/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': 'token' }, body: raw ? String(body) : JSON.stringify(body) });
      req.cookies.set('USER_DID', 'did:plc:valid.sig');
      req.cookies.set('CSRF_TOKEN', 'token');
      return proxySpaceXrpc(req, { method, type: 'procedure' });
    }

    it('rejects invalid signatures and foreign origins', async () => {
      expect((await query('com.atproto.space.getSpace', { space }, 'invalid')).status).toBe(401);
      expect((await query('com.atproto.space.getSpace', { space }, undefined, 'https://foreign.example')).status).toBe(403);
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it.each([
      ['com.atproto.space.getSpace', { space, extra: 'x' }],
      ['com.atproto.memberspace.listMembers', { space, extra: 'x' }],
      ['com.atproto.memberspace.listMembers', { space, limit: '1.5' }],
      ['com.atproto.memberspace.listMembers', { space, limit: '0' }],
      ['com.atproto.memberspace.listMembers', { space, limit: '1001' }],
      ['com.atproto.memberspace.listMembers', { space, cursor: 'x'.repeat(2049) }],
      ['com.atproto.space.listRecords', { ...target, extra: 'x' }],
      ['com.atproto.space.listRecords', { ...target, repo: 'other' }],
      ['com.atproto.space.listRecords', { ...target, collection: 'other' }],
      ['com.atproto.space.listRecords', { ...target, limit: '0' }],
      ['com.atproto.space.listRecords', { ...target, limit: '101' }],
      ['com.atproto.space.listRecords', { ...target, limit: '1.5' }],
      ['com.atproto.space.listRecords', { ...target, cursor: 'x'.repeat(2049) }],
      ['com.atproto.space.getRecord', { ...target, rkey: 'key', extra: 'x' }],
      ['com.atproto.space.getRecord', { ...target, space: 'other', rkey: 'key' }],
      ['com.atproto.space.getRecord', { ...target, repo: 'other', rkey: 'key' }],
      ['com.atproto.space.getRecord', { ...target, collection: 'other', rkey: 'key' }],
      ['com.atproto.space.getRecord', { ...target, rkey: '' }],
      ['com.atproto.space.getRecord', { ...target, rkey: 'a/b' }],
      ['com.atproto.space.getRecord', { ...target, rkey: 'a'.repeat(513) }],
      ['unknown.method', { space }],
    ] as [string, Record<string, string>][])('rejects invalid query for %s %#', async (method, params) => {
      const result = await query(method, params);
      expect(result.status).toBe(400);
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it.each([
      ['com.atproto.memberspace.listMembers', { space }],
      ['com.atproto.space.listRecords', target],
      ['com.atproto.space.getRecord', { ...target, rkey: 'key' }],
    ] as [string, Record<string, string>][])('forwards valid queries for %s', async (method, params) => {
      mockRestore.mockResolvedValueOnce({ fetch: mockFetch });
      mockFetch.mockResolvedValueOnce(Response.json({ ok: true }));
      expect((await query(method, params)).status).toBe(200);
      expect(mockFetch).toHaveBeenCalledWith(expect.stringContaining(method), expect.objectContaining({ method: 'GET' }));
    });

    it.each([
      ['com.atproto.space.createSpace', { spaceType: 'other', skey: 'self', policy: {} }],
      ['com.atproto.space.createSpace', { spaceType: 'blue.rito.space.bookmark', skey: 'other', policy: {} }],
      ['com.atproto.space.createSpace', { spaceType: 'blue.rito.space.bookmark', skey: 'self', policy: null }],
      ['com.atproto.space.createSpace', { spaceType: 'blue.rito.space.bookmark', skey: 'self', policy: { $type: 123 } }],
      ['com.atproto.space.createRecord', { ...record, extra: true }],
      ['com.atproto.space.putRecord', { ...record, repo: 'other' }],
      ['com.atproto.space.putRecord', { ...record, collection: 'other' }],
      ['com.atproto.space.putRecord', { ...record, rkey: null }],
      ['com.atproto.space.putRecord', { ...record, record: null }],
      ['com.atproto.space.putRecord', { ...record, record: { $type: 'other' } }],
      ['com.atproto.space.deleteRecord', { ...target, rkey: 'key', extra: true }],
      ['com.atproto.space.deleteRecord', []],
      ['com.atproto.space.deleteRecord', null],
      ['unknown.method', {}],
    ] as [string, unknown][])('rejects invalid procedure for %s %#', async (method, body) => {
      expect((await procedure(method, body)).status).toBe(400);
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('rejects malformed JSON and forwards valid record updates', async () => {
      expect((await procedure('com.atproto.space.putRecord', '{broken', true)).status).toBe(400);
      mockFetch.mockResolvedValueOnce(Response.json({ uri: 'updated' }));
      expect((await procedure('com.atproto.space.putRecord', record)).status).toBe(200);
      expect(mockFetch).toHaveBeenCalledWith('/xrpc/com.atproto.space.putRecord', expect.objectContaining({ body: JSON.stringify(record) }));
    });

    it.each([
      [new Error('other side closed'), 501, 'PdsNotSupported'],
      [{ code: 'UND_ERR_SOCKET' }, 501, 'PdsNotSupported'],
      [{ cause: { code: 'UND_ERR_SOCKET' } }, 501, 'PdsNotSupported'],
      [new Error('UND_ERR_SOCKET'), 501, 'PdsNotSupported'],
      [{ error: 'SpaceNotFound' }, 404, 'SpaceNotFound'],
      [new Error('RecordNotFound'), 404, 'SpaceError'],
      [{ status: 403, error: 'Forbidden' }, 403, 'Forbidden'],
      [{ statusCode: 429 }, 429, 'SpaceError'],
      [{ status: 200 }, 500, 'SpaceError'],
      [{ status: 600 }, 500, 'SpaceError'],
      ['unknown', 500, 'SpaceError'],
    ] as [unknown, number, string][])('normalizes upstream exceptions %#', async (error, status, code) => {
      mockFetch.mockRejectedValueOnce(error);
      const res = await query('com.atproto.space.getSpace', { space });
      expect(res.status).toBe(status);
      expect(await res.json()).toMatchObject({ error: code });
    });

    it('handles invalid upstream response bodies and unexpected statuses', async () => {
      mockFetch.mockResolvedValueOnce(new Response('invalid', { status: 502 }));
      const res = await query('com.atproto.space.getSpace', { space });
      expect(res.status).toBe(502);
      expect(await res.json()).toMatchObject({ error: 'SpaceError' });
      mockFetch.mockResolvedValueOnce(new Response(null, { status: 302 }));
      expect((await query('com.atproto.space.getSpace', { space })).status).toBe(500);
    });
  });
});
