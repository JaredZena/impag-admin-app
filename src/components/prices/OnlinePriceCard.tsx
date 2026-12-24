// Precio en línea de un producto, dentro de su pantalla.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { alertText, getOnlinePrice, type OneOnlinePrice } from '@/utils/onlinePrices';
import PriceBreakdown from './PriceBreakdown';
import ProductRuleDialog from './ProductRuleDialog';

export default function OnlinePriceCard({ productId }: { productId: number }) {
  const [data, setData] = useState<OneOnlinePrice | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    getOnlinePrice(productId).then(setData).catch(() => setFailed(true));
  }, [productId]);
  useEffect(load, [load]);

  const item = data?.item;
  const warning = item ? alertText(item) : null;
  return (
    <Card className="mb-6 rounded-xl border-0 p-3 shadow-lg sm:mb-8 sm:p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <h2 className="text-lg font-semibold text-gray-900">Precio en {data?.settings.platform_name ?? 'línea'}</h2>
          {failed ? (
            <p className="text-sm text-gray-600">
              No se pudo cargar. <button type="button" onClick={load} className="border-0 bg-transparent p-0 text-emerald-700 underline">Reintentar</button>
            </p>
          ) : !data ? (
            <p className="text-sm text-gray-500">Calculando…</p>
          ) : !item ? (
            <p className="text-sm text-gray-500">Ponle un costo de proveedor para calcularlo.</p>
          ) : (
            <PriceBreakdown item={item} />
          )}
          {warning && <p className="text-sm font-medium text-amber-800">{warning}</p>}
        </div>
        {item && (
          <div className="flex items-center gap-3">
            <Link to="/precios-en-linea" className="text-sm text-emerald-700 underline">
              {data.missing.length ? 'Poner las reglas' : 'Ver todos'}
            </Link>
            <button type="button" onClick={() => setEditing(true)} className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
              Ajustar
            </button>
          </div>
        )}
      </div>
      {editing && item && (
        <ProductRuleDialog item={item} settings={data.settings} onSaved={(next) => setData({ ...data, item: next })} onClose={() => setEditing(false)} />
      )}
    </Card>
  );
}
