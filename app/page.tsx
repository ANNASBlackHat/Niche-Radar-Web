'use client';

import AuthGate from '@/components/AuthGate';
import InboxView from '@/components/InboxView';

export default function HomePage() {
  return (
    <AuthGate>
      {(authStatus, refreshAuth) => (
        <InboxView authStatus={authStatus} onRefreshAuth={refreshAuth} />
      )}
    </AuthGate>
  );
}
