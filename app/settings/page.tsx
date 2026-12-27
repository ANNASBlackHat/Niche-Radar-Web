'use client';

import AuthGate from '@/components/AuthGate';
import SettingsView from '@/components/SettingsView';

export default function SettingsPage() {
  return (
    <AuthGate>
      {(authStatus, refreshAuth) => (
        <SettingsView authStatus={authStatus} onRefreshAuth={refreshAuth} />
      )}
    </AuthGate>
  );
}
