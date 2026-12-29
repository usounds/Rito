import { NextResponse } from 'next/server';
import sharp from 'sharp';
import { fetchSafeRemoteBytes, SafeRemoteHtmlError } from '@/logic/safeRemoteHtml';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const url = new URL(request.url).searchParams.get('url');
  if (!url) return NextResponse.json({ error: 'url parameter is required' }, { status: 400 });

  try {
    const { body, headers } = await fetchSafeRemoteBytes(url, { maxBytes: 8 * 1024 * 1024 });
    const type = String(headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (!['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif'].includes(type)) {
      throw new SafeRemoteHtmlError('Unsupported image type', 415);
    }
    // Decode and re-encode: never serve upstream markup, metadata or polyglot bytes.
    let image: Buffer;
    try {
      const decoder = sharp(body, { limitInputPixels: 16_000_000, animated: false });
      const metadata = await decoder.metadata();
      if (!metadata.format || !['jpeg', 'png', 'gif', 'webp', 'avif', 'heif'].includes(metadata.format)) {
        throw new Error('Unsupported image encoding');
      }
      image = await decoder
        .resize({ width: 4096, height: 4096, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 85 }).timeout({ seconds: 5 }).toBuffer();
    } catch {
      throw new SafeRemoteHtmlError('Invalid or oversized image', 415);
    }
    return new NextResponse(new Uint8Array(image), {
      headers: {
        'Content-Type': 'image/webp',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Cache-Control': 'public, max-age=86400',
      },
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof SafeRemoteHtmlError ? error.message : 'Image fetch failed' },
      { status: error instanceof SafeRemoteHtmlError ? error.status : 502 });
  }
}
