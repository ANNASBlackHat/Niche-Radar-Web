'use client';

import AuthGate from '@/components/AuthGate';
import HealthView from '@/components/HealthView';

export default function HealthPage() {
  return (
    <AuthGate>
      {(authStatus, refreshAuth) => (
        <HealthView authStatus={authStatus} onRefreshAuth={refreshAuth} />
      )}
    </AuthGate>
  );
}
