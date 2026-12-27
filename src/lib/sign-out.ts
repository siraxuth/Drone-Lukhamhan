import { authClient } from './auth-client';
import { clearStudioOffline } from '@/studio/offline';
import { disconnectCloud } from '@/drone/cloud';

export async function signOutHere(localUser?: string) {
  try {
    if (localUser) {
      const response = await fetch('/api/studio/local-session', { method: 'DELETE' });
      if (response.status !== 204) throw new Error();
      await disconnectCloud(localUser);
    } else {
      const result = await authClient.signOut();
      if (result.error || !result.data?.success) throw new Error();
    }
    await clearStudioOffline().catch(() => {});
    window.location.replace(localUser ? '/login?next=%2Fstudio' : '/login');
  } catch {
    window.alert('ออกจากระบบไม่สำเร็จ กรุณาลองอีกครั้ง');
  }
}
