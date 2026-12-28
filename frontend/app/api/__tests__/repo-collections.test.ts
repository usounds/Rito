import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifySignedDid: vi.fn(),
  getOAuthClient: vi.fn(),
  restore: vi.fn(),
  describeRepo: vi.fn(),
  aggregateNsids: vi.fn(),
}));

vi.mock('@/logic/HandleOauthClientNode', () => ({
  verifySignedDid: mocks.verifySignedDid,
  getOAuthClient: mocks.getOAuthClient,
}));

vi.mock('@/logic/HandleNsidAggregation', () => ({
  aggregateNsids: mocks.aggregateNsids,
}));

vi.mock('@atproto/api', () => ({
  Agent: class {
    com = {
      atproto: {
        repo: {
          describeRepo: mocks.describeRepo,
        },
      },
    };
  },
}));

import { GET } from '@app/api/repo-collections/route';

function makeRequest(signedDid?: string): NextRequest {
  const req = new NextRequest('http://localhost/api/repo-collections');
  if (signedDid) {
    req.cookies.set('USER_DID', signedDid);
  }
  return req;
}

describe('API: /api/repo-collections', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOAuthClient.mockResolvedValue({ restore: mocks.restore });
  });

  it('returns 401 when USER_DID cookie is missing', async () => {
    const res = await GET(makeRequest());
    expect(res.status).toBe(401);
  });

  it('returns 401 when USER_DID signature is invalid', async () => {
    mocks.verifySignedDid.mockReturnValue(null);
    const res = await GET(makeRequest('bad-cookie'));
    expect(res.status).toBe(401);
  });

  it('returns 404 when OAuth session cannot be restored', async () => {
    mocks.verifySignedDid.mockReturnValue('did:plc:alice');
    mocks.restore.mockResolvedValue(null);

    const res = await GET(makeRequest('signed-did'));
    expect(res.status).toBe(404);
  });

  it('returns 502 when describeRepo fails', async () => {
    mocks.verifySignedDid.mockReturnValue('did:plc:alice');
    mocks.restore.mockResolvedValue({ did: 'did:plc:alice' });
    mocks.describeRepo.mockResolvedValue({ success: false, data: {} });

    const res = await GET(makeRequest('signed-did'));
    expect(res.status).toBe(502);
  });

  it('returns aggregated collections on success', async () => {
    mocks.verifySignedDid.mockReturnValue('did:plc:alice');
    mocks.restore.mockResolvedValue({ did: 'did:plc:alice' });
    mocks.describeRepo.mockResolvedValue({
      success: true,
      data: {
        did: 'did:plc:alice',
        handle: 'alice.bsky.social',
        collections: ['app.bsky.feed.post', 'blue.rito.feed.bookmark'],
      },
    });
    mocks.aggregateNsids.mockReturnValue(['app.bsky', 'blue.rito']);

    const res = await GET(makeRequest('signed-did'));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(mocks.aggregateNsids).toHaveBeenCalledWith([
      'app.bsky.feed.post',
      'blue.rito.feed.bookmark',
    ]);
    expect(body.collections).toEqual(['app.bsky', 'blue.rito']);
  });

  it('returns 401 when session was deleted by another process', async () => {
    mocks.verifySignedDid.mockReturnValue('did:plc:alice');
    mocks.restore.mockRejectedValue(new Error('The session was deleted by another process'));

    const res = await GET(makeRequest('signed-did'));
    expect(res.status).toBe(401);
  });

  it('returns 500 on unexpected errors', async () => {
    mocks.verifySignedDid.mockReturnValue('did:plc:alice');
    mocks.restore.mockRejectedValue(new Error('network failure'));

    const res = await GET(makeRequest('signed-did'));
    expect(res.status).toBe(500);
  });
});
