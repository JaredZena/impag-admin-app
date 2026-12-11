// Read side of «Actividad» (impag-quot routes/audit.py). Viewer only.

import { apiRequest } from './api';

export type Person = { email: string; name: string; events?: number };

export type ErrorGroup = {
  fingerprint: string;
  kind: string;
  message: string;
  count: number;
  people: Person[];
  first_at: string;
  last_at: string;
  last_session_id: string | null;
  last_client_ts: number | null;
  status: number | null;
  endpoint: string | null;
};

export type RequestInfo = {
  id: number;
  at: string;
  method: string;
  path: string;
  query: string | null;
  status: number;
  duration_ms: number | null;
  error_detail: string | null;
  request_body: string | null;
  traceback: string | null;
  actor: string | null;
  ip: string | null;
};

export type ErrorOccurrence = {
  source: 'client' | 'server';
  id: number;
  at: string;
  client_ts: number | null;
  actor: string | null;
  actor_name: string | null;
  kind: string;
  message: string;
  page_url: string | null;
  status: number | null;
  method: string | null;
  endpoint: string | null;
  detail: Record<string, unknown> | null;
  user_agent: string | null;
  replay_session_id: string | null;
  request: RequestInfo | null;
};

export type ChangeRow = {
  id: number;
  at: string;
  actor: string | null;
  actor_name: string | null;
  actor_kind: string;
  table: string;
  row_id: string | null;
  action: string;
  label: string | null;
  changes: Record<string, unknown> | null;
  replay_session_id: string | null;
  request_key: string | null;
};

export type SessionRow = {
  id: string;
  actor: string | null;
  actor_name: string | null;
  started_at: string;
  last_seen_at: string;
  duration_s: number | null;
  first_ts: number | null;
  last_ts: number | null;
  chunk_count: number;
  bytes: number;
  error_count: number;
  first_url: string | null;
  last_url: string | null;
  user_agent: string | null;
  ip: string | null;
};

export type TimelineItem =
  | { type: 'error'; at: string; ts: number | null; kind: string; message: string; status: number | null; endpoint: string | null; fingerprint: string }
  | { type: 'request'; at: string; ts: null; method: string; path: string; status: number; error_detail: string | null; duration_ms: number | null }
  | ({ type: 'change'; ts: null } & ChangeRow);

export type SessionDetail = {
  session: SessionRow;
  chunks: number[];
  expired: boolean;
  timeline: TimelineItem[];
};

const qs = (params: Record<string, string | number | boolean | null | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '' && v !== false) p.set(k, String(v));
  }
  const text = p.toString();
  return text ? `?${text}` : '';
};

export async function fetchCanViewActivity(): Promise<boolean> {
  try {
    const res = await apiRequest('/audit/viewer');
    return Boolean(res?.data?.can_view);
  } catch {
    return false;
  }
}

export const fetchPeople = async (days = 90): Promise<Person[]> =>
  (await apiRequest(`/audit/people${qs({ days })}`)).data;

export const fetchErrorGroups = async (f: { days: number; actor?: string; kind?: string; q?: string }): Promise<ErrorGroup[]> =>
  (await apiRequest(`/audit/errors${qs(f)}`)).data;

export const fetchErrorOccurrences = async (fp: string, f: { days: number; actor?: string }): Promise<ErrorOccurrence[]> =>
  (await apiRequest(`/audit/errors/${encodeURIComponent(fp)}${qs(f)}`)).data;

export async function fetchChanges(f: {
  days: number;
  actor?: string;
  who?: 'people' | 'jobs' | 'all';
  table?: string;
  q?: string;
  before_id?: number | null;
}): Promise<{ rows: ChangeRow[]; next: number | null }> {
  const res = await apiRequest(`/audit/changes${qs({ ...f, limit: 50 })}`);
  return { rows: res.data, next: res.next_before_id ?? null };
}

export const fetchTables = async (days = 90): Promise<{ table: string; count: number }[]> =>
  (await apiRequest(`/audit/tables${qs({ days })}`)).data;

export async function fetchSessions(f: {
  days: number;
  actor?: string;
  errors_only?: boolean;
  before?: string | null;
}): Promise<{ rows: SessionRow[]; next: string | null }> {
  const res = await apiRequest(`/audit/sessions${qs({ ...f, limit: 50 })}`);
  return { rows: res.data, next: res.next_before ?? null };
}

export const fetchSessionDetail = async (id: string): Promise<SessionDetail> =>
  (await apiRequest(`/audit/sessions/${encodeURIComponent(id)}`)).data;

/** One recorded piece: the browser un-gzips it (Content-Encoding). */
export const fetchSessionChunk = async (id: string, seq: number): Promise<unknown[]> =>
  apiRequest(`/audit/sessions/${encodeURIComponent(id)}/chunks/${seq}`);

// ---------------------------------------------------------------- labels

export const TABLE_LABELS: Record<string, string> = {
  product: 'Producto',
  supplier_product: 'Costo de proveedor',
  supplier: 'Proveedor',
  quote: 'Cotización',
  quote_item: 'Partida de cotización',
  task: 'Pendiente',
  task_comment: 'Comentario',
  customer: 'Cliente',
  storefront_new_page: 'Página nueva de la tienda',
  storefront_page_category: 'Colección de página',
  storefront_page_link: 'Liga de página',
  storefront_page_visibility: 'Página visible/oculta',
  pos_sale: 'Venta (punto de venta)',
  pos_sale_item: 'Partida de venta',
  cash_movement: 'Movimiento de caja',
  cash_session: 'Caja',
  stock_movement: 'Movimiento de stock',
  sale: 'Venta',
  followup_contact: 'Seguimiento',
  tool: 'Herramienta',
  tool_movement: 'Movimiento de herramienta',
  app_setting: 'Ajuste',
  apoyo: 'Apoyo de gobierno',
  agro_project: 'Agroproyecto',
  monthly_expense: 'Gasto del mes',
  campaign: 'Campaña',
  product_category: 'Categoría',
  kit: 'Kit',
};

export const tableLabel = (t: string) => TABLE_LABELS[t] || t.replace(/_/g, ' ');

export const KIND_LABELS: Record<string, { text: string; className: string }> = {
  api_error: { text: 'Error al guardar o cargar', className: 'bg-red-100 text-red-800' },
  network_error: { text: 'Sin conexión', className: 'bg-orange-100 text-orange-800' },
  js_error: { text: 'Error de la página', className: 'bg-purple-100 text-purple-800' },
  unhandled_rejection: { text: 'Error de la página', className: 'bg-purple-100 text-purple-800' },
  screen_crash: { text: 'Pantalla rota', className: 'bg-purple-100 text-purple-800' },
  toast: { text: 'Aviso de error', className: 'bg-amber-100 text-amber-800' },
  alert: { text: 'Alerta', className: 'bg-amber-100 text-amber-800' },
  session_expired: { text: 'Sesión expirada', className: 'bg-gray-100 text-gray-700' },
  server_error: { text: 'Error del servidor', className: 'bg-red-200 text-red-900' },
  blocked: { text: 'Bloqueo mostrado', className: 'bg-amber-100 text-amber-800' },
  form_error: { text: 'Error en formulario', className: 'bg-amber-100 text-amber-800' },
};

export const kindLabel = (k: string) => KIND_LABELS[k] || { text: k, className: 'bg-gray-100 text-gray-700' };

export const ACTION_LABELS: Record<string, string> = {
  insert: 'creó',
  update: 'cambió',
  delete: 'borró',
  bulk_update: 'cambió varios',
  bulk_delete: 'borró varios',
};

export function formatWhen(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function formatAgo(iso: string | null): string {
  if (!iso) return '';
  const ms = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(ms)) return '';
  const min = Math.round(ms / 60000);
  if (min < 1) return 'hace un momento';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? 'ayer' : `hace ${d} días`;
}

export function formatDuration(s: number | null): string {
  if (s === null || s === undefined) return '—';
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

export function deviceOf(ua: string | null): string {
  if (!ua) return '';
  const phone = /iPhone|Android.+Mobile/i.test(ua);
  const os = /iPhone|iPad/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'Otro';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : /Firefox\//.test(ua) ? 'Firefox' : '';
  return `${phone ? 'Teléfono ' : ''}${os}${browser ? ` · ${browser}` : ''}`;
}

export function shortPath(url: string | null): string {
  if (!url) return '';
  try {
    const u = new URL(url);
    return `${u.pathname}${u.search}`.slice(0, 80);
  } catch {
    return url.slice(0, 80);
  }
}

export function formatValue(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'number') return v.toLocaleString('es-MX', { maximumFractionDigits: 2 });
  if (typeof v === 'string') {
    if (/^-?\d+(\.\d+)?$/.test(v) && v.length < 16) return Number(v).toLocaleString('es-MX', { maximumFractionDigits: 2 });
    return v.length > 160 ? `${v.slice(0, 160)}…` : v;
  }
  if (typeof v === 'boolean') return v ? 'sí' : 'no';
  try {
    const text = JSON.stringify(v);
    return text.length > 160 ? `${text.slice(0, 160)}…` : text;
  } catch {
    return String(v);
  }
}

export const replayLink = (sessionId: string, ts?: number | null) =>
  `/actividad/sesion/${sessionId}${ts ? `?t=${Math.round(ts)}` : ''}`;

// Column names as the team calls them; anything else shows as stored.
const FIELD_LABELS: Record<string, string> = {
  price: 'precio',
  cost: 'costo',
  default_margin: 'margen',
  name: 'nombre',
  description: 'descripción',
  stock: 'stock',
  unit: 'unidad',
  package_size: 'tamaño del paquete',
  iva: 'IVA',
  is_active: 'activo',
  archived_at: 'archivado',
  online_sale: 'venta en línea',
  specifications: 'especificaciones',
  category_id: 'categoría',
  category_slug: 'colección',
  hidden: 'oculta',
  note: 'nota',
  notes: 'notas',
  status: 'estado',
  total: 'total',
  subtotal: 'subtotal',
  customer_name: 'cliente',
  customer_phone: 'teléfono',
  next_action: 'siguiente paso',
  next_action_due: 'fecha del siguiente paso',
  quantity: 'cantidad',
  unit_price: 'precio unitario',
  title: 'título',
  due_date: 'fecha límite',
  assigned_to: 'asignado a',
  product_id: 'producto',
  supplier_id: 'proveedor',
  storefront_title: 'título en la tienda',
  storefront_description: 'descripción en la tienda',
};

export const fieldLabel = (f: string) => FIELD_LABELS[f] || f.replace(/_/g, ' ');
