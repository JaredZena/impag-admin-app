// Mirror of routes/online_prices.py in impag-quot: the e-commerce price of
// every product with a cost. The backend does all the math on every read
// (services/online_pricing.py); nothing here recalculates a price.

import { apiRequest } from '@/utils/api';
import { convertToCSV } from '@/utils/csvExport';
import { formatCurrency } from '@/utils/currencyUtils';

export type AlertKind = 'below_cost' | 'units' | 'below_margin';
export type PriceStatus = 'ok' | 'manual' | 'setup' | 'shipping' | 'units' | 'impossible' | 'excluded';

export interface OnlinePricingSettings {
  platform_name: string;
  commission_pct: number | null; // 0.15 = 15%
  commission_by_category: Record<string, number>;
  fixed_fee: number;
  shipping_payer: 'cliente' | 'impag' | null;
  shipping_cost: number | null;
  min_profit_pct: number;
  round_to: number;
}

/** One product's exceptions; a missing field keeps the general rule. */
export interface ProductRule {
  excluded?: boolean;
  commission_pct?: number;
  profit_pct?: number;
  shipping_cost?: number;
  public_price?: number;
  supplier_product_id?: number;
  confirmed_cost?: number;
  note?: string;
}

export interface OnlinePriceItem {
  id: number;
  name: string;
  sku: string;
  unit: string;
  category_id: number | null;
  category: string | null;
  iva: boolean;
  cost: number;
  cost_supplier: string;
  cost_currency: string;
  suppliers: { id: number; supplier: string; cost: number }[];
  sale_price: number | null;
  sale_floor: number | null;
  alert: AlertKind | null;
  commission_pct: number | null;
  min_profit_pct: number;
  rule: ProductRule | null;
  public_price: number | null; // con IVA
  price: number | null; // sin IVA
  commission_amount: number | null;
  shipping_amount: number | null;
  fee_amount: number | null;
  profit: number | null;
  profit_pct: number | null;
  suggested_public_price: number | null;
  status: PriceStatus;
  thin: boolean;
}

export type AlertCounts = Record<AlertKind | 'thin', number>;

export interface OnlinePrices {
  settings: OnlinePricingSettings;
  missing: ('commission' | 'shipping_payer')[];
  items: OnlinePriceItem[];
  without_cost: number;
  usd_mxn: number | null;
  alerts: AlertCounts;
  updated: { updated_at: string | null; updated_by: string | null };
}

export interface OneOnlinePrice {
  item: OnlinePriceItem | null;
  settings: OnlinePricingSettings;
  missing: OnlinePrices['missing'];
}

const body = (method: string, data: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(data),
});

export const getOnlinePrices = async (): Promise<OnlinePrices> => (await apiRequest('/online-prices')).data;
export const getPriceAlerts = async (): Promise<AlertCounts> => (await apiRequest('/online-prices/alerts')).data;
export const saveOnlinePricingSettings = async (patch: Partial<OnlinePricingSettings>): Promise<OnlinePrices> =>
  (await apiRequest('/online-prices/settings', body('PUT', patch))).data;
export const getOnlinePrice = async (id: number): Promise<OneOnlinePrice> =>
  (await apiRequest(`/online-prices/products/${id}`)).data;
export const saveProductRule = async (id: number, rule: ProductRule): Promise<OneOnlinePrice> =>
  (await apiRequest(`/online-prices/products/${id}`, body('PUT', rule))).data;

// ── What people type ────────────────────────────────────────────────────────

/** "$1,234.50" → 1234.5; "" → null; anything else → NaN. */
export const parseMoney = (text: string): number | null => {
  const clean = text.replace(/[$\s]/g, '').replace(/,(?=\d{3}(\D|$))/g, '').replace(',', '.');
  if (!clean) return null;
  return /^\d*\.?\d+$|^\d+\.$/.test(clean) ? Number(clean) : NaN;
};

/** "15", "15%" or "15,5" → 0.15 / 0.155; "" → null; anything else → NaN. */
export const parsePct = (text: string): number | null => {
  const n = parseMoney(text.replace('%', ''));
  return n === null ? null : Number((n / 100).toFixed(6));
};

export const pctText = (fraction: number | null | undefined): string =>
  fraction == null ? '' : String(Number((fraction * 100).toFixed(2)));

// ── List ────────────────────────────────────────────────────────────────────

export type PriceFilter = 'all' | AlertKind | 'thin' | 'rule' | 'excluded';
export type PriceSort = 'name' | 'profit' | 'price_desc' | 'price_asc';

export const FILTERS: { key: PriceFilter; label: string }[] = [
  { key: 'all', label: 'Todos' },
  { key: 'below_cost', label: 'Venta abajo del costo' },
  { key: 'units', label: 'Revisar unidad' },
  { key: 'below_margin', label: 'Venta con margen bajo' },
  { key: 'thin', label: 'En línea con poca ganancia' },
  { key: 'rule', label: 'Con ajuste propio' },
  { key: 'excluded', label: 'No se venden en línea' },
];

export const matchesFilter = (item: OnlinePriceItem, filter: PriceFilter): boolean => {
  if (filter === 'all') return true;
  if (filter === 'thin') return item.thin;
  if (filter === 'rule') return item.rule !== null;
  if (filter === 'excluded') return item.status === 'excluded';
  return item.alert === filter;
};

const normalize = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
// "bombas" finds "bomba" and "aspersores" finds "aspersor".
const stem = (word: string): string => (word.length > 3 ? word.replace(/(?<=[^aeiou])es$|s$/, '') : word);

/** Every word, in any order, in the name, SKU, category or supplier. */
export const matchesSearch = (item: OnlinePriceItem, query: string): boolean => {
  const words = normalize(query).split(/[\s,;]+/).filter(Boolean).map(stem);
  if (!words.length) return true;
  const text = normalize([item.id, item.name, item.sku, item.category ?? '', item.cost_supplier].join(' '));
  return words.every((w) => text.includes(w));
};

export const sortItems = (items: OnlinePriceItem[], sort: PriceSort): OnlinePriceItem[] => {
  if (sort === 'name') return items;
  // Products with no price go last whichever way it sorts.
  const by = (get: (i: OnlinePriceItem) => number | null, sign: 1 | -1) => (a: OnlinePriceItem, b: OnlinePriceItem) => {
    const [x, y] = [get(a), get(b)];
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return (x - y) * sign;
  };
  if (sort === 'profit') return [...items].sort(by((i) => i.profit_pct, 1));
  return [...items].sort(by((i) => i.public_price, sort === 'price_asc' ? 1 : -1));
};

export const STATUS_TEXT: Record<PriceStatus, string> = {
  ok: 'Automático',
  manual: 'Precio escrito a mano',
  setup: 'Faltan las reglas de la plataforma',
  shipping: 'Falta el costo de envío',
  units: 'Sin precio: revisa la unidad',
  impossible: 'La comisión y la ganancia se comen todo el precio',
  excluded: 'No se vende en línea',
};

export const alertText = (item: OnlinePriceItem): string | null => {
  if (item.alert === 'below_cost')
    return `El precio de venta (${formatCurrency(item.sale_price)}) está abajo del costo (${formatCurrency(item.cost)}).`;
  if (item.alert === 'below_margin')
    return `El precio de venta (${formatCurrency(item.sale_price)}) deja menos de su margen: el mínimo es ${formatCurrency(item.sale_floor)}.`;
  if (item.alert === 'units') {
    const max = item.suppliers.length ? item.suppliers[item.suppliers.length - 1].cost : item.cost;
    return !item.rule?.supplier_product_id && max > item.cost * 3
      ? `Sus proveedores cobran muy distinto (${formatCurrency(item.cost)} contra ${formatCurrency(max)}). Puede ser metro contra rollo, o un costo puesto de relleno.`
      : `El precio de venta (${formatCurrency(item.sale_price)}) es mucho menor que el costo (${formatCurrency(item.cost)}). Puede estar en dólares, o ser pieza contra caja.`;
  }
  return null;
};

const CSV_COLUMNS = [
  ['id', 'ID'], ['sku', 'SKU'], ['name', 'Producto'], ['category', 'Categoría'], ['unit', 'Unidad'],
  ['cost_supplier', 'Proveedor'], ['cost', 'Costo sin IVA (MXN)'], ['sale_price', 'Precio de venta sin IVA'],
  ['public_price', 'Precio en línea con IVA'], ['price', 'Precio en línea sin IVA'],
  ['commission_amount', 'Comisión'], ['shipping_amount', 'Envío'], ['fee_amount', 'Cuota fija'],
  ['profit', 'Ganancia'], ['profit_percent', 'Ganancia %'], ['status_text', 'Estado'], ['alert_text', 'Aviso'],
].map(([key, label]) => ({ key, label }));

export const toCsv = (items: OnlinePriceItem[]): string =>
  convertToCSV(
    items.map((i) => ({
      ...i,
      profit_percent: i.profit_pct === null ? null : Number((i.profit_pct * 100).toFixed(1)),
      status_text: STATUS_TEXT[i.status],
      alert_text: alertText(i),
    })),
    CSV_COLUMNS,
    CSV_COLUMNS.map((c) => c.key),
  );
