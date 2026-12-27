'use client';

import AuthGate from '@/components/AuthGate';
import LearningView from '@/components/LearningView';

export default function LearningPage() {
  return (
    <AuthGate>
      {(authStatus, refreshAuth) => (
        <LearningView authStatus={authStatus} onRefreshAuth={refreshAuth} />
      )}
    </AuthGate>
  );
}
