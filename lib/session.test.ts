import { describe, it, expect } from 'vitest';
import {
  createAdminSessionToken,
  verifyAdminSessionToken,
  verifyAdminPassword,
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_SECONDS,
} from './session';

describe('verifyAdminPassword', () => {
  it('accepts the correct password', async () => {
    expect(await verifyAdminPassword('secreta', 'secreta')).toBe(true);
  });

  it('rejects a wrong password', async () => {
    expect(await verifyAdminPassword('secreta', 'otra-contrasena')).toBe(false);
  });

  it('rejects an empty password when one is configured', async () => {
    expect(await verifyAdminPassword('', 'secreta')).toBe(false);
  });
});

describe('admin session tokens', () => {
  it('exposes a non-empty cookie name and a positive TTL', () => {
    expect(ADMIN_SESSION_COOKIE).toBeTruthy();
    expect(ADMIN_SESSION_TTL_SECONDS).toBeGreaterThan(0);
  });

  it('verifies a freshly created token', async () => {
    const token = await createAdminSessionToken('secret');
    expect(await verifyAdminSessionToken(token, 'secret')).toBe(true);
  });

  it('rejects a token signed with a different secret', async () => {
    const token = await createAdminSessionToken('secret');
    expect(await verifyAdminSessionToken(token, 'other-secret')).toBe(false);
  });

  it('rejects a tampered expiry payload', async () => {
    const token = await createAdminSessionToken('secret');
    const [expires, signature] = token.split('.');
    const tampered = `${Number(expires) + 86_400_000}.${signature}`;
    expect(await verifyAdminSessionToken(tampered, 'secret')).toBe(false);
  });

  it('rejects an expired token', async () => {
    const issuedInPast = Date.now() - ADMIN_SESSION_TTL_SECONDS * 1000 - 1_000;
    const token = await createAdminSessionToken('secret', issuedInPast);
    expect(await verifyAdminSessionToken(token, 'secret')).toBe(false);
  });

  it.each([null, undefined, '', 'garbage', 'abc.def', 'not-a-number.sig'])(
    'rejects malformed token %j',
    async (token) => {
      expect(await verifyAdminSessionToken(token, 'secret')).toBe(false);
    },
  );

  it('rejects verification when the secret is not configured', async () => {
    const token = await createAdminSessionToken('secret');
    expect(await verifyAdminSessionToken(token, undefined)).toBe(false);
  });
});
