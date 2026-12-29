import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '@app/api/atpassport/callback/route';

const authorize = vi.hoisted(() => vi.fn());
vi.mock('@/logic/HandleOauthClientNode', () => ({
  getOAuthClient: vi.fn().mockResolvedValue({ authorize }),
}));

function callback(params = {}, cookie = '__Host-atpstate=expected') {
  const url = new URL('https://0.0.0.0:3000/api/atpassport/callback');
  url.search = new URLSearchParams({
    username: 'USOUNDS.work',
    did: 'did:plc:abcdefghijklmnopqrstuvwx',
    pdsurl: 'https://bsky.social',
    returnTo: '/ja?tab=1',
    atpstate: 'expected',
    ...params,
  }).toString();
  return GET(new NextRequest(url, { headers: { cookie } }));
}

describe('API: /api/atpassport/callback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('NEXT_PUBLIC_URL', 'https://rito.blue');
    authorize.mockResolvedValue(new URL('https://bsky.social/oauth/authorize'));
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it('公開URLで検証し、小文字のハンドルだけをOAuthに渡す', async () => {
    const response = await callback();
    expect(authorize).toHaveBeenCalledWith('usounds.work');
    expect(response.headers.get('location')).toBe('https://bsky.social/oauth/authorize');
    expect(response.cookies.get('REDIRECT_TO')?.value).toBe('https://rito.blue/ja?tab=1');
    expect(response.headers.get('set-cookie')).toMatch(/__Host-atpstate=;.*Max-Age=0/i);
  });

  it.each([
    [{}, ''],
    [{}, 'atpstate=expected'],
    [{}, '__Host-atpstate=wrong'],
    [{ error: 'access_denied' }, '__Host-atpstate=expected'],
    [{ did: 'invalid' }, '__Host-atpstate=expected'],
  ] as const)('検証失敗やキャンセルではログインに戻す %j %s', async (params, cookie) => {
    const response = await callback(params, cookie);
    expect(authorize).not.toHaveBeenCalled();
    expect(response.headers.get('location')).toBe('https://rito.blue/?login=atpassport');
    expect(response.headers.get('set-cookie')).toMatch(/__Host-atpstate=;.*Max-Age=0/i);
  });

  it.each(['//evil.test', 'https://rito.blue.evil.test/', 'https://evil.test/', 'https://['])(
    '外部・不正な戻り先を保存しない %s', async (returnTo) => {
      const response = await callback({ returnTo });
      expect(response.cookies.get('REDIRECT_TO')?.value).toBe('https://rito.blue/');
    },
  );

  it('HTTP localhostでは通常のcookieを読み取り削除する', async () => {
    vi.stubEnv('NEXT_PUBLIC_URL', 'http://localhost:4600');
    const response = await callback({}, 'atpstate=expected');
    expect(authorize).toHaveBeenCalledWith('usounds.work');
    expect(response.headers.get('set-cookie')).toMatch(/atpstate=;.*Max-Age=0/i);
    expect(response.headers.get('set-cookie')).not.toMatch(/Secure|__Host-/i);
  });
});
