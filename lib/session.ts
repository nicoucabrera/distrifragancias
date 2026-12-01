/**
 * Server-side admin session helpers.
 *
 * Used by middleware (edge runtime) and API route handlers (node runtime),
 * so this module only relies on Web Crypto — no node:crypto imports.
 *
 * The session token is an HMAC-SHA256-signed expiry timestamp. The signing
 * secret is the admin password itself: rotating it invalidates every session.
 */

export const ADMIN_SESSION_COOKIE = 'df_admin_session';
export const ADMIN_SESSION_TTL_SECONDS = 12 * 60 * 60; // 12 hours

const encoder = new TextEncoder();

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

/** Compare two hex strings without early exit on the first differing character. */
function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return bytesToHex(new Uint8Array(digest));
}

async function hmacSha256Hex(message: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return bytesToHex(new Uint8Array(signature));
}

/**
 * Constant-time password check: both sides are hashed to fixed-length
 * digests first, so neither content nor length leaks through timing.
 */
export async function verifyAdminPassword(
  provided: string,
  expected: string,
): Promise<boolean> {
  const [a, b] = await Promise.all([sha256Hex(provided), sha256Hex(expected)]);
  return timingSafeEqualHex(a, b);
}

/**
 * Issue a signed session token expiring ADMIN_SESSION_TTL_SECONDS after `now`.
 * `now` exists for tests that need to mint already-expired tokens.
 */
export async function createAdminSessionToken(
  secret: string,
  now: number = Date.now(),
): Promise<string> {
  const expiresAt = String(now + ADMIN_SESSION_TTL_SECONDS * 1000);
  const signature = await hmacSha256Hex(expiresAt, secret);
  return `${expiresAt}.${signature}`;
}

/** Verify signature and expiry of a session token. Fails closed. */
export async function verifyAdminSessionToken(
  token: string | null | undefined,
  secret: string | undefined,
): Promise<boolean> {
  if (!token || !secret) return false;

  const separator = token.indexOf('.');
  if (separator <= 0) return false;

  const expiresAt = token.slice(0, separator);
  const signature = token.slice(separator + 1);
  if (!/^\d{10,}$/.test(expiresAt)) return false;
  if (Number(expiresAt) <= Date.now()) return false;

  const expected = await hmacSha256Hex(expiresAt, secret);
  return timingSafeEqualHex(signature, expected);
}
