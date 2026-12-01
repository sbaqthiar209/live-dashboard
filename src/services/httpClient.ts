import type { ApiResult } from '../types/api.ts';

export interface GetOptions {
  /** Read per request and held in memory only. Sent as a header, never in the address. */
  getToken?: () => string | undefined;
  signal?: AbortSignal;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * GET a JSON resource. The caller supplies the parser, so no unchecked data gets through.
 * Never throws and never exposes server error text.
 */
export async function getJson<T>(
  url: string,
  parse: (body: unknown) => T | null,
  { getToken, signal, timeoutMs = 8_000, fetchImpl = fetch }: GetOptions = {},
): Promise<ApiResult<T>> {
  const target = new URL(url, window.location.origin);
  const token = getToken?.();
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) {
    const trusted = target.protocol === 'https:' || target.origin === window.location.origin;
    if (!trusted) return { ok: false, error: 'unauthorised' };
    headers.Authorization = `Bearer ${token}`;
  }

  const timeout = AbortSignal.timeout(timeoutMs);
  try {
    const response = await fetchImpl(target, {
      headers,
      credentials: 'same-origin',
      redirect: 'error',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (response.status === 401 || response.status === 403) {
      return { ok: false, error: 'unauthorised' };
    }
    if (!response.ok) return { ok: false, error: 'server' };

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      return { ok: false, error: timeout.aborted ? 'timeout' : 'invalid' };
    }
    const data = parse(body);
    return data === null ? { ok: false, error: 'invalid' } : { ok: true, data };
  } catch {
    return { ok: false, error: timeout.aborted ? 'timeout' : 'network' };
  }
}
