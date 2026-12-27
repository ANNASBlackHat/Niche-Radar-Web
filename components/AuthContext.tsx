'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api-client';

export interface AuthStatus {
  authenticated: boolean;
  envConfigured: boolean;
  needsSetup: boolean;
  dbConfigured: boolean;
  geminiConfigured: boolean;
}

interface AuthContextValue {
  status: AuthStatus | null;
  error: string | null;
  refreshAuth: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refreshAuth = useCallback(async () => {
    try {
      const data = await apiFetch<AuthStatus>('/api/auth/status');
      setStatus(data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to check authentication status.'
      );
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiFetch<AuthStatus>('/api/auth/status')
      .then((data) => {
        if (active) {
          setStatus(data);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Unable to check authentication status.'
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <AuthContext.Provider value={{ status, error, refreshAuth }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuthContext(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuthContext must be used inside AuthProvider');
  }
  return ctx;
}
