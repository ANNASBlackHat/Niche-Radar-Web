'use client';

import AuthGate from '@/components/AuthGate';
import NichesView from '@/components/NichesView';

export default function NichesPage() {
  return (
    <AuthGate>
      {(authStatus, refreshAuth) => (
        <NichesView authStatus={authStatus} onRefreshAuth={refreshAuth} />
      )}
    </AuthGate>
  );
}
