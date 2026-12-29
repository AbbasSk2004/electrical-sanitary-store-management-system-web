import { StoreIcons } from '@/components/store-logo';
import { settingsApi } from '@/lib/api/public';

import { LoginForm } from './login-form';

export default async function AdminLoginPage() {
  // Sign-in stays available if the public settings request fails.
  const settings = await settingsApi.get().catch(() => undefined);
  return (
    <>
      <StoreIcons logoUrl={settings?.logoUrl} />
      <LoginForm logoUrl={settings?.logoUrl} storeName={settings?.storeName} />
    </>
  );
}
