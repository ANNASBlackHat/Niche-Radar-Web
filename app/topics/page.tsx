'use client';

import AuthGate from '@/components/AuthGate';
import TopicsView from '@/components/TopicsView';

export default function TopicsPage() {
  return (
    <AuthGate>
      {(authStatus, refreshAuth) => (
        <TopicsView authStatus={authStatus} onRefreshAuth={refreshAuth} />
      )}
    </AuthGate>
  );
}
