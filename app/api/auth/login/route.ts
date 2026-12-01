import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_SECONDS,
  createAdminSessionToken,
  verifyAdminPassword,
} from '@/lib/session';
import { loginSchema } from '@/lib/schemas';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

/**
 * Verify the admin password and issue an HttpOnly session cookie.
 * This endpoint never writes to the catalog — it only checks credentials.
 */
export async function POST(request: Request) {
  if (!ADMIN_PASSWORD) {
    return NextResponse.json(
      { error: 'Admin password not configured' },
      { status: 503 },
    );
  }

  let password = '';
  try {
    const body = await request.json();
    const parsed = loginSchema.safeParse(body);
    password = parsed.success ? parsed.data.password : '';
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const valid = await verifyAdminPassword(password, ADMIN_PASSWORD);
  if (!valid) {
    return NextResponse.json({ error: 'Contraseña incorrecta.' }, { status: 401 });
  }

  const token = await createAdminSessionToken(ADMIN_PASSWORD);
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: new URL(request.url).protocol === 'https:',
    path: '/',
    maxAge: ADMIN_SESSION_TTL_SECONDS,
  });

  return NextResponse.json({ ok: true });
}
