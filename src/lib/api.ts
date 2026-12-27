import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { getToken, notifyUnauthorized } from '@/lib/auth-token';
import { fetchAllPages } from '@/lib/all-pages';
import { friendlyErrorMessage, friendlyFieldMessage } from '@/lib/error-message';

const API_PORT = 5085;

/**
 * Where the API lives.
 *
 * `localhost` is the phone itself on a device or an Android emulator, so it
 * only works in the simulator and on web. Rather than make everyone hardcode
 * a LAN IP that goes stale the next time DHCP moves the machine (it did), the
 * host is derived from the Expo dev server the app was loaded from —
 * `hostUri` is "192.168.0.101:8081" on a device, so the API is the same host
 * on the API port.
 *
 * EXPO_PUBLIC_API_BASE_URL still wins when set, for a deployed API or a
 * tunnel. See README.md.
 */
function resolveBaseUrl(): string {
  const explicit = process.env.EXPO_PUBLIC_API_BASE_URL;
  if (explicit) return explicit;

  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  if (host) return `http://${host}:${API_PORT}/api`;

  return `http://localhost:${API_PORT}/api`;
}

export const BASE_URL = resolveBaseUrl();

export type ListMeta = { page: number; limit: number; total: number; totalPages: number };
export type Paginated<T> = { results: T[] } & ListMeta;

type Envelope<T> = { success: true; message: string; data: T; meta?: ListMeta };

type Problem = {
  type: string;
  title: string;
  status: number;
  detail: string;
  extensions?: { fields?: Record<string, string>; code?: string; [key: string]: unknown };
};

/**
 * A non-2xx response, carrying the RFC 7807 problem the server sent
 * (server/docs/api.md §1.2). `extensions.fields` only appears on 400s from
 * Zod validation — a flat field→message map. Ported from web/src/lib/api.ts
 * (separate repo, so a re-write, not a shared module).
 */
export class ApiError extends Error {
  status: number;
  /** What the server said, unedited: for matching specific cases. `message` is the friendly one, for showing. */
  detail: string;
  fields?: Record<string, string>;
  /** Machine-readable reason on some 4xx, e.g. PASSWORD_CHANGE_REQUIRED. */
  code?: string;
  /** The rest of the problem's extensions, e.g. the bottles a counter Save refused. */
  extensions?: Record<string, unknown>;

  constructor(status: number, body: unknown) {
    const problem = toProblem(status, body);
    const fields = problem.extensions?.fields;
    super(friendlyErrorMessage({ status, detail: problem.detail, fields }));
    this.name = 'ApiError';
    this.status = status;
    this.detail = problem.detail;
    this.fields = fields;
    this.code = problem.extensions?.code;
    this.extensions = problem.extensions;
  }

  /** True when this 409 is the offline-replay case — the write already landed
   *  on an earlier attempt. See docs/offline-sync.md §4.1. */
  isReplayConflict(): boolean {
    return this.status === 409 && this.detail.toLowerCase().includes('idempotency_key');
  }

  fieldError(field: string): string | undefined {
    const raw = this.fields?.[field];
    if (raw === undefined) return undefined;
    const friendly = friendlyFieldMessage(raw);
    return friendly === raw.trim() ? raw : `This ${friendly}.`;
  }
}

function toProblem(status: number, body: unknown): Problem {
  if (body && typeof body === 'object' && 'detail' in body) {
    return body as Problem;
  }
  return {
    type: 'about:blank',
    title: `Request failed with ${status}`,
    status,
    detail: typeof body === 'string' && body ? body : `Request failed with status ${status}`,
  };
}

/** Strip the success envelope so callers never see it. A paginated list
 *  (`data` is an array with `meta` present) folds meta onto it as one object. */
function unwrap<T>(raw: Envelope<unknown>): T {
  const { data, meta } = raw;
  if (meta && Array.isArray(data)) {
    return { results: data, ...meta } as T;
  }
  return data as T;
}

export async function apiFetch<T>(endpoint: string, init?: RequestInit): Promise<T> {
  let res: Response;
  const token = getToken();
  try {
    res = await fetch(`${BASE_URL}${endpoint}`, {
      ...init,
      headers: {
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init?.headers,
      },
    });
  } catch {
    // Network failure (no signal, server down) -- every caller relies on the
    // ApiError shape, so this has to look like one rather than a bare throw.
    throw new ApiError(0, 'Could not reach the server.');
  }

  if (res.status === 429) {
    // The global limiter's 429 is plain text, the login lockout's is JSON.
    const text = await res.text().catch(() => 'Too many requests');
    let body: unknown = text;
    try {
      body = JSON.parse(text);
    } catch {
      /* plain text */
    }
    throw new ApiError(429, body);
  }

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    // Not for /auth/*: a wrong password is a 401 too, and the login screen shows that itself.
    // Only when the token it was sent with is still this phone's token: a request that was in flight
    // (or refetched) as the person logged out would otherwise turn their logout into "session ended".
    if (res.status === 401 && !endpoint.startsWith('/auth/') && token && token === getToken()) notifyUnauthorized();
    throw new ApiError(res.status, body);
  }
  return unwrap<T>(body as Envelope<unknown>);
}

type QueryOpts<T> = Omit<UseQueryOptions<T, ApiError>, 'queryKey' | 'queryFn'>;

/**
 * GET only. There is no usePostData/usePatchData here, unlike web's api.ts --
 * every mobile write goes through useQueuedSubmit() (lib/use-queued-submit.ts)
 * so it queues offline-first instead of hitting the network directly. See
 * docs/offline-sync.md.
 */
export function useGetData<T>(endpoint: string, key: unknown[], options?: QueryOpts<T>) {
  return useQuery<T, ApiError>({
    queryKey: key,
    queryFn: () => apiFetch<T>(endpoint),
    ...options,
  });
}

/** useGetData for a paginated list that has to be whole: every page, joined (lib/all-pages.ts). For lists
 *  the phone searches or picks from, where reading only page one hides everything past the first 100. */
export function useGetAllPages<T extends { id: string }>(
  endpoint: string,
  key: unknown[],
  options?: QueryOpts<Paginated<T>>,
) {
  return useQuery<Paginated<T>, ApiError>({
    queryKey: key,
    queryFn: () => fetchAllPages<T>(endpoint, (url) => apiFetch<Paginated<T>>(url)),
    ...options,
  });
}
