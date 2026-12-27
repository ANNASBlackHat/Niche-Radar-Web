import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getDb, isMongoConfigured } from './mongodb';

export const SESSION_COOKIE_NAME = 'yr_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

declare global {
  var __yrRuntimeAuthSecret: string | undefined;
  var __yrClaimedPasswordHash: string | undefined;
}

function getAuthSecret(): string {
  const envSecret = process.env.APP_AUTH_SECRET?.trim();
  if (envSecret) {
    return envSecret;
  }
  if (!globalThis.__yrRuntimeAuthSecret) {
    globalThis.__yrRuntimeAuthSecret = crypto.randomBytes(32).toString('hex');
  }
  return globalThis.__yrRuntimeAuthSecret;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function verifyEnvPassword(password: string, expectedPassword: string): boolean {
  const a = crypto.createHash('sha256').update(password).digest();
  const b = crypto.createHash('sha256').update(expectedPassword).digest();
  return crypto.timingSafeEqual(a, b);
}

export async function getClaimedPasswordHash(): Promise<string | null> {
  if (isMongoConfigured()) {
    try {
      const db = await getDb();
      const doc = await db.collection('app_auth').findOne({ key: 'owner_credential' });
      if (doc && typeof doc.password_hash === 'string') {
        globalThis.__yrClaimedPasswordHash = doc.password_hash;
        return doc.password_hash;
      }
    } catch {
      // Fall back to in-memory claimed hash if DB lookup temporarily fails
    }
  }
  return globalThis.__yrClaimedPasswordHash ?? null;
}

export async function saveClaimedPasswordHash(passwordHash: string): Promise<boolean> {
  if (process.env.APP_OWNER_PASSWORD?.trim()) {
    return false;
  }
  if (isMongoConfigured()) {
    try {
      const db = await getDb();
      const existing = await db.collection('app_auth').findOne({ key: 'owner_credential' });
      if (existing) {
        return false;
      }
      await db.collection('app_auth').insertOne({
        key: 'owner_credential',
        password_hash: passwordHash,
        created_at: new Date(),
      });
      globalThis.__yrClaimedPasswordHash = passwordHash;
      return true;
    } catch {
      // Fall back to atomic memory lock if DB unreachable
    }
  }
  if (globalThis.__yrClaimedPasswordHash) {
    return false;
  }
  globalThis.__yrClaimedPasswordHash = passwordHash;
  return true;
}

export async function getAuthConfigurationState(): Promise<{
  envConfigured: boolean;
  needsSetup: boolean;
}> {
  const envPass = process.env.APP_OWNER_PASSWORD?.trim();
  if (envPass) {
    return { envConfigured: true, needsSetup: false };
  }
  const claimed = await getClaimedPasswordHash();
  return { envConfigured: false, needsSetup: !claimed };
}

export function signSessionToken(): string {
  const payload = JSON.stringify({
    sub: 'owner',
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  });
  const encodedPayload = Buffer.from(payload, 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getAuthSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${sig}`;
}

export function verifySessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encodedPayload, sig] = parts;
  if (!encodedPayload || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', getAuthSecret())
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return false;

  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as {
      sub?: string;
      exp?: number;
    };
    if (parsed.sub !== 'owner') return false;
    if (typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function isRequestAuthenticated(req: NextRequest): boolean {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export function verifyCsrfRequest(req: NextRequest): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return true;
  }
  if (req.headers.get('x-requested-with') === 'YouTubeRadar') {
    return true;
  }
  const origin = req.headers.get('origin');
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      return originHost === host;
    } catch {
      return false;
    }
  }
  return false;
}

export function requireOwnerAuth(req: NextRequest): NextResponse | null {
  if (!isRequestAuthenticated(req)) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }
  if (!verifyCsrfRequest(req)) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }
  return null;
}

export function buildSessionCookieHeader(token: string, maxAgeSeconds = SESSION_TTL_SECONDS): string {
  return `${SESSION_COOKIE_NAME}=${token}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=None; Partitioned`;
}

export function buildClearSessionCookieHeader(): string {
  return `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`;
}
