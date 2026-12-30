import { AtPassport } from "@atpassport/client";

/**
 * AtPassport のインスタンスを取得するヘルパー関数
 * 環境変数 NEXT_PUBLIC_URL を使用して origin を自動決定
 */
export function getAtPassport(options?: {
  lang?: 'ja' | 'en';
}) {
  const { lang = 'ja' } = options || {};
  // NEXT_PUBLIC_URL があればそれを使用、なければブラウザ環境からの取得を試みる
  const origin = process.env.NEXT_PUBLIC_URL || (typeof window !== 'undefined' ? window.location.origin : '');

  const originUrl = new URL(origin);
  const isLoopback =
    originUrl.hostname === 'localhost' ||
    originUrl.hostname === '127.0.0.1' ||
    originUrl.hostname === '[::1]' ||
    originUrl.hostname.endsWith('.localhost');

  const isDev =
    process.env.NODE_ENV === 'development' ||
    originUrl.hostname === 'dev.rito.blue' ||
    isLoopback;

  const baseUrl = isDev
    ? 'https://dev.atpassport.net'
    : 'https://atpassport.net';

  const cookie =
    originUrl.protocol === 'http:' && isLoopback
      ? { name: 'atpstate', secure: false }
      : undefined;

  return new AtPassport({
    baseUrl,
    callbackUrl: `${originUrl.origin}/api/atpassport/callback`,
    lang,
    fedcm: true,
    requiredParams: ['returnTo'],
    cookie,
  });
}
