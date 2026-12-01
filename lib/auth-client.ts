'use client';

/**
 * Authenticated fetch wrapper for write API routes.
 *
 * The admin session is an HttpOnly cookie issued by POST /api/auth/login.
 * Nothing sensitive is stored in the browser: JavaScript cannot read the
 * cookie, so XSS cannot exfiltrate a credential.
 */

/** Dispatched when the server reports the session is gone or invalid. */
export const ADMIN_SESSION_EXPIRED_EVENT = 'distrifragancias:admin-session-expired';

export async function readApiError(response: Response, fallback: string): Promise<Error> {
  const text = await response.text();

  if (!text) {
    return new Error(fallback);
  }

  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
      return new Error(parsed.error);
    }
  } catch {
    // Ignore parse failures; fall back to raw text.
  }

  if (response.status === 401) {
    return new Error('No autorizado. Iniciá sesión como admin.');
  }

  if (response.status === 403) {
    return new Error('Contraseña incorrecta.');
  }

  return new Error(text);
}

export async function authFetch(
  url: string,
  options: RequestInit = {}
): Promise<Response> {
  const response = await fetch(url, { ...options, credentials: 'same-origin' });

  // The session cookie expired or was revoked — tell listeners to reset UI.
  if (response.status === 401 && typeof window !== 'undefined') {
    window.dispatchEvent(new Event(ADMIN_SESSION_EXPIRED_EVENT));
  }

  return response;
}
