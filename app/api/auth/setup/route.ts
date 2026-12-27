import { NextRequest, NextResponse } from 'next/server';
import {
  buildSessionCookieHeader,
  getAuthConfigurationState,
  hashPassword,
  saveClaimedPasswordHash,
  signSessionToken,
  verifyCsrfRequest,
} from '@/lib/auth';

export async function POST(req: NextRequest) {
  if (!verifyCsrfRequest(req)) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }

  const state = await getAuthConfigurationState();
  if (state.envConfigured || !state.needsSetup) {
    return NextResponse.json(
      { error: 'Owner password is already configured.' },
      { status: 409 }
    );
  }

  let body: { password?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const password = typeof body.password === 'string' ? body.password : '';
  if (password.length < 8) {
    return NextResponse.json(
      { error: 'Passcode must be at least 8 characters.' },
      { status: 400 }
    );
  }

  const hashed = hashPassword(password);
  const saved = await saveClaimedPasswordHash(hashed);
  if (!saved) {
    return NextResponse.json(
      { error: 'Owner password was already claimed.' },
      { status: 409 }
    );
  }

  const token = signSessionToken();
  const res = NextResponse.json({ ok: true });
  res.headers.set('Set-Cookie', buildSessionCookieHeader(token));
  return res;
}
