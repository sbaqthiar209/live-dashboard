import { describe, expect, it, vi } from 'vitest';
import catalogFile from '../../public/api/sources.json';
import { getJson } from '../../src/services/httpClient.ts';
import { fetchSourceCatalog } from '../../src/services/sourceCatalogClient.ts';
import { parseSourceCatalog } from '../../src/utils/validate.ts';

const respond = (body: string, status = 200) =>
  vi.fn<typeof fetch>(() => Promise.resolve(new Response(body, { status })));
const accept = (body: unknown) => body;

describe('getJson', () => {
  it('returns parsed data', async () => {
    const result = await getJson('/x', accept, { fetchImpl: respond('{"a":1}') });
    expect(result).toEqual({ ok: true, data: { a: 1 } });
  });

  it.each([
    [401, 'unauthorised'],
    [403, 'unauthorised'],
    [500, 'server'],
  ])('maps status %i to %s', async (status, error) => {
    const result = await getJson('/x', accept, { fetchImpl: respond('secret detail', status) });
    expect(result).toEqual({ ok: false, error });
  });

  it('rejects bad JSON and a wrong shape', async () => {
    expect(await getJson('/x', accept, { fetchImpl: respond('<html>') })).toEqual({
      ok: false,
      error: 'invalid',
    });
    expect(await getJson('/x', () => null, { fetchImpl: respond('{}') })).toEqual({
      ok: false,
      error: 'invalid',
    });
  });

  it('reports network failure and timeout without throwing', async () => {
    const offline = vi.fn<typeof fetch>(() => Promise.reject(new TypeError('offline')));
    expect(await getJson('/x', accept, { fetchImpl: offline })).toEqual({
      ok: false,
      error: 'network',
    });
    const slow = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    expect(await getJson('/x', accept, { fetchImpl: slow, timeoutMs: 5 })).toEqual({
      ok: false,
      error: 'timeout',
    });
  });

  it('sends a token as a header, never in the address', async () => {
    const fetchImpl = respond('{}');
    await getJson('/x', accept, { fetchImpl, getToken: () => 'test-token' });
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect((url as URL).href).not.toContain('test-token');
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer test-token' });
  });

  it('refuses to send a token over an insecure connection to another host', async () => {
    const fetchImpl = respond('{}');
    const result = await getJson('http://other.example/x', accept, {
      fetchImpl,
      getToken: () => 'test-token',
    });
    expect(result).toEqual({ ok: false, error: 'unauthorised' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('source catalogue', () => {
  it('accepts the published file', async () => {
    const result = await fetchSourceCatalog({ fetchImpl: respond(JSON.stringify(catalogFile)) });
    expect(result.ok && result.data.size).toBe(10);
  });

  it('rejects an unexpected shape', () => {
    expect(parseSourceCatalog({ sources: [{ id: '<x>' }] })).toBeNull();
    expect(parseSourceCatalog(null)).toBeNull();
  });
});
