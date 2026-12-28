import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkSpaceCapability, initializeSpace, deletePrivateBookmarkSpace, listPrivateBookmarks, getPrivateBookmarkRecord, createPrivateBookmarkRecord, deletePrivateBookmarkRecord, getRecordUri, requestPrivateAuthorization } from '../pdsClient';

const fetchMock = vi.fn();

describe('deletePrivateBookmarkSpace', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it('sends only the current users fixed private bookmark space', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrfToken: 'csrf-token' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 200 }));

    const result = await deletePrivateBookmarkSpace('did:plc:testuser');

    expect(result).toEqual({ success: true });
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/xrpc/com.atproto.space.deleteSpace',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ 'X-CSRF-Token': 'csrf-token' }),
        body: JSON.stringify({
          space: 'at:space/did:plc:testuser/blue.rito.space.bookmark/self',
        }),
      })
    );
  });

  it('treats an already missing space as successfully deleted', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrfToken: 'csrf-token' }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'SpaceNotFound' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    await expect(deletePrivateBookmarkSpace('did:plc:testuser')).resolves.toEqual({ success: true });
  });

  it('returns the PDS error when deletion is rejected', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrfToken: 'csrf-token' }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'NotSpaceOwner', message: 'The caller is not the space owner' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    await expect(deletePrivateBookmarkSpace('did:plc:testuser')).resolves.toEqual({
      success: false,
      error: 'The caller is not the space owner',
    });
  });
});

describe('private bookmark record operations', () => {
  const did = 'did:plc:testuser';
  const record = { subject: 'https://example.com', comments: [{ lang: 'ja' as const, title: 'Title' }], tags: ['tech'], createdAt: '2025-01-01T00:00:00Z', ogpTitle: 'Title', ogpDescription: 'Description', ogpImage: 'https://example.com/image' };
  const uri = getRecordUri(did, 'key');
  const respond = (data: unknown, status = 200) => Response.json(data, { status });
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterAll(() => vi.unstubAllGlobals());

  it('lists records with their full metadata and reconstructs missing URIs', async () => {
    fetchMock.mockResolvedValueOnce(respond({ cursor: 'next', records: [{ uri, cid: 'cid', value: record }, { rkey: 'other' }, {}] }));
    const result = await listPrivateBookmarks(did, 'previous', 12);
    expect(result.cursor).toBe('next');
    expect(result.bookmarks[0]).toEqual({ ...record, uri, rkey: 'key', cid: 'cid' });
    expect(result.bookmarks[1]).toEqual(expect.objectContaining({ uri: getRecordUri(did, 'other'), tags: [], comments: [], subject: '' }));
    expect(result.bookmarks[2].rkey).toBe('');
    expect(fetchMock.mock.calls[0][0]).toContain('cursor=previous');
    expect(fetchMock.mock.calls[0][0]).toContain('limit=12');
  });
  it('handles missing records', async () => {
    fetchMock.mockResolvedValueOnce(respond({ records: null }));
    expect(await listPrivateBookmarks(did)).toEqual({ bookmarks: [], cursor: null });
  });
  it('gets individual records and fills defaults', async () => {
    fetchMock.mockResolvedValueOnce(respond({ uri, cid: 'cid', value: record })).mockResolvedValueOnce(respond({}));
    expect(await getPrivateBookmarkRecord(did, 'key')).toEqual({ bookmark: { ...record, uri, cid: 'cid', rkey: 'key' } });
    expect((await getPrivateBookmarkRecord(did, 'key')).bookmark).toEqual(expect.objectContaining({ uri, subject: '', comments: [], tags: [] }));
  });
  it('creates a record and updates an existing key using the correct endpoints', async () => {
    fetchMock.mockResolvedValueOnce(respond({ csrfToken: 'token' })).mockResolvedValueOnce(respond({ uri })).mockResolvedValueOnce(respond({})).mockResolvedValueOnce(respond({}));
    const created = await createPrivateBookmarkRecord(did, record);
    expect(created).toEqual({ success: true, uri, rkey: expect.any(String) });
    expect(fetchMock.mock.calls[1][0]).toContain('createRecord');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).record).toEqual({ $type: 'blue.rito.private.feed.bookmark', ...record });
    const updated = await createPrivateBookmarkRecord(did, { subject: record.subject, comments: [], tags: [] }, 'key');
    expect(updated).toEqual({ success: true, uri, rkey: 'key' });
    expect(fetchMock.mock.calls[3][0]).toContain('putRecord');
    expect(JSON.parse(fetchMock.mock.calls[3][1].body).record.tags).toBeUndefined();
  });
  it('deletes only the current user record', async () => {
    fetchMock.mockRejectedValueOnce(new Error('csrf unavailable')).mockResolvedValueOnce(respond({}));
    expect(await deletePrivateBookmarkRecord(did, 'key')).toEqual({ success: true });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ space: `at:space/${did}/blue.rito.space.bookmark/self`, collection: 'blue.rito.private.feed.bookmark', repo: did, rkey: 'key' });
  });
  it.each([
    { name: 'list', run: () => listPrivateBookmarks(did), fallback: 'Failed to fetch private bookmarks (403)', write: false },
    { name: 'get', run: () => getPrivateBookmarkRecord(did, 'key'), fallback: 'Failed to fetch record (403)', write: false },
    { name: 'create', run: () => createPrivateBookmarkRecord(did, record, 'key'), fallback: 'Failed to create private bookmark (403)', write: true },
    { name: 'delete', run: () => deletePrivateBookmarkRecord(did, 'key'), fallback: 'Failed to delete record (403)', write: true },
    { name: 'initialize space', run: () => initializeSpace(did), fallback: 'Failed to create space (403)', write: true },
    { name: 'delete space', run: () => deletePrivateBookmarkSpace(did), fallback: 'Failed to delete space (403)', write: true },
  ])('reports HTTP and network failures for $name', async ({ run, fallback, write }) => {
    if (write) fetchMock.mockResolvedValueOnce(respond({ csrfToken: 'token' }));
    fetchMock.mockResolvedValueOnce(respond({ message: 'Denied' }, 403));
    expect(await run()).toEqual(expect.objectContaining({ error: 'Denied' }));
    if (write) fetchMock.mockResolvedValueOnce(respond({ csrfToken: 'token' }));
    fetchMock.mockResolvedValueOnce(new Response('invalid json', { status: 403 }));
    expect(await run()).toEqual(expect.objectContaining({ error: fallback }));
    if (write) fetchMock.mockResolvedValueOnce(respond({ csrfToken: 'token' }));
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    expect(await run()).toEqual(expect.objectContaining({ error: 'offline' }));
  });
  it('reports authorization failure and preserves the requested return destination', async () => {
    fetchMock.mockResolvedValueOnce(respond({ csrfToken: 'token' })).mockResolvedValueOnce(respond({ error: 'Denied' }, 403));
    await expect(requestPrivateAuthorization('/ja/my/bookmark')).rejects.toThrow('Denied');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ returnTo: '/ja/my/bookmark', csrf: 'token' });
    fetchMock.mockResolvedValueOnce(respond({ csrfToken: 'token' })).mockResolvedValueOnce(respond({ message: 'Unavailable' }, 500));
    await expect(requestPrivateAuthorization()).rejects.toThrow('Unavailable');
  });
  it('validates authorization redirect URLs before navigating', async () => {
    const originalWindow = globalThis.window;
    const mockLocation = {
      href: 'https://rito.blue/ja/my/bookmark',
      origin: 'https://rito.blue',
      assign: vi.fn((next: string) => {
        mockLocation.href = next;
      }),
    };
    vi.stubGlobal('window', { location: mockLocation });
    try {
      fetchMock.mockResolvedValueOnce(respond({ csrfToken: 'token' })).mockResolvedValueOnce(respond({ url: 123 }));
      await expect(requestPrivateAuthorization('/ja/my/bookmark')).rejects.toThrow(new TypeError('Invalid authorization URL'));
      expect(mockLocation.assign).not.toHaveBeenCalled();

      fetchMock.mockResolvedValueOnce(respond({ csrfToken: 'token' })).mockResolvedValueOnce(respond({ url: 'javascript:alert(1)' }));
      await expect(requestPrivateAuthorization('/ja/my/bookmark')).rejects.toThrow('Unsafe redirect URL');
      expect(mockLocation.assign).not.toHaveBeenCalled();
      expect(mockLocation.href).toBe('https://rito.blue/ja/my/bookmark');

      fetchMock.mockResolvedValueOnce(respond({ csrfToken: 'token' })).mockResolvedValueOnce(respond({ url: 'http://evil.example/oauth' }));
      await expect(requestPrivateAuthorization('/ja/my/bookmark')).rejects.toThrow('Unsafe redirect URL');
      expect(mockLocation.assign).not.toHaveBeenCalled();
      expect(mockLocation.href).toBe('https://rito.blue/ja/my/bookmark');

      fetchMock.mockResolvedValueOnce(respond({ csrfToken: 'token' })).mockResolvedValueOnce(respond({ url: 'https://pds.example/oauth/authorize' }));
      await expect(requestPrivateAuthorization('/ja/my/bookmark')).resolves.toBeUndefined();
      expect(mockLocation.assign).toHaveBeenCalledWith('https://pds.example/oauth/authorize');
      expect(mockLocation.href).toBe('https://pds.example/oauth/authorize');

      fetchMock.mockResolvedValueOnce(respond({ csrfToken: 'token' })).mockResolvedValueOnce(respond({ url: 'http://localhost:3000/oauth' }));
      await expect(requestPrivateAuthorization('/ja/my/bookmark')).resolves.toBeUndefined();
      expect(mockLocation.assign).toHaveBeenCalledWith('http://localhost:3000/oauth');

      fetchMock.mockResolvedValueOnce(respond({ csrfToken: 'token' })).mockResolvedValueOnce(respond({ url: 'http://127.0.0.1:3000/oauth' }));
      await expect(requestPrivateAuthorization('/ja/my/bookmark')).resolves.toBeUndefined();
      expect(mockLocation.assign).toHaveBeenCalledWith('http://127.0.0.1:3000/oauth');

      mockLocation.assign.mockClear();
      fetchMock.mockResolvedValueOnce(respond({ csrfToken: 'token' })).mockResolvedValueOnce(respond({ url: 'https://user:pass@pds.example/oauth' }));
      await expect(requestPrivateAuthorization('/ja/my/bookmark')).rejects.toThrow('Unsafe redirect URL');
      expect(mockLocation.assign).not.toHaveBeenCalled();

      fetchMock.mockResolvedValueOnce(respond({ csrfToken: 'token' })).mockResolvedValueOnce(respond({ url: 'https://user@pds.example/oauth' }));
      await expect(requestPrivateAuthorization('/ja/my/bookmark')).rejects.toThrow('Unsafe redirect URL');
      expect(mockLocation.assign).not.toHaveBeenCalled();
    } finally {
      vi.stubGlobal('window', originalWindow);
    }
  });

  it('falls back to HTTP status when authorization error payload is empty', async () => {
    fetchMock.mockResolvedValueOnce(respond({ csrfToken: 'token' })).mockResolvedValueOnce(respond({}, 502));
    await expect(requestPrivateAuthorization('/ja/my/bookmark')).rejects.toThrow('HTTP 502');
  });

  it.each([
    { name: 'list', run: () => listPrivateBookmarks(did), fallback: 'Failed to list records', write: false },
    { name: 'get', run: () => getPrivateBookmarkRecord(did, 'key'), fallback: 'Network error fetching record', write: false },
    { name: 'create', run: () => createPrivateBookmarkRecord(did, record, 'key'), fallback: 'Network error creating private bookmark', write: true },
    { name: 'delete', run: () => deletePrivateBookmarkRecord(did, 'key'), fallback: 'Network error deleting record', write: true },
    { name: 'initialize space', run: () => initializeSpace(did), fallback: 'Network error initializing space', write: true },
    { name: 'delete space', run: () => deletePrivateBookmarkSpace(did), fallback: 'Network error deleting space', write: true },
  ])('uses fallback message on non-Error rejection for $name', async ({ run, fallback, write }) => {
    if (write) fetchMock.mockResolvedValueOnce(respond({ csrfToken: 'token' }));
    fetchMock.mockRejectedValueOnce('raw-network-failure');
    expect(await run()).toEqual(expect.objectContaining({ error: fallback }));
  });
});


describe('spaces alpha compatibility', () => {
  const did = 'did:plc:testuser';
  const uri = `at:space/${did}/blue.rito.space.bookmark/self`;
  const policy = { $type: 'com.atproto.memberspace.policy' };
  const configuration = { space: uri, policy };
  const respond = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterAll(() => vi.unstubAllGlobals());

  it('creates a personalspace and verifies access before reporting success', async () => {
    fetchMock.mockResolvedValueOnce(respond({ csrfToken: 'csrf' }))
      .mockResolvedValueOnce(respond({ space: uri }))
      .mockResolvedValueOnce(respond({ space: uri, policy: { $type: 'com.atproto.personalspace.policy' } }))
      .mockResolvedValueOnce(respond({ records: [] }));
    expect((await initializeSpace(did)).success).toBe(true);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
      spaceType: 'blue.rito.space.bookmark', skey: 'self',
      policy: { $type: 'com.atproto.personalspace.policy' },
    });
  });

  it.each([
    [404, 'SpaceNotFound', 'needs_space'],
    [404, 'XRPCNotSupported', 'unsupported'],
    [400, 'InvalidRequest', 'error'],
    [403, 'ScopeMissingError', 'needs_auth'],
    [502, 'UpstreamError', 'error'],
    [503, 'Unavailable', 'error'],
    [400, 'RepoTakendown', 'error'],
    [400, 'RepoDeactivated', 'error'],
    [401, 'AccountDeactivated', 'error'],
  ])('classifies %s %s as %s', async (httpStatus, error, status) => {
    fetchMock.mockResolvedValueOnce(respond({ error }, httpStatus));
    expect((await checkSpaceCapability(did)).status).toBe(status);
  });

  it('keeps a migrated memberspace usable after inspecting all member pages', async () => {
    fetchMock.mockResolvedValueOnce(respond({ space: uri, policy: {
      ...policy, publicRead: false, publicWrite: false, publishPolicy: false, publishMembers: false,
    } }))
      .mockResolvedValueOnce(respond({ members: [{ did, read: true, write: true }], cursor: 'next' }))
      .mockResolvedValueOnce(respond({ members: [] }))
      .mockResolvedValueOnce(respond({ records: [] }));
    expect((await checkSpaceCapability(did)).status).toBe('ready');
    expect(fetchMock.mock.calls[1][0]).toContain('com.atproto.memberspace.listMembers');
    expect(fetchMock.mock.calls[2][0]).toContain('cursor=next');
  });

  it('uses personalspace without requesting members', async () => {
    fetchMock.mockResolvedValueOnce(respond({ space: uri, policy: { $type: 'com.atproto.personalspace.policy' } }))
      .mockResolvedValueOnce(respond({ records: [] }));
    expect((await checkSpaceCapability(did)).status).toBe('ready');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toContain('com.atproto.space.getSpace');
    expect(fetchMock.mock.calls[1][0]).toContain('com.atproto.space.listRecords');
  });

  it.each([
    { ...policy, publicWrite: true },
    { ...policy, publishPolicy: true },
    { ...policy, publishMembers: true },
    { ...policy, allowedApps: [] },
    { $type: 'com.atproto.managedspace.policy', managingApp: did },
  ])('rejects an unsafe or unverified policy: %j', async (policy) => {
    fetchMock.mockResolvedValueOnce(respond({ space: uri, policy }));
    expect((await checkSpaceCapability(did)).status).toBe('error');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('rejects public read access', async () => {
    fetchMock.mockResolvedValueOnce(respond({ ...configuration, policy: { ...policy, publicRead: true } }));
    expect((await checkSpaceCapability(did)).status).toBe('error');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('checks later member pages and rejects another member', async () => {
    fetchMock.mockResolvedValueOnce(respond(configuration))
      .mockResolvedValueOnce(respond({ members: [{ did, read: true, write: true }], cursor: 'next' }))
      .mockResolvedValueOnce(respond({ members: [{ did: 'did:plc:other', read: true, write: false }] }));
    expect((await checkSpaceCapability(did)).status).toBe('error');
    expect(fetchMock.mock.calls[2][0]).toContain('cursor=next');
  });

  it('verifies an already existing space instead of trusting the conflict', async () => {
    fetchMock.mockResolvedValueOnce(respond({ csrfToken: 'csrf' }))
      .mockResolvedValueOnce(respond({ error: 'SpaceAlreadyExists' }, 400))
      .mockResolvedValueOnce(respond({ ...configuration, policy: {} }));
    expect((await initializeSpace(did)).success).toBe(false);
  });

  it('reports an offline PDS as an error', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    expect((await checkSpaceCapability(did)).status).toBe('error');
  });

  it('handles non-string or missing error and message fields from PDS responses', async () => {
    fetchMock.mockResolvedValueOnce(respond({}, 401));
    expect(await checkSpaceCapability(did)).toEqual({
      status: 'needs_auth',
      spaceUri: uri,
      message: 'PDS returned 401',
    });

    fetchMock.mockResolvedValueOnce(respond({ message: 'Not implemented by PDS' }, 501));
    expect(await checkSpaceCapability(did)).toEqual({
      status: 'unsupported',
      spaceUri: uri,
      message: 'Not implemented by PDS',
    });

    fetchMock.mockResolvedValueOnce(respond({ error: 'SomeError', message: 123 }, 400));
    expect(await checkSpaceCapability(did)).toEqual({
      status: 'error',
      spaceUri: uri,
      message: 'PDS returned SomeError',
    });
  });

  it('rejects a mismatched space URI from getSpace', async () => {
    fetchMock.mockResolvedValueOnce(respond({
      space: 'at:space/did:plc:other/blue.rito.space.bookmark/self',
      policy: { $type: 'com.atproto.personalspace.policy' },
    }));
    expect(await checkSpaceCapability(did)).toEqual({
      status: 'error',
      spaceUri: uri,
      message: 'Private bookmark access policy could not be verified',
    });
  });

  it('propagates HTTP errors from listMembers', async () => {
    fetchMock
      .mockResolvedValueOnce(respond(configuration))
      .mockResolvedValueOnce(respond({ message: 'Member lookup failed' }, 500));
    expect(await checkSpaceCapability(did)).toEqual({
      status: 'error',
      spaceUri: uri,
      message: 'Member lookup failed',
    });
  });

  it.each([
    { label: 'non-array members', payload: { members: null } },
    { label: 'null member entry', payload: { members: [null] } },
    { label: 'non-boolean read flag', payload: { members: [{ did, read: 'true', write: true }] } },
    { label: 'non-boolean write flag', payload: { members: [{ did, read: true, write: null }] } },
  ])('rejects invalid member payloads: $label', async ({ payload }) => {
    fetchMock
      .mockResolvedValueOnce(respond(configuration))
      .mockResolvedValueOnce(respond(payload));
    expect(await checkSpaceCapability(did)).toEqual({
      status: 'error',
      spaceUri: uri,
      message: 'Private bookmark members could not be verified',
    });
  });

  it('rejects non-string member pagination cursor', async () => {
    fetchMock
      .mockResolvedValueOnce(respond(configuration))
      .mockResolvedValueOnce(respond({ members: [{ did, read: true, write: true }], cursor: 42 }));
    expect(await checkSpaceCapability(did)).toEqual({
      status: 'error',
      spaceUri: uri,
      message: 'Invalid member pagination',
    });
  });

  it('rejects duplicate cyclic member pagination cursor', async () => {
    fetchMock
      .mockResolvedValueOnce(respond(configuration))
      .mockResolvedValueOnce(respond({ members: [{ did, read: true, write: true }], cursor: 'loop' }))
      .mockResolvedValueOnce(respond({ members: [{ did, read: true, write: true }], cursor: 'loop' }));
    expect(await checkSpaceCapability(did)).toEqual({
      status: 'error',
      spaceUri: uri,
      message: 'Invalid member pagination',
    });
  });

  it('propagates listRecords failure after getSpace succeeds', async () => {
    fetchMock
      .mockResolvedValueOnce(respond({ space: uri, policy: { $type: 'com.atproto.personalspace.policy' } }))
      .mockResolvedValueOnce(respond({ error: 'ScopeMissingError', message: 'Missing scope' }, 403));
    expect(await checkSpaceCapability(did)).toEqual({
      status: 'needs_auth',
      spaceUri: uri,
      message: 'Missing scope',
    });
  });
});
