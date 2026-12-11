import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { fetchCanViewActivity } from '@/utils/activityApi';

// «Actividad» is for AUDIT_VIEWER_EMAILS only (impag-quot routes/audit.py);
// the backend answers 403 to everyone else, this only hides the menu item.
const cache = new Map<string, Promise<boolean>>();

/** null while asking the server. */
export function useCanViewActivity(): boolean | null {
  const { user } = useAuth();
  const email = user?.email ?? '';
  const [canView, setCanView] = useState<boolean | null>(null);
  useEffect(() => {
    if (!email) return;
    let alive = true;
    let pending = cache.get(email);
    if (!pending) {
      pending = fetchCanViewActivity();
      cache.set(email, pending);
    }
    pending.then((v) => alive && setCanView(v));
    return () => {
      alive = false;
    };
  }, [email]);
  return email ? canView : false;
}
