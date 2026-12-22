// «Videos» (GET /guias/videos, impag-quot routes/guias.py): every reel in
// impag-videos' registry, with or without a guide — status, FB/IG/YouTube post
// times, FB views and follows, its guide, the profit audit and notes. Posted by
// impag-videos tools/videos_sheet.py; it replaced the «IMPAG Reels» Google Sheet
// on 2026-12-22.

import { apiRequest } from './api';
import { fold, matchesWords, parseFbAt } from './guias';

export interface VideoGuide {
  title: string;
  price: number | null;
  buy_url: string | null;
}

export interface VideoRow {
  n: number | null;
  title: string;
  folder: string | null;
  status: string | null;
  /** «YYYY-MM-DD HH:MM», Mexico City. */
  fb_at: string | null;
  ig_at: string | null;
  yt_at: string | null;
  yt_url: string | null;
  page_url: string | null;
  /** Only when the guide is on sale on this video's page. */
  guide: VideoGuide | null;
  /** «A la venta», «Escrita, falta tu revisión», «Sin guía»… */
  guide_status: string | null;
  /** Its card on /guias, when the guide is posted there. */
  guide_key: string | null;
  views: number | null;
  follows: number | null;
  /** Day of the Business Suite scrape the views come from. */
  data_at: string | null;
  rentabilidad: string | null;
  notes: string | null;
  cover_url: string | null;
}

export interface VideosData {
  synced_at: string | null;
  videos: VideoRow[];
}

export async function fetchVideos(): Promise<VideosData> {
  const res = (await apiRequest('/guias/videos')) as { data?: VideosData };
  const data = res?.data;
  return {
    synced_at: data?.synced_at ?? null,
    videos: Array.isArray(data?.videos) ? data!.videos : [],
  };
}

export type VideoGroup = 'por_salir' | 'publicado' | 'sin_publicar' | 'descartado';

const DROPPED = /descartad|cancelad|no se subi|reemplazad/i;
const PUBLISHED = /publicad/i;
const SCHEDULED = /programad/i;

/** First post time across the networks (they usually match). */
export function firstPost(v: Pick<VideoRow, 'fb_at' | 'ig_at' | 'yt_at'>): Date | null {
  const ds = [v.fb_at, v.ig_at, v.yt_at].map(parseFbAt).filter((d): d is Date => !!d);
  return ds.length ? new Date(Math.min(...ds.map((d) => d.getTime()))) : null;
}

/** Where the video stands now; a «Programado» whose time has passed is already out. */
export function videoGroup(v: VideoRow, now: Date = new Date()): VideoGroup {
  const s = v.status ?? '';
  if (DROPPED.test(s)) return 'descartado';
  const d = firstPost(v);
  if (PUBLISHED.test(s) || (d && d <= now)) return 'publicado';
  if (d || SCHEDULED.test(s)) return 'por_salir';
  return 'sin_publicar';
}

export function statusLabel(v: VideoRow, now: Date = new Date()): string {
  const g = videoGroup(v, now);
  if (g === 'publicado') return 'Publicado';
  if (g === 'por_salir') return 'Programado';
  const s = (v.status ?? '').trim();
  return s ? s[0].toUpperCase() + s.slice(1) : 'Sin estado';
}

export type VideoFilter = 'todos' | VideoGroup | 'guia_venta';

export const VIDEO_FILTERS: { key: VideoFilter; label: string }[] = [
  { key: 'todos', label: 'Todos' },
  { key: 'por_salir', label: 'Por salir' },
  { key: 'publicado', label: 'Publicados' },
  { key: 'sin_publicar', label: 'Sin publicar' },
  { key: 'descartado', label: 'Descartados' },
  { key: 'guia_venta', label: 'Guía a la venta' },
];

export const isVideoFilter = (s: string | null | undefined): s is VideoFilter =>
  VIDEO_FILTERS.some((f) => f.key === s);

export function matchesVideoFilter(v: VideoRow, f: VideoFilter, now: Date = new Date()): boolean {
  if (f === 'todos') return true;
  if (f === 'guia_venta') return !!v.guide;
  return videoGroup(v, now) === f;
}

export function videoText(v: VideoRow): string {
  return fold(
    [v.title, v.folder ?? '', v.status ?? '', v.guide?.title ?? '', v.guide_status ?? '', v.notes ?? '', v.page_url ?? ''].join(' '),
  );
}

export const matchesVideoQuery = (v: VideoRow, query: string) => matchesWords(videoText(v), query);

export type VideoOrder = 'recomendado' | 'fecha_nueva' | 'fecha_vieja' | 'vistas' | 'seguidores' | 'nombre';

export const VIDEO_ORDERS: { key: VideoOrder; label: string }[] = [
  { key: 'recomendado', label: 'Por salir primero' },
  { key: 'fecha_nueva', label: 'Fecha: más nueva' },
  { key: 'fecha_vieja', label: 'Fecha: más vieja' },
  { key: 'vistas', label: 'Más vistas FB' },
  { key: 'seguidores', label: 'Más seguidores ganados' },
  { key: 'nombre', label: 'Nombre (A–Z)' },
];

export const isVideoOrder = (s: string | null | undefined): s is VideoOrder => VIDEO_ORDERS.some((o) => o.key === s);

/** Missing values go last in either direction. */
const byNullable = (a: number | null, b: number | null, dir: 1 | -1) =>
  a === b ? 0 : a === null ? 1 : b === null ? -1 : (a - b) * dir;

const titleKey = (t: string) => t.replace(/^[^\p{L}\p{N}]+/u, '');
const byTitle = (a: VideoRow, b: VideoRow) =>
  titleKey(a.title).localeCompare(titleKey(b.title), 'es', { sensitivity: 'base', numeric: true });

/**
 * «recomendado»: what goes out next first (soonest first), then what is out (newest first), then
 * the unpublished, then the dropped. Every other order breaks its ties with that one.
 */
export function sortVideos(rows: readonly VideoRow[], now: Date = new Date(), order: VideoOrder = 'recomendado'): VideoRow[] {
  const rank: Record<VideoGroup, number> = { por_salir: 0, publicado: 1, sin_publicar: 2, descartado: 3 };
  const base = rows
    .map((v) => ({ v, g: videoGroup(v, now), d: firstPost(v)?.getTime() ?? null }))
    .sort((a, b) => {
      const r = rank[a.g] - rank[b.g];
      if (r) return r;
      const t = byNullable(a.d, b.d, a.g === 'por_salir' ? 1 : -1);
      return t || byTitle(a.v, b.v);
    });
  type X = (typeof base)[number];
  const cmp: Record<VideoOrder, ((a: X, b: X) => number) | null> = {
    recomendado: null,
    fecha_nueva: (a, b) => byNullable(a.d, b.d, -1),
    fecha_vieja: (a, b) => byNullable(a.d, b.d, 1),
    vistas: (a, b) => byNullable(a.v.views, b.v.views, -1),
    seguidores: (a, b) => byNullable(a.v.follows, b.v.follows, -1),
    nombre: (a, b) => byTitle(a.v, b.v),
  };
  const c = cmp[order];
  return (c ? base.sort(c) : base).map(({ v }) => v);
}

export function totals(rows: readonly VideoRow[]): { videos: number; views: number; follows: number } {
  return rows.reduce(
    (t, v) => ({ videos: t.videos + 1, views: t.views + (v.views ?? 0), follows: t.follows + (v.follows ?? 0) }),
    { videos: 0, views: 0, follows: 0 },
  );
}

export const formatCount = (n: number) => n.toLocaleString('es-MX');

const CSV_COLS: [string, (v: VideoRow, now: Date) => string | number | null][] = [
  ['Video', (v) => v.title],
  ['Estado', (v, now) => statusLabel(v, now)],
  ['Publicado FB (IMPAG)', (v) => v.fb_at],
  ['Publicado IG (impagtech)', (v) => v.ig_at],
  ['Publicado YouTube', (v) => v.yt_at],
  ['Link YouTube', (v) => v.yt_url],
  ['Página del video', (v) => v.page_url],
  ['Guía', (v) => v.guide?.title ?? null],
  ['Precio (MXN)', (v) => v.guide?.price ?? null],
  ['Link para comprar la guía', (v) => v.guide?.buy_url ?? null],
  ['Estado de la guía', (v) => v.guide_status],
  ['Vistas FB', (v) => v.views],
  ['Seguidores ganados FB', (v) => v.follows],
  ['Datos al', (v) => v.data_at],
  ['Carpeta', (v) => (v.folder ? `episodes/${v.folder}` : null)],
  ['Rentabilidad (auditoría)', (v) => v.rentabilidad],
  ['Notas', (v) => v.notes],
];

const cell = (x: string | number | null) => {
  const s = x === null || x === undefined ? '' : String(x);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** The rows as a CSV that Excel opens with accents intact (BOM + CRLF). */
export function videosCsv(rows: readonly VideoRow[], now: Date = new Date()): string {
  const lines = [CSV_COLS.map(([h]) => cell(h)).join(',')];
  for (const v of rows) lines.push(CSV_COLS.map(([, f]) => cell(f(v, now))).join(','));
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}
