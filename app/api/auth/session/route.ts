import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { ADMIN_SESSION_COOKIE, verifyAdminSessionToken } from '@/lib/session';

/** Report whether the caller holds a valid admin session cookie. */
export async function GET() {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  const authenticated = await verifyAdminSessionToken(
    token,
    process.env.ADMIN_PASSWORD,
  );
  return NextResponse.json({ authenticated });
}
