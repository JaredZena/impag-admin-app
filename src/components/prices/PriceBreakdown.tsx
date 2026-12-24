import { formatCurrency } from '@/utils/currencyUtils';
import { STATUS_TEXT, type OnlinePriceItem } from '@/utils/onlinePrices';

/** De qué está hecho un precio en línea, o por qué no hay. */
export default function PriceBreakdown({ item }: { item: OnlinePriceItem }) {
  if (item.public_price === null) return <p className="text-sm text-gray-500">{STATUS_TEXT[item.status]}</p>;
  const parts = [
    `comisión ${formatCurrency(item.commission_amount)}`,
    item.shipping_amount ? `envío ${formatCurrency(item.shipping_amount)}` : null,
    item.fee_amount ? `cuota ${formatCurrency(item.fee_amount)}` : null,
  ].filter(Boolean);
  const loses = (item.profit ?? 0) < 0;
  return (
    <div>
      <p className="font-semibold text-gray-900 tabular-nums">
        {formatCurrency(item.public_price)}
        <span className="ml-1 text-xs font-normal text-gray-500">{item.iva ? 'con IVA' : 'no lleva IVA'}</span>
      </p>
      <p className={`text-xs tabular-nums ${loses || item.thin ? 'font-medium text-red-700' : 'text-gray-600'}`}>
        {loses ? 'Pierde' : 'Deja'} {formatCurrency(Math.abs(item.profit ?? 0))} ({((item.profit_pct ?? 0) * 100).toFixed(1)}%)
      </p>
      <p className="text-xs text-gray-500 tabular-nums">{parts.join(' · ')}</p>
      {item.status === 'manual' && (
        <p className="text-xs text-gray-500">
          Precio fijo{item.suggested_public_price !== null && ` · automático sería ${formatCurrency(item.suggested_public_price)}`}
        </p>
      )}
    </div>
  );
}
