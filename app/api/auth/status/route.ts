import { NextRequest, NextResponse } from 'next/server';
import { getAuthConfigurationState, isRequestAuthenticated } from '@/lib/auth';
import { isMongoConfigured } from '@/lib/mongodb';
import { isGeminiConfigured } from '@/lib/gemini';

export async function GET(req: NextRequest) {
  const authState = await getAuthConfigurationState();
  return NextResponse.json({
    authenticated: isRequestAuthenticated(req),
    envConfigured: authState.envConfigured,
    needsSetup: authState.needsSetup,
    dbConfigured: isMongoConfigured(),
    geminiConfigured: isGeminiConfigured(),
  });
}
