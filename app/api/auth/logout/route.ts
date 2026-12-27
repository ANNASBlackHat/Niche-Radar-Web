import { NextRequest, NextResponse } from 'next/server';
import { buildClearSessionCookieHeader, verifyCsrfRequest } from '@/lib/auth';

export async function POST(req: NextRequest) {
  if (!verifyCsrfRequest(req)) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }
  const res = NextResponse.json({ ok: true });
  res.headers.set('Set-Cookie', buildClearSessionCookieHeader());
  return res;
}
