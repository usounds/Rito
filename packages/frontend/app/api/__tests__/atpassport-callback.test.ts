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

function requestWithSearch(params: Record<string, string>, headers: Record<string, string> = {}) {
  const url = new URL('https://0.0.0.0:3000/api/atpassport/callback');
  url.search = new URLSearchParams(params).toString();
  return GET(new NextRequest(url, { headers }));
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
    expect(response.headers.get('content-security-policy')).toBe("frame-ancestors 'none'");
    expect(response.headers.get('x-frame-options')).toBe('DENY');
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
    expect(response.headers.get('content-security-policy')).toBe("frame-ancestors 'none'");
    expect(response.headers.get('x-frame-options')).toBe('DENY');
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

  it('直接ログイン開始(iss/login_hint)で302リダイレクトしatpstate Cookieを設定する', async () => {
    const response = await requestWithSearch({
      iss: 'https://atpassport.net',
      login_hint: 'alice.bsky.social',
    });

    expect(authorize).not.toHaveBeenCalled();
    expect(response.status).toBe(302);
    const location = new URL(response.headers.get('location')!);
    expect(location.origin).toBe('https://atpassport.net');
    expect(location.pathname).toBe('/ja/authentication');
    expect(location.searchParams.get('login_hint')).toBe('alice.bsky.social');
    expect(location.searchParams.get('return_errors')).toBe('1');
    expect(location.searchParams.get('atpstate')).toMatch(/^atpstate-/);
    expect(location.searchParams.get('callback')).toBe('https://rito.blue/api/atpassport/callback?returnTo=%2F');
    const setCookie = response.headers.get('set-cookie')!;
    expect(setCookie).toContain('__Host-atpstate=');
    expect(setCookie).toContain('Path=/');
    expect(setCookie).toContain('Max-Age=600');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Secure');
    expect(setCookie).toContain('SameSite=Lax');
    expect(response.headers.get('content-security-policy')).toBe("frame-ancestors 'none'");
    expect(response.headers.get('x-frame-options')).toBe('DENY');
  });

  it('直接ログイン開始時はAccept-Languageの言語を反映する', async () => {
    const response = await requestWithSearch(
      { iss: 'https://atpassport.net', login_hint: 'alice.bsky.social' },
      { 'accept-language': 'en-US,en;q=0.9' },
    );
    const location = new URL(response.headers.get('location')!);
    expect(location.pathname).toBe('/en/authentication');
  });

  it('直接ログイン開始時のreturnToは安全な同一オリジンパスのみ維持する', async () => {
    const valid = await requestWithSearch({
      iss: 'https://atpassport.net',
      login_hint: 'alice.bsky.social',
      returnTo: '/ja/about',
    });
    const validCallback = new URL(new URL(valid.headers.get('location')!).searchParams.get('callback')!);
    expect(validCallback.searchParams.get('returnTo')).toBe('/ja/about');

    const unsafe = await requestWithSearch({
      iss: 'https://atpassport.net',
      login_hint: 'alice.bsky.social',
      returnTo: 'https://evil.test',
    });
    const unsafeCallback = new URL(new URL(unsafe.headers.get('location')!).searchParams.get('callback')!);
    expect(unsafeCallback.searchParams.get('returnTo')).toBe('/');
  });

  it.each<Record<string, string>>([
    { iss: 'https://evil.example', login_hint: 'alice.bsky.social' },
    { login_hint: 'alice.bsky.social' },
    {
      iss: 'https://atpassport.net',
      username: 'alice.bsky.social',
      did: 'did:plc:abcdefghijklmnopqrstuvwx',
      pdsurl: 'https://bsky.social',
      atpstate: 'expected',
    },
  ])('不正なissや混在パラメータは拒否しログインに戻す %j', async (params) => {
    const response = await requestWithSearch(params, { cookie: '__Host-atpstate=expected' });
    expect(authorize).not.toHaveBeenCalled();
    expect(response.headers.get('location')).toBe('https://rito.blue/?login=atpassport');
    expect(response.headers.get('set-cookie')).toMatch(/__Host-atpstate=;.*Max-Age=0/i);
  });

  it('iframeからのリクエストを403で拒否する', async () => {
    const response = await requestWithSearch(
      { iss: 'https://atpassport.net', login_hint: 'alice.bsky.social' },
      { 'sec-fetch-dest': 'iframe' },
    );
    expect(authorize).not.toHaveBeenCalled();
    expect(response.status).toBe(403);
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(response.headers.get('content-security-policy')).toBe("frame-ancestors 'none'");
    expect(response.headers.get('x-frame-options')).toBe('DENY');
  });

  it('HTTP localhostでの直接ログイン開始ではdev.atpassport.netとnon-secure cookieを使用する', async () => {
    vi.stubEnv('NEXT_PUBLIC_URL', 'http://localhost:4600');
    const response = await requestWithSearch({
      iss: 'https://dev.atpassport.net',
      login_hint: 'alice.bsky.social',
    });

    expect(response.status).toBe(302);
    const location = new URL(response.headers.get('location')!);
    expect(location.origin).toBe('https://dev.atpassport.net');
    expect(location.pathname).toBe('/ja/authentication');
    expect(location.searchParams.get('login_hint')).toBe('alice.bsky.social');
    const setCookie = response.headers.get('set-cookie')!;
    expect(setCookie).toContain('atpstate=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).not.toMatch(/Secure|__Host-/i);
  });
});
