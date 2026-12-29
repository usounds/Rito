import dns from 'node:dns/promises';
import type { LookupAddress } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

const MAX_URL_LENGTH = 2048;
const MAX_REDIRECTS = 3;
const MAX_HTML_BYTES = 2 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 10_000;

export class SafeRemoteHtmlError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'SafeRemoteHtmlError';
  }
}

function isBlockedIpv4(address: string): boolean {
  const parts = address.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return true;
  }

  const [a, b] = parts;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

function isBlockedIpv6(address: string): boolean {
  const normalized = address.toLowerCase().split('%')[0];
  if (
    normalized === '::' ||
    normalized === '::1' ||
    normalized.startsWith('fc') ||
    normalized.startsWith('fd') ||
    normalized.startsWith('fe8') ||
    normalized.startsWith('fe9') ||
    normalized.startsWith('fea') ||
    normalized.startsWith('feb') ||
    normalized.startsWith('ff') ||
    normalized.startsWith('2001:db8:')
  ) {
    return true;
  }

  // Allow global unicast only; exclude IPv4 transition ranges as well.
  // This also rejects mapped IPv4 addresses, including hexadecimal forms.
  return !/^[23][0-9a-f]{3}:/.test(normalized) || normalized.startsWith('2002:') || normalized.startsWith('2001:0:');
}

export function isPublicIpAddress(address: string): boolean {
  const family = net.isIP(address);
  if (family === 4) return !isBlockedIpv4(address);
  if (family === 6) return !isBlockedIpv6(address);
  return false;
}

function parseRemoteUrl(rawUrl: string): URL {
  if (rawUrl.length > MAX_URL_LENGTH) {
    throw new SafeRemoteHtmlError('URL is too long', 400);
  }

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new SafeRemoteHtmlError('Invalid URL', 400);
  }

  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new SafeRemoteHtmlError('URL is not allowed', 400);
  }

  return url;
}

async function resolvePublicAddress(url: URL): Promise<{ address: string; family: 4 | 6 }> {
  const hostname = url.hostname.startsWith('[') && url.hostname.endsWith(']')
    ? url.hostname.slice(1, -1)
    : url.hostname;
  const literalFamily = net.isIP(hostname);
  if (literalFamily) {
    if (!isPublicIpAddress(hostname)) {
      throw new SafeRemoteHtmlError('Destination is not allowed', 403);
    }
    return { address: hostname, family: literalFamily as 4 | 6 };
  }

  let addresses: LookupAddress[];
  try {
    addresses = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new SafeRemoteHtmlError('Destination could not be resolved', 502);
  }

  if (addresses.length === 0 || addresses.some(({ address }) => !isPublicIpAddress(address))) {
    throw new SafeRemoteHtmlError('Destination is not allowed', 403);
  }

  const selected = addresses[0];
  return { address: selected.address, family: selected.family as 4 | 6 };
}

export function createPinnedRequestOptions(
  url: URL,
  pinned: { address: string; family: 4 | 6 },
): https.RequestOptions {
  const originalHostname = url.hostname.startsWith('[') && url.hostname.endsWith(']')
    ? url.hostname.slice(1, -1)
    : url.hostname;

  return {
    hostname: pinned.address,
    family: pinned.family,
    port: url.port || undefined,
    path: `${url.pathname}${url.search}`,
    method: 'GET',
    headers: {
      accept: '*/*',
      host: url.host,
      'user-agent': 'Rito OGP Fetcher/1.0',
    },
    ...(url.protocol === 'https:' && net.isIP(originalHostname) === 0
      ? { servername: originalHostname }
      : {}),
  };
}

function requestBytes(url: URL, pinned: { address: string; family: 4 | 6 }, maxBytes = MAX_HTML_BYTES, timeoutMs = REQUEST_TIMEOUT_MS): Promise<{
  statusCode: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}> {
  return new Promise((resolve, reject) => {
    const transport = url.protocol === 'https:' ? https : http;
    const req = transport.request(
      createPinnedRequestOptions(url, pinned),
      (res) => {
        const declaredLength = Number(res.headers['content-length'] || 0);
        if (declaredLength > maxBytes) {
          res.destroy();
          reject(new SafeRemoteHtmlError('Remote response is too large', 413));
          return;
        }

        const chunks: Buffer[] = [];
        let receivedBytes = 0;
        res.on('data', (chunk: Buffer) => {
          receivedBytes += chunk.length;
          if (receivedBytes > maxBytes) {
            res.destroy(new SafeRemoteHtmlError('Remote response is too large', 413));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode || 502,
            headers: res.headers,
            body: Buffer.concat(chunks),
          });
        });
        res.on('error', reject);
      },
    );

    const timer = setTimeout(() => {
      req.destroy(new SafeRemoteHtmlError('Remote request timed out', 504));
    }, timeoutMs);
    req.on('close', () => clearTimeout(timer));
    req.on('error', reject);
    req.end();
  });
}

// A single deadline covers DNS, redirects and the full response body.
export async function fetchSafeRemoteBytes(
  rawUrl: string,
  { maxBytes = MAX_HTML_BYTES, maxRedirects = MAX_REDIRECTS, timeoutMs = REQUEST_TIMEOUT_MS } = {},
): Promise<{ body: Buffer; headers: http.IncomingHttpHeaders; finalUrl: string }> {
  const deadline = Date.now() + timeoutMs;
  let currentUrl = rawUrl;
  for (let redirects = 0; ; redirects++) {
    const url = parseRemoteUrl(currentUrl);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const pinned = await Promise.race([
      resolvePublicAddress(url),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new SafeRemoteHtmlError('Remote request timed out', 504)), Math.max(1, deadline - Date.now()));
      }),
    ]).finally(() => clearTimeout(timer));
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new SafeRemoteHtmlError('Remote request timed out', 504);
    const response = await requestBytes(url, pinned, maxBytes, remaining);
    if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
      if (redirects >= maxRedirects || !response.headers.location) {
        throw new SafeRemoteHtmlError('Redirect is not allowed', 502);
      }
      currentUrl = new URL(response.headers.location, url).toString();
      continue;
    }
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw new SafeRemoteHtmlError('Remote server returned an error', 502);
    }
    return { body: response.body, headers: response.headers, finalUrl: url.toString() };
  }
}

export async function fetchSafeRemoteHtml(rawUrl: string): Promise<{ html: string; finalUrl: string }> {
  const response = await fetchSafeRemoteBytes(rawUrl);
  const contentType = String(response.headers['content-type'] || '').toLowerCase();
  if (!contentType.startsWith('text/html') && !contentType.startsWith('application/xhtml+xml')) {
    throw new SafeRemoteHtmlError('Remote response is not HTML', 415);
  }
  return { html: response.body.toString('utf8'), finalUrl: response.finalUrl };
}
