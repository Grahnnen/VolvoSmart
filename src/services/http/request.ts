import { ApiError } from '../api';

/**
 * fetch wrapper for the VolvoSmart server.
 *  - Sends the session cookie (same origin only).
 *  - Adds the X-VolvoSmart header the server requires on every state-changing call (CSRF protection).
 *  - Turns error responses into ApiError with the server's message.
 */
export async function apiRequest<T>(baseUrl: string, path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(baseUrl + path, {
      ...init,
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        'X-VolvoSmart': '1',
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError('VolvoSmart service is unreachable');
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const problem = (await res.json()) as { detail?: string; title?: string };
      message = problem.detail ?? problem.title ?? message;
    } catch {
      /* not JSON */
    }
    if (res.status === 401) unauthorizedListeners.forEach((l) => l());
    throw new ApiError(message, res.status);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

const unauthorizedListeners = new Set<() => void>();

/** Notified whenever the server says the session is missing or expired. */
export function onUnauthorized(listener: () => void): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}
