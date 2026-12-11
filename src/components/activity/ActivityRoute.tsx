import { Lock } from 'lucide-react';
import { useCanViewActivity } from '@/hooks/useCanViewActivity';

export default function ActivityRoute({ children }: { children: React.ReactNode }) {
  const canView = useCanViewActivity();
  if (canView === null) return <div className="py-16 text-center text-sm text-gray-500">Cargando…</div>;
  if (!canView) {
    return (
      <div className="max-w-md mx-auto my-16 text-center px-4">
        <Lock size={32} className="mx-auto text-gray-300 mb-3" />
        <p className="font-medium text-gray-900">Esta pantalla es sólo para Jared</p>
      </div>
    );
  }
  return <>{children}</>;
}
