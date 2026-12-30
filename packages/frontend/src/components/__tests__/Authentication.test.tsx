import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { render } from '@/test-utils';
import { notifications } from '@mantine/notifications';
import { AtPassportUI } from '@atpassport/client';
import { Authentication } from '../Authentication';
import { getAtPassport } from '@/logic/HandleAtPassport';
import { resolveHandleViaHttp, resolveHandleViaDoH } from '@/logic/HandleDidredolver';

const mockSetHandle = vi.fn();
const mockSetIsLoginProcess = vi.fn();
const mockGet = vi.fn().mockResolvedValue({ ok: true, data: { actors: [] } });
const mockLoaderStart = vi.fn();
const mockLoaderDone = vi.fn();

vi.mock('@/state/XrpcAgent', () => ({
  useXrpcAgentStore: vi.fn((selector) => {
    const state = {
      handle: '',
      setHandle: mockSetHandle,
      setIsLoginProcess: mockSetIsLoginProcess,
      publicAgent: { get: mockGet },
    };
    return selector(state);
  }),
}));

vi.mock('@/logic/HandleDidredolver', () => ({
  resolveHandleViaHttp: vi.fn().mockResolvedValue('did:plc:testuser'),
  resolveHandleViaDoH: vi.fn().mockResolvedValue('did:plc:testuser'),
}));

vi.mock('nextjs-toploader', () => ({
  useTopLoader: () => ({
    start: mockLoaderStart,
    done: mockLoaderDone,
  }),
}));

const mockGenerateAuthUrl = vi.fn(() => ({
  url: 'https://atpassport.net/ja/authentication?mock=1',
  atpstate: 'atpstate-mock-uuid',
}));
const mockRequestHandleAssist = vi.fn();

vi.mock('@/logic/HandleAtPassport', () => ({
  getAtPassport: vi.fn(() => ({
    generateAuthUrl: mockGenerateAuthUrl,
    requestHandleAssist: mockRequestHandleAssist,
  })),
}));

describe('Authentication with FedCM support', () => {
  const originalLocation = window.location;

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    document.cookie = 'atpstate=; Max-Age=0; path=/';
    document.cookie = '__Host-atpstate=; Max-Age=0; path=/';

    delete (window as any).location;
    window.location = {
      ...originalLocation,
      href: 'https://rito.blue/ja',
      origin: 'https://rito.blue',
      protocol: 'https:',
      hostname: 'rito.blue',
      assign: vi.fn((next: string) => {
        window.location.href = next;
      }),
    } as any;

    vi.stubGlobal('location', window.location);
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/csrf') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ csrfToken: 'csrf-123' }),
        } as Response);
      }
      if (url === '/api/oauth/login') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ url: 'https://bsky.social/oauth/authorize?req=1' }),
        } as Response);
      }
      return Promise.reject(new Error('Unknown url: ' + url));
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    (window as any).location = originalLocation;
  });

  it('FedCMが成功した場合、取得したハンドルで即座にログイン処理を実行する', async () => {
    const user = userEvent.setup();

    mockRequestHandleAssist.mockResolvedValueOnce({
      username: 'alice.bsky.social',
      did: 'did:plc:alice123',
      token: 'mock-token',
    });

    render(<Authentication lang="ja" />);

    // 利用規約に同意
    const checkbox = screen.getByRole('checkbox');
    await user.click(checkbox);

    // @passportでログイン ボタンをクリック
    const passportButton = screen.getByRole('button', { name: AtPassportUI.ja.title });
    await user.click(passportButton);

    await waitFor(() => {
      expect(mockRequestHandleAssist).toHaveBeenCalledTimes(1);
    });

    await waitFor(() => {
      expect(mockSetHandle).toHaveBeenCalledWith('alice.bsky.social');
      expect(resolveHandleViaHttp).toHaveBeenCalledWith('alice.bsky.social');
      expect(global.fetch).toHaveBeenCalledWith('/api/oauth/login', expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"handle":"alice.bsky.social"'),
      }));
      expect(window.location.href).toBe('https://bsky.social/oauth/authorize?req=1');
    });
  });

  it('FedCMダイアログがユーザーによってキャンセルされた場合（null返却）、フォールバックや遷移を行わない', async () => {
    const user = userEvent.setup();

    mockRequestHandleAssist.mockResolvedValueOnce(null);

    render(<Authentication lang="ja" />);

    const checkbox = screen.getByRole('checkbox');
    await user.click(checkbox);

    const passportButton = screen.getByRole('button', { name: AtPassportUI.ja.title });
    await user.click(passportButton);

    await waitFor(() => {
      expect(mockRequestHandleAssist).toHaveBeenCalledTimes(1);
    });

    expect(mockGenerateAuthUrl).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalledWith('/api/oauth/login', expect.anything());
    expect(window.location.href).toBe('https://rito.blue/ja');
  });

  it('FedCM非対応やエラー時にfallbackが実行され、@passportのWeb認証へリダイレクトする', async () => {
    const user = userEvent.setup();

    mockRequestHandleAssist.mockImplementationOnce(async (options: any) => {
      if (options?.fallback) {
        return await options.fallback();
      }
      return null;
    });

    render(<Authentication lang="ja" />);

    const checkbox = screen.getByRole('checkbox');
    await user.click(checkbox);

    const passportButton = screen.getByRole('button', { name: AtPassportUI.ja.title });
    await user.click(passportButton);

    await waitFor(() => {
      expect(mockRequestHandleAssist).toHaveBeenCalledTimes(1);
      expect(mockGenerateAuthUrl).toHaveBeenCalledWith({
        returnTo: 'https://rito.blue/ja',
      });
      expect(document.cookie).toContain('__Host-atpstate=atpstate-mock-uuid');
      expect(window.location.href).toBe('https://atpassport.net/ja/authentication?mock=1');
    });
  });

  it('安全でないスキームのリダイレクトURLは遷移せず拒否する', async () => {
    const user = userEvent.setup();

    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/csrf') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ csrfToken: 'csrf-123' }),
        } as Response);
      }
      if (url === '/api/oauth/login') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ url: 'javascript:alert(1)' }),
        } as Response);
      }
      return Promise.reject(new Error('Unknown url: ' + url));
    });

    mockRequestHandleAssist.mockResolvedValueOnce({
      username: 'alice.bsky.social',
      did: 'did:plc:alice123',
      token: 'mock-token',
    });

    render(<Authentication lang="ja" />);

    const checkbox = screen.getByRole('checkbox');
    await user.click(checkbox);

    const passportButton = screen.getByRole('button', { name: AtPassportUI.ja.title });
    await user.click(passportButton);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith('/api/oauth/login', expect.anything());
    });

    expect(window.location.assign).not.toHaveBeenCalled();
    expect(window.location.href).toBe('https://rito.blue/ja');
  });

  it('ハンドル入力のバリデーションエラーを表示する（空白・ドメイン形式・非ASCII）', async () => {
    const user = userEvent.setup();
    render(<Authentication lang="ja" />);

    await user.click(screen.getByRole('checkbox'));
    const input = screen.getByPlaceholderText('example.bsky.social');
    const loginButton = screen.getByRole('button', { name: /^ログイン$/ });

    await user.type(input, 'alice bsky.social');
    await user.click(loginButton);
    expect(await screen.findByText('空白不可')).toBeInTheDocument();
    expect(resolveHandleViaHttp).not.toHaveBeenCalled();

    await user.clear(input);
    await user.type(input, 'alice');
    await user.click(loginButton);
    expect(await screen.findByText('ドメイン形式')).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, 'テスト.bsky.social');
    await user.click(loginButton);
    expect(await screen.findByText('ASCII文字のみ')).toBeInTheDocument();
  });

  it('先頭@付きのBlueskyハンドルでログインでき、正規化ハンドルを送信する', async () => {
    const user = userEvent.setup();
    render(<Authentication lang="ja" />);

    await user.click(screen.getByRole('checkbox'));
    const input = screen.getByPlaceholderText('example.bsky.social');
    await user.type(input, '@alice.bsky.social');
    await user.click(screen.getByRole('button', { name: /^ログイン$/ }));

    await waitFor(() => {
      expect(resolveHandleViaHttp).toHaveBeenCalledWith('@alice.bsky.social');
      expect(mockSetHandle).toHaveBeenCalledWith('alice.bsky.social');
      expect(global.fetch).toHaveBeenCalledWith('/api/oauth/login', expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"handle":"alice.bsky.social"'),
      }));
      expect(window.location.assign).toHaveBeenCalledWith('https://bsky.social/oauth/authorize?req=1');
    });
  });

  it('HTTP解決失敗時にDoH解決へフォールバックしてログインを継続する', async () => {
    const user = userEvent.setup();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.mocked(resolveHandleViaHttp).mockRejectedValueOnce(new Error('http failed'));
    vi.mocked(resolveHandleViaDoH).mockResolvedValueOnce('did:plc:dohuser');

    render(<Authentication lang="ja" />);

    await user.click(screen.getByRole('checkbox'));
    await user.type(screen.getByPlaceholderText('example.bsky.social'), 'bob.bsky.social');
    await user.click(screen.getByRole('button', { name: /^ログイン$/ }));

    await waitFor(() => {
      expect(resolveHandleViaDoH).toHaveBeenCalledWith('bob.bsky.social');
      expect(global.fetch).toHaveBeenCalledWith('/api/oauth/login', expect.anything());
      expect(window.location.assign).toHaveBeenCalledWith('https://bsky.social/oauth/authorize?req=1');
    });
  });

  it('HTTPとDoHの両解決が失敗した場合にエラー通知を表示してログインを中断する', async () => {
    const user = userEvent.setup();
    const updateSpy = vi.spyOn(notifications, 'update');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(resolveHandleViaHttp).mockRejectedValueOnce(new Error('http failed'));
    vi.mocked(resolveHandleViaDoH).mockRejectedValueOnce(new Error('doh failed'));

    render(<Authentication lang="ja" />);

    await user.click(screen.getByRole('checkbox'));
    await user.type(screen.getByPlaceholderText('example.bsky.social'), 'invalid.bsky.social');
    await user.click(screen.getByRole('button', { name: /^ログイン$/ }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(expect.objectContaining({
        id: 'login-process',
        message: '無効なハンドル',
        color: 'red',
      }));
    });
    expect(global.fetch).not.toHaveBeenCalledWith('/api/oauth/login', expect.anything());
  });

  it('/api/oauth/loginがエラーレスポンスを返した場合にエラー通知を表示しローダーを終了する', async () => {
    const user = userEvent.setup();
    const updateSpy = vi.spyOn(notifications, 'update');
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/csrf') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ csrfToken: 'csrf-123' }),
        } as Response);
      }
      if (url === '/api/oauth/login') {
        return Promise.resolve({
          ok: false,
          status: 500,
        } as Response);
      }
      return Promise.reject(new Error('Unknown url: ' + url));
    });

    render(<Authentication lang="ja" />);

    await user.click(screen.getByRole('checkbox'));
    await user.type(screen.getByPlaceholderText('example.bsky.social'), 'alice.bsky.social');
    await user.click(screen.getByRole('button', { name: /^ログイン$/ }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(expect.objectContaining({
        id: 'login-process',
        color: 'red',
        message: expect.stringContaining('Unexpected Error:'),
      }));
      expect(mockLoaderDone).toHaveBeenCalled();
    });
    expect(window.location.assign).not.toHaveBeenCalled();
  });

  it('アカウント作成ボタンではハンドル解決をスキップしprompt createでOAuth開始する', async () => {
    const user = userEvent.setup();
    render(<Authentication lang="ja" />);

    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'アカウント作成' }));

    await waitFor(() => {
      expect(resolveHandleViaHttp).not.toHaveBeenCalled();
      expect(resolveHandleViaDoH).not.toHaveBeenCalled();
      expect(global.fetch).toHaveBeenCalledWith('/api/oauth/login', expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"handle":"https://bsky.social"'),
      }));
      expect(global.fetch).toHaveBeenCalledWith('/api/oauth/login', expect.objectContaining({
        body: expect.stringContaining('"prompt":"create"'),
      }));
    });
  });

  it('入力時のtypeahead検索で成功・ok:false・例外・空文字クリアを適切に処理する', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<Authentication lang="ja" />);
    const input = screen.getByPlaceholderText('example.bsky.social');

    mockGet.mockResolvedValueOnce({
      ok: true,
      data: { actors: [{ handle: 'alice.bsky.social' }, { handle: 'alex.bsky.social' }] },
    });
    fireEvent.input(input, { target: { value: 'al' } });
    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith('app.bsky.actor.searchActorsTypeahead', {
        params: { q: 'al', limit: 5 },
      });
    });

    mockGet.mockResolvedValueOnce({ ok: false, data: { actors: [] } });
    fireEvent.input(input, { target: { value: 'bo' } });
    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith('app.bsky.actor.searchActorsTypeahead', {
        params: { q: 'bo', limit: 5 },
      });
    });

    mockGet.mockRejectedValueOnce(new Error('network error'));
    fireEvent.input(input, { target: { value: 'ca' } });
    await waitFor(() => {
      expect(errorSpy).toHaveBeenCalledWith('searchActorsTypeahead error', expect.any(Error));
    });

    mockGet.mockClear();
    fireEvent.input(input, { target: { value: '' } });
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('英語ロケールではOR区切りと英語の@passport文言を表示する', () => {
    render(<Authentication lang="en" />);

    expect(screen.getByText('OR')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: AtPassportUI.en.title })).toBeInTheDocument();
    expect(screen.getByText(AtPassportUI.en.description)).toBeInTheDocument();
  });

  it('localhostでの@passportフォールバックではnon-secureのatpstate Cookieを設定しリダイレクトする', async () => {
    const user = userEvent.setup();
    (window as any).location = {
      ...originalLocation,
      href: 'http://localhost:4600/ja',
      origin: 'http://localhost:4600',
      protocol: 'http:',
      hostname: 'localhost',
      assign: vi.fn((next: string) => {
        window.location.href = next;
      }),
    } as unknown as Location;
    vi.stubGlobal('location', window.location);

    mockGenerateAuthUrl.mockReturnValueOnce({
      url: 'http://localhost:4600/passport?mock=1',
      atpstate: 'atpstate-mock-uuid',
    });
    mockRequestHandleAssist.mockImplementationOnce(async (options: { fallback?: () => Promise<unknown> }) => {
      if (options?.fallback) {
        return await options.fallback();
      }
      return null;
    });

    render(<Authentication lang="ja" />);

    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: AtPassportUI.ja.title }));

    await waitFor(() => {
      expect(mockGenerateAuthUrl).toHaveBeenCalledWith({
        returnTo: 'http://localhost:4600/ja',
      });
      expect(document.cookie).toContain('atpstate=atpstate-mock-uuid');
      expect(window.location.assign).toHaveBeenCalledWith('http://localhost:4600/passport?mock=1');
    });
  });

  it('iframe内では@passportログインを開始しない', async () => {
    const user = userEvent.setup();
    const originalTop = Object.getOwnPropertyDescriptor(window, 'top');
    Object.defineProperty(window, 'top', {
      configurable: true,
      value: {},
    });

    try {
      render(<Authentication lang="ja" />);

      await user.click(screen.getByRole('checkbox'));
      await user.click(screen.getByRole('button', { name: AtPassportUI.ja.title }));

      expect(mockRequestHandleAssist).not.toHaveBeenCalled();
      expect(mockGenerateAuthUrl).not.toHaveBeenCalled();
      expect(window.location.assign).not.toHaveBeenCalled();
    } finally {
      if (originalTop) {
        Object.defineProperty(window, 'top', originalTop);
      }
    }
  });

  it('@passportのrequestHandleAssistが例外を投げた場合はエラー通知を表示してボタンを有効化する', async () => {
    const user = userEvent.setup();
    const updateSpy = vi.spyOn(notifications, 'update');
    mockRequestHandleAssist.mockRejectedValueOnce(new Error('assist failed'));

    render(<Authentication lang="ja" />);

    await user.click(screen.getByRole('checkbox'));
    const passportButton = screen.getByRole('button', { name: AtPassportUI.ja.title });
    await user.click(passportButton);

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(expect.objectContaining({
        id: 'atpassport-login-process',
        title: 'Error',
        color: 'red',
        message: expect.stringContaining('Unexpected Error:'),
      }));
      expect(mockLoaderDone).toHaveBeenCalled();
      expect(passportButton).not.toBeDisabled();
    });
  });
});
