// Ajuste propio de un producto en «Precios en línea». Vacío = la regla general.
import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { Input } from '@/components/ui/input';
import { formatCurrency } from '@/utils/currencyUtils';
import { alertText, parseMoney, parsePct, pctText, saveProductRule, type OnlinePriceItem, type OnlinePricingSettings, type ProductRule } from '@/utils/onlinePrices';

interface Props {
  item: OnlinePriceItem;
  settings: OnlinePricingSettings;
  onSaved: (item: OnlinePriceItem) => void;
  onClose: () => void;
}

const num = (n: number | undefined) => (n == null ? '' : String(n));

export default function ProductRuleDialog({ item, settings, onSaved, onClose }: Props) {
  const id = useId();
  const rule = item.rule ?? {};
  const [excluded, setExcluded] = useState(Boolean(rule.excluded));
  const [supplier, setSupplier] = useState(rule.supplier_product_id ? String(rule.supplier_product_id) : '');
  // A confirmation that stopped counting (the cost jumped) shows unticked.
  const [confirmed, setConfirmed] = useState(rule.confirmed_cost != null && item.alert !== 'units');
  const [commission, setCommission] = useState(pctText(rule.commission_pct));
  const [profit, setProfit] = useState(pctText(rule.profit_pct));
  const [shipping, setShipping] = useState(num(rule.shipping_cost));
  const [price, setPrice] = useState(num(rule.public_price));
  const [note, setNote] = useState(rule.note ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !saving && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  const send = async (next: ProductRule) => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await saveProductRule(item.id, next);
      if (saved.item) onSaved(saved.item);
      onClose();
    } catch (err) {
      setError((err instanceof Error && err.message) || 'No se guardó. Intenta de nuevo.');
      setSaving(false);
    }
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const values = { commission_pct: parsePct(commission), profit_pct: parsePct(profit), shipping_cost: parseMoney(shipping), public_price: parseMoney(price) };
    if (values.commission_pct !== null && !(values.commission_pct <= 0.6)) return setError('La comisión va de 0 a 60%.');
    if (values.profit_pct !== null && !(values.profit_pct <= 0.8)) return setError('La ganancia va de 0 a 80%.');
    if (Number.isNaN(values.shipping_cost)) return setError('El envío va en pesos, por ejemplo 250.');
    if (values.public_price !== null && !(values.public_price > 0)) return setError('El precio va en pesos, por ejemplo 1,299.');
    const next: ProductRule = {};
    if (excluded) next.excluded = true;
    if (supplier) next.supplier_product_id = Number(supplier);
    if (confirmed) next.confirmed_cost = item.suppliers.find((s) => String(s.id) === supplier)?.cost ?? item.cost;
    if (note.trim()) next.note = note.trim();
    for (const [key, value] of Object.entries(values)) {
      if (value !== null) next[key as keyof typeof values] = value;
    }
    void send(next);
  };

  const warning = alertText(item);
  const label = (key: string, text: string) => (
    <label htmlFor={`${id}-${key}`} className="mb-1 block text-sm font-medium text-gray-700">{text}</label>
  );

  return (
    <div className="fixed inset-0 z-50 !mt-0 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && !saving && onClose()}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        onSubmit={save}
        className="max-h-[92vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl sm:rounded-2xl sm:p-6"
      >
        <div>
          <h2 id={`${id}-title`} className="text-lg font-semibold text-gray-900 break-words">{item.name}</h2>
          <p className="mt-1 text-sm text-gray-500">
            Costo {formatCurrency(item.cost)} por {item.unit.toLowerCase()} · {item.cost_supplier} ·{' '}
            <Link to={`/product-admin/${item.id}`} className="text-emerald-700 underline">Ver producto</Link>
          </p>
        </div>
        {warning && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{warning}</p>}

        <label className="flex items-center gap-2 text-sm text-gray-800">
          <input type="checkbox" checked={excluded} onChange={(e) => setExcluded(e.target.checked)} />
          No vender en {settings.platform_name}
        </label>
        {item.suppliers.length > 0 && (
          <div>
            {label('supplier', 'Costo que se usa')}
            <select id={`${id}-supplier`} value={supplier} onChange={(e) => setSupplier(e.target.value)} className="h-9 w-full rounded-md border border-gray-300 bg-white px-3 text-sm">
              <option value="">El más barato</option>
              {item.suppliers.map((s) => (
                <option key={s.id} value={s.id}>{s.supplier}: {formatCurrency(s.cost)}</option>
              ))}
            </select>
          </div>
        )}
        {(item.alert === 'units' || rule.confirmed_cost != null) && (
          <label className="flex items-start gap-2 text-sm text-gray-800">
            <input type="checkbox" className="mt-0.5" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
            <span>Ya revisé: el costo sí es por {item.unit.toLowerCase()}. Calcular el precio con él.</span>
          </label>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div>
            {label('commission', 'Comisión (%)')}
            <Input id={`${id}-commission`} inputMode="decimal" value={commission} onChange={(e) => setCommission(e.target.value)} placeholder={pctText(settings.commission_by_category[String(item.category_id)] ?? settings.commission_pct) || 'general'} />
          </div>
          <div>
            {label('profit', 'Ganancia (%)')}
            <Input id={`${id}-profit`} inputMode="decimal" value={profit} onChange={(e) => setProfit(e.target.value)} placeholder={pctText(settings.min_profit_pct)} />
          </div>
          {settings.shipping_payer === 'impag' && (
            <div>
              {label('shipping', 'Envío ($ sin IVA)')}
              <Input id={`${id}-shipping`} inputMode="decimal" value={shipping} onChange={(e) => setShipping(e.target.value)} placeholder={settings.shipping_cost == null ? 'falta' : String(settings.shipping_cost)} />
            </div>
          )}
          <div>
            {label('price', 'Precio fijo ($ con IVA)')}
            <Input id={`${id}-price`} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder={item.suggested_public_price == null ? 'automático' : String(item.suggested_public_price)} />
          </div>
        </div>
        <p className="text-xs text-gray-500">Lo que dejes vacío sigue la regla general. Un precio fijo ya no cambia con el costo.</p>
        <div>
          {label('note', 'Nota')}
          <Input id={`${id}-note`} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="Por qué este producto va distinto" />
        </div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={saving} className="rounded-lg bg-green-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50">
            {saving ? 'Guardando…' : 'Guardar'}
          </button>
          <button type="button" onClick={onClose} disabled={saving} className="rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50">
            Cancelar
          </button>
          {item.rule && (
            <button type="button" onClick={() => send({})} disabled={saving} className="ml-auto border-0 bg-transparent px-2 text-sm text-red-700 underline disabled:opacity-50">
              Quitar ajuste
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
