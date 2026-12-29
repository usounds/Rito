import crypto from 'node:crypto';

function cookieSecret(): string {
  const secret = process.env.COOKIE_SECRET;
  if (!secret || secret.trim() === '' || secret === 'secret') {
    throw new Error('A private COOKIE_SECRET is required');
  }
  return secret;
}

export function signDid(did: string): string {
  return `${did}.${crypto.createHmac('sha256', cookieSecret()).update(did).digest('hex')}`;
}

export function verifySignedDid(signedDid: string): string | null {
  const secret = cookieSecret();
  const index = signedDid.lastIndexOf('.');
  if (index <= 0) return null;
  const did = signedDid.slice(0, index);
  const signature = signedDid.slice(index + 1);
  if (!/^[a-f0-9]{64}$/.test(signature)) return null;
  const expected = crypto.createHmac('sha256', secret).update(did).digest();
  return crypto.timingSafeEqual(expected, Buffer.from(signature, 'hex')) ? did : null;
}
