// Reglas de «Precios en línea»: comisión, envío y ganancia de la plataforma.
import { useId, useState } from 'react';
import { Input } from '@/components/ui/input';
import { parseMoney, parsePct, pctText, saveOnlinePricingSettings, type OnlinePrices, type OnlinePricingSettings } from '@/utils/onlinePrices';

interface Props {
  settings: OnlinePricingSettings;
  /** [id, name] of the categories that have products with a cost. */
  categories: [number, string][];
  onSaved: (data: OnlinePrices) => void;
  onCancel?: () => void;
}

const field = 'h-9 w-full rounded-md border border-gray-300 bg-white px-3 text-sm';

export default function PricingSettingsForm({ settings, categories, onSaved, onCancel }: Props) {
  const id = useId();
  const [name, setName] = useState(settings.platform_name);
  const [commission, setCommission] = useState(pctText(settings.commission_pct));
  const [payer, setPayer] = useState(settings.shipping_payer ?? '');
  const [shipping, setShipping] = useState(settings.shipping_cost == null ? '' : String(settings.shipping_cost));
  const [profit, setProfit] = useState(pctText(settings.min_profit_pct));
  const [fee, setFee] = useState(settings.fixed_fee ? String(settings.fixed_fee) : '');
  const [roundTo, setRoundTo] = useState(String(settings.round_to));
  const [byCategory, setByCategory] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(settings.commission_by_category).map(([k, v]) => [k, pctText(v)])),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const pcts = { commission: parsePct(commission), profit: parsePct(profit) };
    const amounts = { shipping: parseMoney(shipping), fee: parseMoney(fee) };
    const categoryPcts: Record<string, number> = {};
    let problem: string | null = null;
    if (!name.trim()) problem = 'Escribe el nombre de la plataforma.';
    else if (pcts.commission !== null && !(pcts.commission <= 0.6)) problem = 'La comisión va de 0 a 60%.';
    else if (pcts.profit === null || !(pcts.profit <= 0.8)) problem = 'La ganancia mínima va de 0 a 80%.';
    else if (Number.isNaN(amounts.shipping) || Number.isNaN(amounts.fee)) problem = 'El envío y la cuota van en pesos, por ejemplo 250.';
    for (const [key, text] of Object.entries(byCategory)) {
      const pct = parsePct(text);
      if (pct === null) continue;
      if (!(pct <= 0.6)) problem = problem ?? 'La comisión por categoría va de 0 a 60%.';
      categoryPcts[key] = pct;
    }
    setError(problem);
    if (problem) return;
    setSaving(true);
    try {
      onSaved(
        await saveOnlinePricingSettings({
          platform_name: name.trim(),
          commission_pct: pcts.commission,
          commission_by_category: categoryPcts,
          fixed_fee: amounts.fee ?? 0,
          shipping_payer: (payer || null) as OnlinePricingSettings['shipping_payer'],
          shipping_cost: amounts.shipping,
          min_profit_pct: pcts.profit as number,
          round_to: Number(roundTo),
        }),
      );
    } catch (err) {
      setError((err instanceof Error && err.message) || 'No se guardó. Intenta de nuevo.');
      setSaving(false);
    }
  };

  const label = (key: string, text: string) => (
    <label htmlFor={`${id}-${key}`} className="mb-1 block text-sm font-medium text-gray-700">{text}</label>
  );

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          {label('name', 'Plataforma')}
          <Input id={`${id}-name`} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Mercado Libre" />
        </div>
        <div>
          {label('commission', 'Comisión (%)')}
          <Input id={`${id}-commission`} inputMode="decimal" value={commission} onChange={(e) => setCommission(e.target.value)} placeholder="15" />
          <p className="mt-1 text-xs text-gray-500">Se cobra sobre lo que paga el cliente, con IVA.</p>
        </div>
        <div>
          {label('profit', 'Ganancia mínima (%)')}
          <Input id={`${id}-profit`} inputMode="decimal" value={profit} onChange={(e) => setProfit(e.target.value)} placeholder="15" />
          <p className="mt-1 text-xs text-gray-500">Lo que queda del precio sin IVA, ya pagado todo.</p>
        </div>
        <div>
          {label('payer', '¿Quién paga el envío?')}
          <select id={`${id}-payer`} value={payer} onChange={(e) => setPayer(e.target.value)} className={field}>
            <option value="">Elige…</option>
            <option value="cliente">El cliente, aparte</option>
            <option value="impag">IMPAG, va dentro del precio</option>
          </select>
        </div>
        {payer === 'impag' && (
          <div>
            {label('shipping', 'Envío por pieza ($)')}
            <Input id={`${id}-shipping`} inputMode="decimal" value={shipping} onChange={(e) => setShipping(e.target.value)} placeholder="250" />
            <p className="mt-1 text-xs text-gray-500">Sin IVA. Lo puedes cambiar en cada producto.</p>
          </div>
        )}
        <div>
          {label('fee', 'Cuota fija por venta ($)')}
          <Input id={`${id}-fee`} inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} placeholder="0" />
        </div>
        <div>
          {label('round', 'Redondear hacia arriba')}
          <select id={`${id}-round`} value={roundTo} onChange={(e) => setRoundTo(e.target.value)} className={field}>
            {[1, 5, 10, 50, 100].map((n) => (
              <option key={n} value={n}>{n === 1 ? 'Al peso' : `De ${n} en ${n} pesos`}</option>
            ))}
          </select>
        </div>
      </div>
      {categories.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-medium text-gray-700">Comisión distinta por categoría</summary>
          <div className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
            {categories.map(([key, text]) => (
              <label key={key} className="flex items-center justify-between gap-3 text-sm text-gray-700">
                <span className="min-w-0 truncate">{text}</span>
                <Input
                  inputMode="decimal"
                  aria-label={`Comisión de ${text} (%)`}
                  value={byCategory[key] ?? ''}
                  onChange={(e) => setByCategory((c) => ({ ...c, [key]: e.target.value }))}
                  placeholder={commission || 'general'}
                  className="w-24 shrink-0"
                />
              </label>
            ))}
          </div>
        </details>
      )}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={saving} className="rounded-lg bg-green-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50">
          {saving ? 'Guardando…' : 'Guardar reglas'}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={saving} className="rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50">
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}
