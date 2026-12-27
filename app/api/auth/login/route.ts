import { NextRequest, NextResponse } from 'next/server';
import {
  buildSessionCookieHeader,
  getClaimedPasswordHash,
  signSessionToken,
  verifyCsrfRequest,
  verifyEnvPassword,
  verifyPasswordHash,
} from '@/lib/auth';

export async function POST(req: NextRequest) {
  if (!verifyCsrfRequest(req)) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }

  let body: { password?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const password = typeof body.password === 'string' ? body.password : '';
  if (!password) {
    return NextResponse.json({ error: 'Password is required.' }, { status: 400 });
  }

  const envPassword = process.env.APP_OWNER_PASSWORD?.trim();
  let valid = false;

  if (envPassword) {
    valid = verifyEnvPassword(password, envPassword);
  } else {
    const claimedHash = await getClaimedPasswordHash();
    if (!claimedHash) {
      return NextResponse.json(
        { error: 'Owner password has not been set up yet.' },
        { status: 409 }
      );
    }
    valid = verifyPasswordHash(password, claimedHash);
  }

  if (!valid) {
    return NextResponse.json({ error: 'Invalid passcode.' }, { status: 401 });
  }

  const token = signSessionToken();
  const res = NextResponse.json({ ok: true });
  res.headers.set('Set-Cookie', buildSessionCookieHeader(token));
  return res;
}
