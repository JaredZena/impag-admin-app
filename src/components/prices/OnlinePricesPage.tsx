// «Precios en línea»: the price of every product on an outside platform,
// calculated by the backend from its live cost, plus the sale prices that sit
// under their cost.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Download, Settings2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import LoadError from '@/components/ui/LoadError';
import LoadingSpinner from '@/components/ui/LoadingSpinner';
import { downloadCSV } from '@/utils/csvExport';
import { formatCurrency } from '@/utils/currencyUtils';
import { alertText, FILTERS, getOnlinePrices, matchesFilter, matchesSearch, pctText, sortItems, toCsv, type OnlinePriceItem, type OnlinePrices, type PriceFilter, type PriceSort } from '@/utils/onlinePrices';
import PriceBreakdown from './PriceBreakdown';
import PricingSettingsForm from './PricingSettingsForm';
import ProductRuleDialog from './ProductRuleDialog';

const PAGE = 100;

export default function OnlinePricesPage() {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<OnlinePrices | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState<PriceSort>('name');
  const [limit, setLimit] = useState(PAGE);
  const [editingRules, setEditingRules] = useState(false);
  const [editing, setEditing] = useState<OnlinePriceItem | null>(null);
  const filter = FILTERS.find((f) => f.key === params.get('ver'))?.key ?? 'all';

  // A slow load that comes back after a save must not put the old numbers back.
  const turn = useRef(0);
  const load = useCallback(() => {
    const mine = ++turn.current;
    setError(null);
    getOnlinePrices()
      .then((next) => mine === turn.current && setData(next))
      .catch((err: unknown) => mine === turn.current && setError((err instanceof Error && err.message) || 'No se pudieron cargar los precios.'));
  }, []);
  useEffect(load, [load]);
  useEffect(() => setLimit(PAGE), [query, category, filter, sort]);

  const items = useMemo(() => data?.items ?? [], [data]);
  const categories = useMemo(() => {
    const map = new Map<number, string>();
    items.forEach((i) => i.category_id !== null && i.category && map.set(i.category_id, i.category));
    return [...map].sort((a, b) => a[1].localeCompare(b[1], 'es'));
  }, [items]);
  const searched = useMemo(
    () => items.filter((i) => (!category || String(i.category_id) === category) && matchesSearch(i, query)),
    [items, category, query],
  );
  const visible = useMemo(() => sortItems(searched.filter((i) => matchesFilter(i, filter)), sort), [searched, filter, sort]);

  const setFilter = (key: PriceFilter) => setParams(key === 'all' ? {} : { ver: key }, { replace: true });
  const replaceItem = (next: OnlinePriceItem) => {
    turn.current++;
    setData((d) => d && { ...d, items: d.items.map((i) => (i.id === next.id ? next : i)) });
  };

  if (error && !data) return <div className="mx-auto max-w-6xl p-4 md:p-6"><LoadError message={error} onRetry={load} /></div>;
  if (!data) return <LoadingSpinner text="Calculando precios…" />;

  const { settings: s, missing } = data;
  const showForm = missing.length > 0 || editingRules;

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Precios en línea</h1>
          <p className="mt-1 max-w-2xl text-sm text-gray-600">
            El precio de cada producto en {s.platform_name}, calculado con su costo de hoy. No cambia los precios de venta ni los de la tienda.
          </p>
        </div>
        <button
          type="button"
          disabled={!visible.length}
          onClick={() => downloadCSV(toCsv(visible), `precios-en-linea-${new Date().toLocaleDateString('en-CA')}.csv`)}
          className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
        >
          <Download size={16} /> Descargar {visible.length} en Excel (CSV)
        </button>
      </div>

      <Card className="rounded-xl border-0 p-4 shadow-sm">
        {showForm ? (
          <>
            {missing.length > 0 && (
              <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                Para calcular los precios falta {missing.map((m) => (m === 'commission' ? 'la comisión' : 'quién paga el envío')).join(' y ')}.
              </p>
            )}
            <PricingSettingsForm
              key={data.updated.updated_at ?? 'nuevo'}
              settings={s}
              categories={categories}
              onSaved={(next) => {
                turn.current++;
                setData(next);
                setEditingRules(false);
              }}
              onCancel={missing.length ? undefined : () => setEditingRules(false)}
            />
          </>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-gray-700">
              <b>{s.platform_name}</b>: comisión {pctText(s.commission_pct)}%
              {Object.keys(s.commission_by_category).length > 0 && ' (distinta en algunas categorías)'}, ganancia mínima {pctText(s.min_profit_pct)}%, el envío lo paga{' '}
              {s.shipping_payer === 'impag' ? `IMPAG${s.shipping_cost == null ? '' : ` (${formatCurrency(s.shipping_cost)})`}` : 'el cliente'}
              {s.fixed_fee > 0 && `, cuota ${formatCurrency(s.fixed_fee)}`}.
            </p>
            <button type="button" onClick={() => setEditingRules(true)} className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
              <Settings2 size={16} /> Cambiar reglas
            </button>
          </div>
        )}
      </Card>

      <Card className="rounded-xl border-0 p-3 shadow-sm sm:p-4">
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar producto, SKU o proveedor…" aria-label="Buscar producto" className="sm:flex-1" />
          <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Categoría" className="h-9 rounded-md border border-gray-300 bg-white px-3 text-sm">
            <option value="">Todas las categorías</option>
            {categories.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value as PriceSort)} aria-label="Ordenar" className="h-9 rounded-md border border-gray-300 bg-white px-3 text-sm">
            <option value="name">Por nombre</option>
            <option value="profit">Menor ganancia primero</option>
            <option value="price_desc">Más caros primero</option>
            <option value="price_asc">Más baratos primero</option>
          </select>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={filter === f.key}
              onClick={() => setFilter(f.key)}
              className={`rounded-full px-3 py-1 text-sm ${filter === f.key ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
            >
              {f.label} <span className="tabular-nums opacity-80">{searched.filter((i) => matchesFilter(i, f.key)).length}</span>
            </button>
          ))}
        </div>
      </Card>

      {visible.length === 0 ? (
        <p className="py-12 text-center text-gray-500">
          {items.length === 0 ? 'Ningún producto tiene costo de proveedor todavía.' : 'Ningún producto coincide.'}
        </p>
      ) : (
        <Card className="divide-y divide-gray-100 overflow-hidden rounded-xl border-0 shadow-sm">
          {visible.slice(0, limit).map((i) => (
            <div key={i.id} data-testid="price-row" className="grid grid-cols-2 items-start gap-x-4 gap-y-2 px-3 py-3 sm:grid-cols-[minmax(0,1fr)_9rem_14rem_5rem] sm:px-4">
              <div className="col-span-2 min-w-0 sm:col-span-1">
                <Link to={`/product-admin/${i.id}`} className="break-words text-sm font-medium text-gray-900 hover:underline">{i.name}</Link>
                <p className="text-xs text-gray-500">{i.category ?? 'Sin categoría'} · {i.unit.toLowerCase()}</p>
                {alertText(i) && <p className="mt-1 text-xs font-medium text-amber-800">{alertText(i)}</p>}
                {i.rule?.note && <p className="mt-1 text-xs text-gray-500">Nota: {i.rule.note}</p>}
              </div>
              <div className="text-sm tabular-nums">
                <p className="text-xs text-gray-500">Costo sin IVA</p>
                <p className="text-gray-900">{formatCurrency(i.cost)}</p>
                <p className="truncate text-xs text-gray-500" title={i.cost_supplier}>{i.cost_supplier}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Precio en línea</p>
                <PriceBreakdown item={i} />
              </div>
              <button type="button" onClick={() => setEditing(i)} aria-label={`Ajustar ${i.name}`} className="col-span-2 justify-self-start rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 sm:col-span-1 sm:justify-self-end">
                Ajustar
              </button>
            </div>
          ))}
        </Card>
      )}
      {visible.length > limit && (
        <button type="button" onClick={() => setLimit((n) => n + PAGE)} className="mx-auto block rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50">
          Mostrar más ({visible.length - limit})
        </button>
      )}
      <p className="text-xs text-gray-500">
        {data.without_cost} productos activos no salen aquí porque no tienen costo de proveedor.
        {data.usd_mxn !== null && ` Los costos en dólares se pasan a pesos a ${formatCurrency(data.usd_mxn)}.`}
      </p>

      {editing && <ProductRuleDialog item={editing} settings={s} onSaved={replaceItem} onClose={() => setEditing(null)} />}
    </div>
  );
}
