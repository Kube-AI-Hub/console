import { describe, expect, it, vi } from 'vitest';
import { createClient } from '../src/client';
import { ApiError } from '../src/errors';

/**
 * Client behaviour.
 *
 * The error contract is the part worth testing: every call site branches on
 * `retryable` / `isPermission`, so a misclassified error shows the wrong button.
 */

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

describe('createClient', () => {
  it('sends the bearer token and parses JSON', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ ok: true }));
    const client = createClient({ baseUrl: '/api', getToken: () => 'tok', fetchImpl });
    await expect(client.request('/thing')).resolves.toEqual({ ok: true });
    const init = (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  });

  it('drops undefined query parameters instead of sending "undefined"', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({}));
    const client = createClient({ baseUrl: '/api', fetchImpl });
    await client.request('/thing', { query: { a: 1, b: undefined } });
    const url = String((fetchImpl.mock.calls[0] as unknown as [string])[0]);
    expect(url).toContain('a=1');
    expect(url).not.toContain('b=');
  });

  it('returns undefined for 204 rather than throwing on empty body', async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 204 }));
    const client = createClient({ baseUrl: '/api', fetchImpl });
    await expect(client.request('/thing', { method: 'DELETE' })).resolves.toBeUndefined();
  });

  it('classifies a 403 as a permission error and not retryable', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ code: 'forbidden', message: 'nope' }, 403));
    const client = createClient({ baseUrl: '/api', fetchImpl });
    const error = await client.request('/thing').catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).isPermission).toBe(true);
    expect((error as ApiError).retryable).toBe(false);
  });

  it('classifies a 500 as retryable', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ code: 'upstream_error', message: 'boom' }, 500));
    const client = createClient({ baseUrl: '/api', fetchImpl });
    const error = (await client.request('/thing').catch((cause: unknown) => cause)) as ApiError;
    expect(error.retryable).toBe(true);
  });

  it('wraps a thrown fetch as a network error', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('failed to fetch');
    });
    const client = createClient({ baseUrl: '/api', fetchImpl });
    const error = (await client.request('/thing').catch((cause: unknown) => cause)) as ApiError;
    expect(error.code).toBe('network_error');
    expect(error.retryable).toBe(true);
  });

  it('keeps the status when upstream answers with HTML', async () => {
    const fetchImpl = vi.fn(async () => new Response('<html>', { status: 404, headers: { 'content-type': 'text/html' } }));
    const client = createClient({ baseUrl: '/api', fetchImpl });
    const error = (await client.request('/thing').catch((cause: unknown) => cause)) as ApiError;
    expect(error.isNotFound).toBe(true);
  });

  it('sends caller headers alongside the session, not instead of it', async () => {
    // `x-check-exist` is the reason this exists; it has to reach the server while the
    // Authorization header the client owns stays intact.
    const fetchImpl = vi.fn(async () => jsonResponse({ exist: true }));
    const client = createClient({ baseUrl: '/api', getToken: () => 'tok', fetchImpl });
    await client.request('/thing', { headers: { 'x-check-exist': 'true' } });
    const init = (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1];
    const headers = init.headers as Record<string, string>;
    expect(headers['x-check-exist']).toBe('true');
    expect(headers.Authorization).toBe('Bearer tok');
  });

  it('refuses to let a caller replace Authorization or Accept', async () => {
    // A page that could swap either one would be acting as another session, or reading
    // a body as the wrong type.
    const fetchImpl = vi.fn(async () => jsonResponse({}));
    const client = createClient({ baseUrl: '/api', getToken: () => 'tok', fetchImpl });
    await client.request('/thing', { headers: { Authorization: 'Bearer other', accept: 'text/html' } });
    const init = (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1];
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer tok');
    expect(headers.Accept).toBe('application/json');
  });
});

/**
 * The request ceiling.
 *
 * Without one, `fetch` inherits the browser's default (minutes), and a request to a
 * cluster that is down leaves the page spinning long enough that the reader reloads
 * instead of reading. The distinction that matters is *which* abort fired: a timeout
 * is retryable and says so, while the caller's own cancellation (an unmount) must
 * pass through untouched — reporting that as a timeout would blame the cluster for
 * the reader changing tabs.
 */
describe('createClient request timeout', () => {
  /**
   * A fetch that never settles until aborted.
   *
   * Typed against `typeof fetch` rather than `(_url: string, ...)`: the client calls it
   * with whatever the platform passes (a string, a `URL`, or a `Request`), and a
   * string-only signature is not assignable to the global one.
   */
  const hangingFetch = () => vi.fn(((input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
    void input;
    init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
  })) as typeof fetch);

  it('aborts after timeoutMs and reports a retryable timeout', async () => {
    const client = createClient({ baseUrl: '/api', fetchImpl: hangingFetch(), timeoutMs: 20 });
    const failure = await client.request('/slow').catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ApiError);
    expect((failure as ApiError).code).toBe('timeout');
    // Retry is the reader's next step, so the flag has to be set.
    expect((failure as ApiError).retryable).toBe(true);
  });

  it('passes the caller\'s own cancellation through unchanged', async () => {
    // A TanStack Query unmount aborts mid-flight; that is not the cluster's fault.
    const client = createClient({ baseUrl: '/api', fetchImpl: hangingFetch(), timeoutMs: 5_000 });
    const controller = new AbortController();
    const pending = client.request('/slow', { signal: controller.signal }).catch((error: unknown) => error);
    controller.abort();
    const failure = await pending;
    expect((failure as ApiError).code).not.toBe('timeout');
  });

  it('sends no abort signal when the ceiling is disabled', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ ok: true }));
    const client = createClient({ baseUrl: '/api', fetchImpl, timeoutMs: 0 });
    await client.request('/thing');
    const init = (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.signal).toBeUndefined();
  });
});
