import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';

// Once per person: the app keeps a log and records the screen (LFPDPPP: tell
// the people being recorded). «Entendido» hides it for good on this device.
const key = (email: string) => `impag_activity_notice_${email}`;

export default function ActivityNotice() {
  const { user } = useAuth();
  const email = user?.email ?? '';
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!email) return;
    try {
      setShow(localStorage.getItem(key(email)) !== '1');
    } catch {
      setShow(false);
    }
  }, [email]);

  if (!show) return null;
  const close = () => {
    try {
      localStorage.setItem(key(email), '1');
    } catch {
      /* ignore */
    }
    setShow(false);
  };
  return (
    <div
      role="status"
      className="fixed bottom-20 left-3 right-3 z-50 mx-auto max-w-md rounded-xl bg-gray-900 px-4 py-3 text-sm text-white shadow-lg md:bottom-4 md:left-auto md:right-4"
    >
      <p>
        Para poder corregir fallas, la app guarda los cambios que haces, los errores que te salen y una grabación de la
        pantalla mientras la usas. Sólo la ve el administrador de la app.
      </p>
      <div className="mt-2 text-right">
        <button type="button" onClick={close} className="rounded-md border-0 bg-white px-3 py-1.5 text-sm font-medium text-gray-900 hover:bg-gray-100">
          Entendido
        </button>
      </div>
    </div>
  );
}
