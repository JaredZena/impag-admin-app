// «Guías de video» (GET /guias, impag-quot routes/guias.py): the build guides of
// the «Felicidades, construiste» reels, posted from impag-videos
// (tools/guias_admin.py) as soon as each guide is written, before its reel goes out.

import { apiRequest } from './api';

export interface GuiaFile {
  kind: string;
  label: string;
  pages: number | null;
  bytes: number | null;
  url: string;
  download_url: string;
}

export interface GuiaVideo {
  title: string;
  folder: string | null;
  /** The videos sheet's estado: Programado, Publicado, En construcción… */
  status: string | null;
  /** Facebook post time, «YYYY-MM-DD HH:MM» (Mexico City). */
  fb_at: string | null;
  page_url: string | null;
}

export type GuiaStatus = 'a_la_venta' | 'en_revision';

export interface Guia {
  key: string;
  title: string;
  subtitle: string | null;
  bullets: string[];
  status: GuiaStatus;
  price: number | null;
  pages: number | null;
  buy_url: string | null;
  page_url: string | null;
  videos: GuiaVideo[];
  files: GuiaFile[];
  cover_url: string | null;
  video_url: string | null;
  first_seen: string | null;
  updated_at: string | null;
}

export interface GuiasData {
  synced_at: string | null;
  link_seconds: number;
  guides: Guia[];
}

export async function fetchGuias(): Promise<GuiasData> {
  const res = (await apiRequest('/guias')) as { data?: GuiasData };
  const data = res?.data;
  return {
    synced_at: data?.synced_at ?? null,
    link_seconds: data?.link_seconds ?? 0,
    guides: Array.isArray(data?.guides) ? data!.guides : [],
  };
}

/** «2026-12-14 14:00» as a local Date; null when missing or malformed. */
export function parseFbAt(s: string | null | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?/.exec(s ?? '');
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0);
  return Number.isNaN(d.getTime()) ? null : d;
}

export type ReelState = 'por_salir' | 'publicado' | 'sin_fecha';

export interface ReelTiming {
  state: ReelState;
  date: Date | null;
  video: GuiaVideo | null;
}

const PUBLISHED = /publicad/i;

/** When the guide's reel goes out: the next scheduled one, else the last one posted. */
export function reelTiming(g: Pick<Guia, 'videos'>, now: Date = new Date()): ReelTiming {
  const dated = g.videos.map((v) => ({ v, d: parseFbAt(v.fb_at) }));
  const upcoming = dated
    .filter(({ v, d }) => (d ? d > now : !PUBLISHED.test(v.status ?? '') && !!v.status))
    .sort((a, b) => (a.d?.getTime() ?? Infinity) - (b.d?.getTime() ?? Infinity));
  if (upcoming.length) return { state: 'por_salir', date: upcoming[0].d, video: upcoming[0].v };
  const past = dated
    .filter(({ v, d }) => (d ? d <= now : PUBLISHED.test(v.status ?? '')))
    .sort((a, b) => (b.d?.getTime() ?? 0) - (a.d?.getTime() ?? 0));
  if (past.length) return { state: 'publicado', date: past[0].d, video: past[0].v };
  return { state: 'sin_fecha', date: null, video: g.videos[0] ?? null };
}

export type GuiaFilter = 'todas' | 'por_salir' | 'publicadas' | 'a_la_venta' | 'en_revision';

export const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/** Plural and gender endings off, so «gallinas» finds «gallinero» and «cerdo» finds «cerdos». */
export const stem = (w: string) => {
  let s = w.length > 4 ? w.replace(/(es|s)$/, '') : w;
  if (s.length > 4) s = s.replace(/[aeo]$/, '');
  return s;
};

// What people say vs. what the guides say.
const SYNONYMS: Record<string, string> = {
  puerc: 'cerd',
  cochin: 'cerd',
  marran: 'cerd',
  chanch: 'cerd',
  pav: 'guajolot',
  cocon: 'guajolot',
  chiv: 'cabr',
  borreg: 'cabr',
  pescad: 'tanque',
  pez: 'tanque',
  pec: 'tanque',
  tilapi: 'mojarr',
  vac: 'becerr',
  ganad: 'becerr',
  becerr: 'becerr',
  luz: 'solar',
  panel: 'solar',
  electricidad: 'solar',
  gas: 'biodigestor',
  silo: 'ensilad',
  huev: 'gallin',
  lombriz: 'compost',
  abon: 'compost',
};

export function guideText(g: Guia): string {
  return fold(
    [g.title, g.subtitle ?? '', ...g.bullets, ...g.videos.map((v) => `${v.title} ${v.folder ?? ''}`), g.key].join(' '),
  );
}

export function matchesQuery(g: Guia, query: string): boolean {
  return matchesWords(guideText(g), query);
}

/** Every word of the query is in the (folded) text: as typed, without its plural/gender ending, or as a synonym. */
export function matchesWords(text: string, query: string): boolean {
  const words = fold(query).split(/[^a-z0-9ñ]+/).filter(Boolean);
  if (!words.length) return true;
  return words.every((w) => {
    const s = stem(w);
    return text.includes(w) || text.includes(s) || (SYNONYMS[s] !== undefined && text.includes(SYNONYMS[s]));
  });
}

export function matchesFilter(g: Guia, filter: GuiaFilter, now: Date = new Date()): boolean {
  switch (filter) {
    case 'por_salir':
      return reelTiming(g, now).state === 'por_salir';
    case 'publicadas':
      return reelTiming(g, now).state === 'publicado';
    case 'a_la_venta':
      return g.status === 'a_la_venta';
    case 'en_revision':
      return g.status === 'en_revision';
    default:
      return true;
  }
}

export type GuiaOrder =
  | 'recomendado'
  | 'recientes'
  | 'video_nuevo'
  | 'video_viejo'
  | 'nombre'
  | 'precio_asc'
  | 'precio_desc';

export const ORDERS: { key: GuiaOrder; label: string }[] = [
  { key: 'recomendado', label: 'Video por salir primero' },
  { key: 'recientes', label: 'Recién agregadas' },
  { key: 'video_nuevo', label: 'Fecha del video: más nueva' },
  { key: 'video_viejo', label: 'Fecha del video: más vieja' },
  { key: 'nombre', label: 'Nombre (A–Z)' },
  { key: 'precio_asc', label: 'Precio: menor a mayor' },
  { key: 'precio_desc', label: 'Precio: mayor a menor' },
];

export const isGuiaOrder = (s: string | null | undefined): s is GuiaOrder => ORDERS.some((o) => o.key === s);

const time = (s: string | null) => {
  const t = s ? new Date(s).getTime() : NaN;
  return Number.isNaN(t) ? null : t;
};

/** Missing values go last in either direction. */
const byNullable = (a: number | null, b: number | null, dir: 1 | -1) =>
  a === b ? 0 : a === null ? 1 : b === null ? -1 : (a - b) * dir;

// A draft's proposed price is not one a customer can pay yet: drafts sort last by price.
const salePrice = (g: Guia) => (g.status === 'a_la_venta' ? g.price : null);

const titleKey = (t: string) => t.replace(/^[^\p{L}\p{N}]+/u, '');

/**
 * «recomendado»: reels about to go out first (soonest first), then the rest, newest reel first.
 * Every other order breaks its ties with that one.
 */
export function sortGuias(guides: readonly Guia[], now: Date = new Date(), order: GuiaOrder = 'recomendado'): Guia[] {
  const rank = (t: ReelTiming) => (t.state === 'por_salir' ? 0 : t.state === 'publicado' ? 1 : 2);
  const base = [...guides]
    .map((g) => ({ g, t: reelTiming(g, now) }))
    .sort((a, b) => {
      const r = rank(a.t) - rank(b.t);
      if (r) return r;
      const ad = a.t.date?.getTime() ?? null;
      const bd = b.t.date?.getTime() ?? null;
      if (ad !== bd) {
        if (ad === null) return 1;
        if (bd === null) return -1;
        return a.t.state === 'por_salir' ? ad - bd : bd - ad;
      }
      return a.g.title.localeCompare(b.g.title, 'es');
    });
  const reel = (x: (typeof base)[number]) => x.t.date?.getTime() ?? null;
  const cmp: Record<GuiaOrder, ((a: (typeof base)[number], b: (typeof base)[number]) => number) | null> = {
    recomendado: null,
    // Guides posted before the admin existed have no first_seen: newest reel first among them.
    recientes: (a, b) =>
      byNullable(time(a.g.first_seen), time(b.g.first_seen), -1) || byNullable(reel(a), reel(b), -1),
    video_nuevo: (a, b) => byNullable(reel(a), reel(b), -1),
    video_viejo: (a, b) => byNullable(reel(a), reel(b), 1),
    nombre: (a, b) =>
      titleKey(a.g.title).localeCompare(titleKey(b.g.title), 'es', { sensitivity: 'base', numeric: true }),
    precio_asc: (a, b) => byNullable(salePrice(a.g), salePrice(b.g), 1),
    precio_desc: (a, b) => byNullable(salePrice(a.g), salePrice(b.g), -1),
  };
  const c = cmp[order] ?? null;
  return (c ? base.sort(c) : base).map(({ g }) => g);
}

const DAY = 24 * 3600 * 1000;

/** «Nueva» for a week after it was first posted, «Actualizada» for 3 days after a new PDF. */
export function freshness(g: Pick<Guia, 'first_seen' | 'updated_at'>, now: Date = new Date()): 'nueva' | 'actualizada' | null {
  const first = g.first_seen ? new Date(g.first_seen).getTime() : NaN;
  const upd = g.updated_at ? new Date(g.updated_at).getTime() : NaN;
  if (!Number.isNaN(first) && now.getTime() - first < 7 * DAY) return 'nueva';
  if (!Number.isNaN(upd) && now.getTime() - upd < 3 * DAY && upd !== first) return 'actualizada';
  return null;
}

const DAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export function formatWhen(d: Date, now: Date = new Date(), withTime = true): string {
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((startOf(d) - startOf(now)) / DAY);
  const h = d.getHours();
  const time = withTime ? `, ${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}` : '';
  const day = diff === 0 ? 'hoy' : diff === 1 ? 'mañana' : diff === -1 ? 'ayer' : `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  const year = d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : '';
  return `${day}${year}${time}`;
}

/** Sentence for the card: when the reel goes out. */
export function reelLine(t: ReelTiming, now: Date = new Date()): string {
  if (t.state === 'por_salir') {
    return t.date ? `El video sale ${formatWhen(t.date, now)}` : `Video: ${t.video?.status?.toLowerCase() ?? 'por salir'}`;
  }
  if (t.state === 'publicado') {
    return t.date ? `Video publicado ${formatWhen(t.date, now, false)}` : 'Video publicado';
  }
  return t.video?.status ? `Video: ${t.video.status.toLowerCase()}` : 'Sin video todavía';
}

export function formatMb(bytes: number | null): string {
  if (!bytes) return '';
  return `${(bytes / 1e6).toFixed(bytes < 1e6 ? 1 : 0)} MB`;
}

/** Copy text; falls back to a hidden textarea where the Clipboard API is missing (http, old phones). */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
