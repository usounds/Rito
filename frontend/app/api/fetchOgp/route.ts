// frontend/app/api/fetchOgp/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { extractOgp } from '@/logic/extractOgp';
import { fetchSafeRemoteHtml, SafeRemoteHtmlError } from '@/logic/safeRemoteHtml';
import { verifySignedDid } from '@/logic/HandleOauthClientNode';

export async function GET(request: NextRequest) {
  const signedDid = request.cookies.get('USER_DID')?.value;
  if (!signedDid || !verifySignedDid(signedDid)) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 401, headers: { 'Cache-Control': 'private, no-store' } },
    );
  }

  const { searchParams } = new URL(request.url);
  const url = searchParams.get('url');

  if (!url) {
    return NextResponse.json({ error: 'url parameter is required' }, { status: 400 });
  }

  try {
    const { html, finalUrl } = await fetchSafeRemoteHtml(url);
    const result = await extractOgp(html, finalUrl);

    return NextResponse.json(
      { result },
      { status: 200, headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (err) {
    const status = err instanceof SafeRemoteHtmlError ? err.status : 500;
    return NextResponse.json(
      { error: 'OGP fetch failed' },
      { status, headers: { 'Cache-Control': 'private, no-store' } },
    );
  }
}
