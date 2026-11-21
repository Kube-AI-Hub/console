import { ApiError, type ApiErrorBody } from './errors';

/** Where the BFF lives. Same origin in production; a dev proxy in development. */
export interface ClientOptions {
  baseUrl?: string;
  /** Supplies the bearer token; the BFF forwards it to ks-apiserver. */
  getToken?: () => string | null | undefined;
  fetchImpl?: typeof fetch;
  /**
   * Ceiling for a JSON request, in milliseconds. `0` disables it.
   *
   * Without one, `fetch` inherits the browser's default, which is measured in
   * minutes: a request against an unreachable cluster leaves the page spinning
   * long enough that the reader assumes it is broken and reloads. Sixty seconds is
   * above every slow-but-healthy call seen here (a cold node list on a member
   * cluster measured ~25s) and well below "the reader gave up".
   *
   * Not applied to `stream()`: a log follow or an exec channel holds its response
   * open by design, so a wall-clock limit there would kill working streams.
   */
  timeoutMs?: number;
}

/** Default request ceiling; see `ClientOptions.timeoutMs`. */
export const DEFAULT_TIMEOUT_MS = 60_000;

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Explicit opt-in for endpoints such as user kubeconfig that return plain text. */
  responseType?: 'json' | 'text';
  body?: unknown;
  signal?: AbortSignal;
  /** Query parameters; `undefined` values are dropped. */
  query?: Record<string, string | number | boolean | undefined>;
  /**
   * Override the request content type.
   *
   * `PATCH` is the reason this exists: kube-apiserver rejects a patch sent as
   * `application/json` with 415 and needs the patch strategy in the media type
   * (`application/merge-patch+json`, `application/strategic-merge-patch+json`).
   * Every other verb is fine with the default.
   */
  contentType?: string;
  /**
   * Send this request without the stored bearer token.
   *
   * `login` is the one caller that must set it. The client attaches the token to
   * every request, and ks-apiserver validates a presented token *before* it reads
   * the body — so a stale token from another cluster turned a sign-in attempt into
   * `401 Unauthorized: signature is invalid` and the password was never checked.
   * The reader saw a signature complaint on a form they had filled in correctly.
   */
  anonymous?: boolean;
  /**
   * Extra request headers, merged after the defaults.
   *
   * ks-apiserver's `x-check-exist` is the reason this exists: the console's own
   * server reads it to answer `{ exist }` instead of the object, and there is no
   * other way to ask "does this name exist" without downloading the object.
   * `Authorization` and `Accept` are set by the client and are not overridable
   * here — a caller must not be able to redirect the session.
   */
  headers?: Record<string, string>;
}

/**
 * Options for a streaming GET.
 *
 * A stream is a GET whose body is consumed as it arrives rather than parsed:
 * container-log `follow` holds the response open for as long as the reader
 * keeps it, so there is no whole body to parse.
 */
export interface StreamOptions {
  /** Query parameters; `undefined` values are dropped. */
  query?: Record<string, string | number | boolean | undefined>;
  signal?: AbortSignal;
}

/** The request surface every data-access module needs. */
export interface HttpApi {
  request<T>(path: string, init?: RequestOptions): Promise<T>;
}

/**
 * The streaming surface.
 *
 * Kept apart from `HttpApi` because test doubles for the JSON endpoints are
 * "an object with `request`" on purpose: adding a required `stream` to their
 * type would make every one of them construct a method no test exercises.
 * `openPodLogStream` asks for this shape, and the app's real client has both.
 */
export interface StreamApi {
  stream(path: string, init?: StreamOptions): Promise<Response>;
}

/** What `createClient` returns: JSON requests plus raw streams. */
export type ApiClient = HttpApi & StreamApi;

/**
 * The single HTTP entry point.
 *
 * Everything the app does over the network goes through here so that auth
 * headers, error normalisation and JSON parsing exist once. A page calling
 * `fetch` directly is what lets an error surface as `[object Object]`.
 */
export function createClient(options: ClientOptions = {}): ApiClient {
  const baseUrl = options.baseUrl ?? '';

  /** Resolve a request URL against the BFF. */
  function resolveUrl(
    path: string,
    query?: Record<string, string | number | boolean | undefined>,
  ): URL {
    const url = new URL(`${baseUrl}${path}`, globalThis.location?.origin ?? 'http://localhost');
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    return url;
  }

  /** The bearer header, resolved per call so a re-login takes effect immediately. */
  function authHeaders(): Record<string, string> {
    const token = options.getToken?.();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }

  async function request<T>(path: string, init: RequestOptions = {}): Promise<T> {
    // Resolved per call, not captured at construction: a stub installed after the
    // module loads (tests, or a polyfill in an older browser) must take effect,
    // and `globalThis.fetch` is the live reference anyway.
    const doFetch = options.fetchImpl ?? globalThis.fetch;

    const url = resolveUrl(path, init.query);

    /*
     * A wall-clock ceiling, merged with the caller's own cancellation.
     *
     * The merge is done by hand rather than with `AbortSignal.any`: that helper is
     * newer than the DOM typings this package compiles against, and hand-rolling it
     * is four lines. Whichever fires first wins, and the caller's signal keeps
     * working on its own (a TanStack Query unmount still aborts immediately).
     * `timedOut` records *which* one fired so the catch block can tell a timeout
     * from a cancellation instead of blaming the network for both.
     */
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let signal = init.signal;
    if (timeoutMs > 0) {
      const controller = new AbortController();
      timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
      const outer = init.signal;
      if (!outer) {
        signal = controller.signal;
      } else {
        if (outer.aborted) controller.abort();
        else outer.addEventListener('abort', () => controller.abort(), { once: true });
        signal = controller.signal;
      }
    }

    const headers: Record<string, string> = { Accept: init.responseType === 'text' ? '*/*' : 'application/json', ...(init.anonymous ? {} : authHeaders()) };
    if (init.body !== undefined) headers['Content-Type'] = init.contentType ?? 'application/json';
    /*
     * Caller headers come last, except the two the client owns.
     *
     * `x-check-exist` is the case this exists for. Letting a caller replace
     * `Authorization` or `Accept` would let a page act as a different session or
     * parse a body as the wrong type, so those two stay the client's.
     */
    for (const [name, value] of Object.entries(init.headers ?? {})) {
      const lower = name.toLowerCase();
      if (lower === 'authorization' || lower === 'accept') continue;
      headers[name] = value;
    }

    let response: Response;
    try {
      response = await doFetch(url.toString(), {
        method: init.method ?? 'GET',
        headers,
        ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
        ...(signal ? { signal } : {}),
      });
    } catch (cause) {
      /*
       * Distinguish "we gave up" from "the network refused".
       *
       * Both arrive as a thrown `AbortError`/`DOMException`, and reporting a timeout
       * as `network_error` sends the reader to check their connection when the real
       * answer is "this cluster did not answer in 60s" — a different next step
       * (retry, or check the cluster) and a different message.
       */
      if (timedOut) throw new ApiError({ code: 'timeout', message: `request timed out after ${timeoutMs}ms` }, 0);
      if (cause instanceof DOMException && cause.name === 'AbortError') throw cause;
      throw new ApiError({ code: 'network_error', message: 'network request failed' }, 0);
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      throw await toApiError(response);
    }

    // 204 and other empty successful responses must not hit `response.json()`.
    if (response.status === 204) return undefined as T;
    const text = await response.text();
    if (!text) return undefined as T;
    if (init.responseType === 'text') return text as T;
    return JSON.parse(text) as T;
  }

  /**
   * A GET whose body is handed back unparsed, for incremental consumption.
   *
   * Returned as the `Response` rather than an iterator so the caller decides
   * how to decode it — the container-log stream is line-delimited text, while a
   * future event stream would be SSE. Two rules are kept from `request`:
   * the bearer header comes from the same place, and a non-2xx answer is turned
   * into the same `ApiError` instead of being handed to a decoder that would
   * read an HTML error page as log lines.
   *
   * `EventSource` is deliberately not used for this: it cannot carry the
   * `Authorization` header, and the BFF has no cookie session to fall back on.
   */
  async function stream(path: string, init: StreamOptions = {}): Promise<Response> {
    const doFetch = options.fetchImpl ?? globalThis.fetch;
    const url = resolveUrl(path, init.query);

    let response: Response;
    try {
      response = await doFetch(url.toString(), {
        method: 'GET',
        // `*/*` rather than `application/json`: the kube log subresource
        // negotiates its own media type and answers 406 to `text/plain`, while
        // `*/*` is served as-is. The body is read as text either way.
        headers: { Accept: '*/*', ...authHeaders() },
        ...(init.signal ? { signal: init.signal } : {}),
      });
    } catch (cause) {
      throw new ApiError({ code: 'network_error', message: 'network request failed' }, 0);
    }

    if (!response.ok) {
      throw await toApiError(response);
    }
    return response;
  }

  return { request, stream };
}

/**
 * The readable half of a plain-text error body.
 *
 * ks-apiserver's proxy wraps its own sentence as
 * `Internal Server Error: "/kapis/...": cluster 4paradigm is not ready`, and the whole
 * string used to be cut at 300 characters — which on a monitoring request is spent
 * entirely on the status line and the query string, so the reason never reached the
 * reader. The path is noise either way (it is the request the page just made), so it is
 * dropped and the reason kept, which is the only part that says what to do.
 */
function plainErrorText(raw: string): string {
  const wrapped = /^[A-Za-z ]+:\s*"[^"]*":\s*([\s\S]+)$/.exec(raw);
  const message = (wrapped?.[1] ?? raw).trim();
  return message.length > 300 ? `${message.slice(0, 299)}…` : message;
}

async function toApiError(response: Response): Promise<ApiError> {
  const fallback: ApiErrorBody = {
    code: codeForStatus(response.status),
    message: response.statusText || 'request failed',
  };
  /*
   * Read the body as text first.
   *
   * Some upstream errors are plain text with the only actionable sentence in them: the
   * kubeconfig validator answers `400 invalid configuration: [context was not found…]`,
   * and kapis proxy errors arrive the same way. `response.json()` throws on those, and
   * falling back to `statusText` turned every one of them into "Bad Request" — a message
   * that says nothing about what to fix.
   */
  const raw = await response.text().catch(() => '');
  const trimmed = raw.trim();
  if (!trimmed || !(trimmed.startsWith('{') || trimmed.startsWith('['))) {
    const isHtml = trimmed.startsWith('<');
    /*
     * A missing object can arrive as `500` with a plain text body --
     * `configmap "x" not found`, measured against the aggregated kapis endpoint on 2026-11-18.
     * Trusting the status alone would call a deleted object a server failure, and a deep link to
     * it would read "服务异常" instead of "不存在". The sentence is the only signal there is.
     */
    const code = /\bnot found\b/i.test(trimmed) ? 'not_found' : fallback.code;
    return new ApiError(
      { ...fallback, code, message: trimmed && !isHtml ? plainErrorText(trimmed) : fallback.message },
      response.status,
    );
  }
  try {
    const body = JSON.parse(trimmed) as Partial<ApiErrorBody> & {
      /** kube-apiserver's `Status` object uses `reason` and a numeric `code`. */
      reason?: string;
      code?: string | number;
    };
    /*
     * A string `code` is the BFF's own vocabulary (`upstream_unreachable`,
     * `invalid_credentials`) and is more specific than anything derivable from
     * the status — `kube Status` uses a numeric one, which is not a code at all.
     * It is kept in `details.serverCode` so a caller that needs the distinction
     * can read it; `code` stays the coarse status class the rest of the app
     * branches on.
     */
    const serverCode = typeof body.code === 'string' ? body.code : undefined;
    // A kube `Status` carries `reason`; that is the one upstream the app reads.
    const code = body.reason ? codeForReason(body.reason) : (serverCode ?? fallback.code);
    const details =
      serverCode === undefined || serverCode === code
        ? body.details
        : { ...(typeof body.details === 'object' && body.details !== null ? body.details : {}), serverCode };
    return new ApiError(
      {
        code,
        message: body.message ?? fallback.message,
        ...(details === undefined ? {} : { details }),
      },
      response.status,
    );
  } catch {
    // Malformed JSON: keep the status-derived code rather than guessing at a message.
    return new ApiError(fallback, response.status);
  }
}

/** Map an HTTP status to the error vocabulary the UI branches on. */
function codeForStatus(status: number): string {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 409) return 'conflict';
  if (status === 422) return 'invalid';
  if (status >= 500) return 'upstream_error';
  return 'http_error';
}

/** Map kube `Status.reason` to the same vocabulary. */
function codeForReason(reason: string): string {
  switch (reason) {
    case 'Unauthorized':
      return 'unauthorized';
    case 'Forbidden':
      return 'forbidden';
    case 'NotFound':
      return 'not_found';
    case 'AlreadyExists':
    case 'Conflict':
      return 'conflict';
    case 'Invalid':
      return 'invalid';
    case 'Timeout':
      return 'timeout';
    default:
      return 'http_error';
  }
}

/** Read-only view of the client: what a data-access module may call. */
export type Client = HttpApi;
