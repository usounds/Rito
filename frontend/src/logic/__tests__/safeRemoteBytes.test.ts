import { describe, expect, it, vi, afterEach } from 'vitest';
import dns from 'node:dns/promises';
import https from 'node:https';
import { PassThrough } from 'node:stream';
import { EventEmitter } from 'node:events';
import { fetchSafeRemoteBytes } from '../safeRemoteHtml';
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });
function transport(responses: Array<{status?: number; headers?: Record<string,string>; chunks?: Buffer[]; hang?: boolean}>) {
  vi.spyOn(dns, 'lookup').mockImplementation((async () => [{address: '1.1.1.1', family: 4}]) as unknown as typeof dns.lookup);
  return vi.spyOn(https, 'request').mockImplementation(((options: unknown, cb: (res: PassThrough) => void) => {
    const response = responses.shift()!;
    const req = new EventEmitter() as EventEmitter & {end: () => void; destroy: (e: Error) => void};
    const res = new PassThrough();
    Object.assign(res, {statusCode: response.status || 200, headers: response.headers || {}});
    req.destroy = e => { res.destroy(); req.emit('error', e); req.emit('close'); };
    req.end = () => queueMicrotask(() => {
      cb(res);
      res.on('close', () => req.emit('close'));
      if (!response.hang) {
        for (const chunk of response.chunks || []) res.write(chunk);
        res.end();
      }
    });
    return req;
  }) as typeof https.request);
}
describe('bounded pinned remote transport', () => {
  it('pins the validated address instead of resolving again at connect', async () => {
    const request = transport([{chunks: [Buffer.from('ok')]}]);
    expect((await fetchSafeRemoteBytes('https://public.test/')).body.toString()).toBe('ok');
    expect(dns.lookup).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(expect.objectContaining({hostname:'1.1.1.1', servername:'public.test'}), expect.any(Function));
  });
  it('blocks a redirect to a metadata address before the second connection', async () => {
    const request = transport([{status:302, headers:{location:'http://169.254.169.254/latest'}}]);
    await expect(fetchSafeRemoteBytes('https://public.test/')).rejects.toMatchObject({status:403});
    expect(request).toHaveBeenCalledTimes(1);
  });
  it('blocks a redirect whose DNS resolves privately', async () => {
    const request = transport([{status:302, headers:{location:'https://private.test/'}}]);
    vi.mocked(dns.lookup).mockImplementationOnce((async () => [{address:'1.1.1.1',family:4}]) as unknown as typeof dns.lookup).mockImplementationOnce((async () => [{address:'10.0.0.1',family:4}]) as unknown as typeof dns.lookup);
    await expect(fetchSafeRemoteBytes('https://public.test/')).rejects.toMatchObject({status:403});
    expect(request).toHaveBeenCalledTimes(1);
  });
  it.each([
    {headers:{'content-length':'20'}, chunks:[]},
    {chunks:[Buffer.alloc(6), Buffer.alloc(6)]},
  ])('limits declared and streamed body sizes', async response => {
    transport([response]);
    await expect(fetchSafeRemoteBytes('https://public.test/', {maxBytes:10})).rejects.toMatchObject({status:413});
  });
  it('terminates a stalled body on an absolute deadline', async () => {
    vi.useFakeTimers();
    transport([{hang:true}]);
    const result = expect(fetchSafeRemoteBytes('https://public.test/', {timeoutMs:100})).rejects.toMatchObject({status:504});
    await vi.advanceTimersByTimeAsync(101);
    await result;
  });
  it('bounds DNS resolution time', async () => {
    vi.useFakeTimers();
    vi.spyOn(dns,'lookup').mockImplementation(() => new Promise(() => {}));
    const result = expect(fetchSafeRemoteBytes('https://public.test/', {timeoutMs:100})).rejects.toMatchObject({status:504});
    await vi.advanceTimersByTimeAsync(101);
    await result;
  });
});
