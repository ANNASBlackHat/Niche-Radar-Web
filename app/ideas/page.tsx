'use client';

import AuthGate from '@/components/AuthGate';
import IdeasView from '@/components/IdeasView';

export default function IdeasPage() {
  return (
    <AuthGate>
      {(authStatus, refreshAuth) => (
        <IdeasView authStatus={authStatus} onRefreshAuth={refreshAuth} />
      )}
    </AuthGate>
  );
}
