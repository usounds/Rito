import { describe, expect, it, vi, afterEach } from 'vitest';
import crypto from 'node:crypto';
import { signDid, verifySignedDid } from '../signedDid';
afterEach(() => vi.unstubAllEnvs());
describe('signed DID', () => {
  it.each([undefined, '', 'secret'])('fails closed for insecure secret %s', secret => {
    vi.stubEnv('COOKIE_SECRET', secret);
    const forged = 'did:plc:victim.' + crypto.createHmac('sha256', secret || 'secret').update('did:plc:victim').digest('hex');
    expect(() => verifySignedDid(forged)).toThrow('COOKIE_SECRET');
    expect(() => signDid('did:plc:victim')).toThrow('COOKIE_SECRET');
  });
  it('preserves existing valid cookies and rejects changed signatures/DIDs', () => {
    vi.stubEnv('COOKIE_SECRET', 'existing-private-deployment-key');
    const did = 'did:plc:user';
    const legacy = `${did}.${crypto.createHmac('sha256', process.env.COOKIE_SECRET!).update(did).digest('hex')}`;
    expect(signDid(did)).toBe(legacy);
    expect(verifySignedDid(legacy)).toBe(did);
    expect(verifySignedDid(legacy.replace('user', 'victim'))).toBeNull();
    expect(verifySignedDid(did + '.abcd')).toBeNull();
  });
});
