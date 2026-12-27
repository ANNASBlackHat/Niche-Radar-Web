import { NextRequest, NextResponse } from 'next/server';
import { getAuthConfigurationState, isRequestAuthenticated } from '@/lib/auth';
import { isMongoConfigured } from '@/lib/mongodb';
import { isGeminiConfigured } from '@/lib/gemini';

export async function GET(req: NextRequest) {
  const authenticated = isRequestAuthenticated(req);
  const envConfigured = Boolean(process.env.APP_OWNER_PASSWORD?.trim());

  // Skip MongoDB lookup when already authenticated or password is set via env
  const needsSetup =
    authenticated || envConfigured
      ? false
      : (await getAuthConfigurationState()).needsSetup;

  return NextResponse.json({
    authenticated,
    envConfigured,
    needsSetup,
    dbConfigured: isMongoConfigured(),
    geminiConfigured: isGeminiConfigured(),
  });
}
