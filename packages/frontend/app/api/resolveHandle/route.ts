import { NextResponse } from 'next/server';
import { fetchSafeRemoteBytes, SafeRemoteHtmlError } from '@/logic/safeRemoteHtml';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const handle = new URL(req.url).searchParams.get('handle');
  // AT Protocol handles are DNS names, never URL authorities, IPs or paths.
  if (!handle || handle.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(handle)) {
    return NextResponse.json({ error: 'Invalid handle' }, { status: 400 });
  }
  try {
    const { body } = await fetchSafeRemoteBytes(`https://${handle}/.well-known/atproto-did`, {
      maxBytes: 2048, maxRedirects: 0,
    });
    const did = body.toString('utf8').split('\n')[0].trim();
    if (!/^did:[a-z0-9]+:[A-Za-z0-9._:%-]+$/.test(did)) {
      return NextResponse.json({ error: 'Invalid DID response' }, { status: 502 });
    }
    return NextResponse.json({ did });
  } catch (error) {
    return NextResponse.json({ error: 'Domain is unreachable' }, {
      status: error instanceof SafeRemoteHtmlError ? error.status : 502,
    });
  }
}
