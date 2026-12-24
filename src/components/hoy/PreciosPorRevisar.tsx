import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { TriangleAlert } from 'lucide-react';
import { getPriceAlerts, type AlertCounts } from '@/utils/onlinePrices';

/** Aviso en Hoy: precios que venden abajo del costo. Sin avisos no sale nada. */
export default function PreciosPorRevisar() {
  const [counts, setCounts] = useState<AlertCounts | null>(null);
  useEffect(() => {
    getPriceAlerts().then(setCounts).catch(() => setCounts(null));
  }, []);
  if (!counts) return null;
  const parts = [
    { n: counts.below_cost, to: 'below_cost', text: 'con precio de venta abajo del costo' },
    { n: counts.thin, to: 'thin', text: 'con precio fijo en línea que deja poca ganancia' },
    { n: counts.units, to: 'units', text: 'con la unidad por revisar' },
  ].filter((p) => p.n > 0);
  if (!parts.length) return null;
  return (
    <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <TriangleAlert size={18} className="mt-0.5 shrink-0" />
      <ul className="space-y-1">
        {parts.map((p) => (
          <li key={p.to}>
            <Link to={`/precios-en-linea?ver=${p.to}`} className="text-amber-900 underline">
              {p.n} {p.n === 1 ? 'producto' : 'productos'} {p.text}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
