// «Videos»: every reel IMPAG has built or planned, with or without a guide — where
// it stands, when it goes out on each network, how it did on Facebook, its guide,
// the profit audit and notes. It replaced the «IMPAG Reels» Google Sheet on 2026-12-22.
// Posted from impag-videos (tools/videos_sheet.py); read from GET /guias/videos.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowUpDown, BookOpen, Clapperboard, Copy, Download, ExternalLink, Youtube } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import LoadError from '@/components/ui/LoadError';
import LoadingSpinner from '@/components/ui/LoadingSpinner';
import { useNotifications } from '@/components/ui/notification';
import { copyText, formatWhen, parseFbAt } from '@/utils/guias';
import {
  fetchVideos,
  formatCount,
  isVideoFilter,
  isVideoOrder,
  matchesVideoFilter,
  matchesVideoQuery,
  sortVideos,
  statusLabel,
  totals,
  VIDEO_FILTERS,
  VIDEO_ORDERS,
  videoGroup,
  videosCsv,
  type VideoFilter,
  type VideoGroup,
  type VideoOrder,
  type VideoRow,
  type VideosData,
} from '@/utils/videos';

// Signed cover links last 12 h; reload the list when the tab comes back after an hour.
const STALE_MS = 60 * 60 * 1000;
const ORDER_KEY = 'videos.orden';
const savedOrder = (): VideoOrder | null => {
  try {
    const v = localStorage.getItem(ORDER_KEY);
    return isVideoOrder(v) ? v : null;
  } catch {
    return null;
  }
};

// «Sin guía», «Sin guía (Jared: guía aparte)»: no chip; the detail goes under «Rentabilidad y notas».
const NO_GUIDE = /^sin gu[ií]a/i;

const CHIP: Record<VideoGroup, string> = {
  por_salir: 'bg-emerald-100 text-emerald-800',
  publicado: 'bg-sky-100 text-sky-800',
  sin_publicar: 'bg-amber-100 text-amber-800',
  descartado: 'bg-gray-200 text-gray-600',
};

const VideosPage: React.FC = () => {
  const { addNotification } = useNotifications();
  const [data, setData] = useState<VideosData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState(() => searchParams.get('q') ?? '');
  const urlFilter = searchParams.get('filtro');
  const filter: VideoFilter = isVideoFilter(urlFilter) ? urlFilter : 'todos';
  const urlOrder = searchParams.get('orden');
  const order: VideoOrder = isVideoOrder(urlOrder) ? urlOrder : (savedOrder() ?? 'recomendado');
  const loadedAt = useRef(0);

  // Filter and order live in the link, so back, refresh and a shared link keep them.
  const setParam = (key: string, value: string | null) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  const setFilter = (f: VideoFilter) => setParam('filtro', f === 'todos' ? null : f);
  const setOrder = (o: VideoOrder) => {
    try {
      localStorage.setItem(ORDER_KEY, o);
    } catch {
      /* private mode: the link still keeps it */
    }
    setParam('orden', o === 'recomendado' ? null : o);
  };

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await fetchVideos());
      loadedAt.current = Date.now();
    } catch (err) {
      setError((err instanceof Error && err.message) || 'No se pudo cargar la lista de videos.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && loadedAt.current && Date.now() - loadedAt.current > STALE_MS) load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load]);

  const now = useMemo(() => new Date(), [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(() => sortVideos(data?.videos ?? [], now, order), [data, now, order]);
  const counts = useMemo(
    () => Object.fromEntries(VIDEO_FILTERS.map((f) => [f.key, rows.filter((v) => matchesVideoFilter(v, f.key, now)).length])),
    [rows, now],
  ) as Record<VideoFilter, number>;
  const visible = useMemo(
    () => rows.filter((v) => matchesVideoFilter(v, filter, now) && matchesVideoQuery(v, query)),
    [rows, filter, query, now],
  );
  const sum = useMemo(() => totals(visible), [visible]);

  const copyBuyLink = async (url: string) => {
    const ok = await copyText(url);
    addNotification(
      ok
        ? { type: 'success', title: 'Link copiado', message: `Pégalo en el chat: ${url}`, duration: 5000 }
        : { type: 'error', title: 'No se pudo copiar', message: url, duration: 10000 },
    );
  };

  const downloadCsv = () => {
    const blob = new Blob([videosCsv(visible, now)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `IMPAG videos ${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="w-full min-h-screen bg-gradient-to-br from-emerald-50 via-green-50 to-teal-50">
      <div className="container mx-auto max-w-5xl px-3 sm:px-4 md:px-6 pt-20 pb-8">
        <div className="mb-6">
          <h1 className="text-2xl sm:text-3xl font-bold bg-gradient-to-r from-green-700 to-emerald-600 bg-clip-text text-transparent mb-2">
            Videos
          </h1>
          <p className="text-sm sm:text-base text-gray-600">
            Todos los reels de IMPAG, publicados o no: cuándo salen en Facebook, Instagram y YouTube, cuántas vistas y
            seguidores dejó cada uno en Facebook, y su guía.
          </p>
        </div>

        <Card className="p-3 sm:p-4 mb-4 shadow-sm border-0 rounded-xl">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar video: codorniz, cerdos, biodigestor…"
                aria-label="Buscar video"
                className="h-11 sm:h-9"
                maxLength={120}
              />
            </div>
            <label className="flex shrink-0 items-center gap-2 text-sm text-gray-600">
              <ArrowUpDown size={15} className="text-gray-400" aria-hidden="true" />
              <span className="whitespace-nowrap">Ordenar:</span>
              <select
                value={order}
                onChange={(e) => isVideoOrder(e.target.value) && setOrder(e.target.value)}
                aria-label="Ordenar videos"
                className="h-11 min-w-0 flex-1 rounded-md sm:h-9 border border-gray-300 bg-white px-2 text-sm text-gray-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100 sm:flex-none"
              >
                {VIDEO_ORDERS.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {VIDEO_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setFilter(f.key)}
                aria-pressed={filter === f.key}
                className={`min-h-10 rounded-full px-3 py-1 text-sm transition-colors sm:min-h-0 ${
                  filter === f.key ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                {f.label} <span className="tabular-nums opacity-80">{data ? counts[f.key] : ''}</span>
              </button>
            ))}
          </div>
        </Card>

        {error ? (
          <LoadError message={error} onRetry={load} />
        ) : data === null ? (
          <LoadingSpinner text="Cargando los videos…" />
        ) : rows.length === 0 ? (
          <div className="py-12 text-center text-gray-500">
            <Clapperboard size={36} className="mx-auto mb-3 text-gray-300" />
            Todavía no hay videos aquí.
          </div>
        ) : visible.length === 0 ? (
          <div className="py-12 text-center text-gray-500">
            <p>Ningún video coincide{query.trim() ? ` con «${query.trim()}»` : ''}.</p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setFilter('todos');
              }}
              className="mt-3 border-0 bg-transparent p-0 text-sm text-emerald-700 underline"
            >
              Ver todos
            </button>
          </div>
        ) : (
          <>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1 text-sm text-gray-600">
              <span className="tabular-nums">
                {formatCount(sum.videos)} {sum.videos === 1 ? 'video' : 'videos'} · {formatCount(sum.views)} vistas FB ·{' '}
                {formatCount(sum.follows)} seguidores ganados
              </span>
              <button
                type="button"
                onClick={downloadCsv}
                className="inline-flex min-h-11 items-center gap-1.5 border-0 bg-transparent p-0 text-sm text-emerald-700 underline sm:min-h-0"
              >
                <Download size={14} />
                Descargar para Excel
              </button>
            </div>
            <div className="grid gap-2">
              {visible.map((v) => (
                <VideoCard key={`${v.folder}-${v.n}`} video={v} now={now} onCopy={copyBuyLink} />
              ))}
            </div>
          </>
        )}

        {data?.synced_at && (
          <p className="mt-6 text-center text-xs text-gray-400">
            Última actualización:{' '}
            {new Date(data.synced_at).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
          </p>
        )}
      </div>
    </div>
  );
};

function when(s: string | null, now: Date): string | null {
  const d = parseFbAt(s);
  return d ? formatWhen(d, now) : null;
}

function VideoCard({ video: v, now, onCopy }: { video: VideoRow; now: Date; onCopy: (url: string) => void }) {
  const group = videoGroup(v, now);
  const posts = (
    [
      ['Facebook', when(v.fb_at, now)],
      ['Instagram', when(v.ig_at, now)],
      ['YouTube', when(v.yt_at, now)],
    ] as const
  ).filter(([, w]) => w);
  const dataDay = parseFbAt(v.data_at);
  const guideNote = !v.guide && v.guide_status && NO_GUIDE.test(v.guide_status) && v.guide_status.trim().length > 8 ? v.guide_status : null;
  const hasMore = !!(v.rentabilidad || v.notes || v.folder || guideNote);

  return (
    <Card className="flex gap-3 border-0 p-3 shadow-sm rounded-xl">
      <div className="h-[106px] w-[60px] shrink-0 overflow-hidden rounded-lg bg-gray-100">
        {v.cover_url ? (
          <img src={v.cover_url} alt="" loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <Clapperboard className="mx-auto mt-9 text-gray-300" size={22} />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className={`rounded-full px-2 py-0.5 font-medium ${CHIP[group]}`}>{statusLabel(v, now)}</span>
              {v.guide ? (
                <span className="rounded-full bg-green-100 px-2 py-0.5 font-medium text-green-800">
                  Guía a la venta{v.guide.price ? ` · $${v.guide.price}` : ''}
                </span>
              ) : v.guide_status && !NO_GUIDE.test(v.guide_status) ? (
                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-800">Guía: {v.guide_status}</span>
              ) : null}
            </div>
            <h2 className="mt-1 text-base font-semibold leading-snug text-gray-900">{v.title}</h2>
          </div>
          <div className="flex shrink-0 gap-4 text-sm sm:text-right">
            <div>
              <div className="font-semibold tabular-nums text-gray-900">{v.views !== null ? formatCount(v.views) : '—'}</div>
              <div className="text-xs text-gray-500">vistas FB</div>
            </div>
            <div>
              <div className="font-semibold tabular-nums text-gray-900">{v.follows !== null ? formatCount(v.follows) : '—'}</div>
              <div className="text-xs text-gray-500">seguidores</div>
            </div>
          </div>
        </div>

        <p className="mt-1 text-xs text-gray-600">
          {posts.length ? posts.map(([net, w]) => `${net}: ${w}`).join(' · ') : 'Sin fecha de publicación'}
          {dataDay && v.views !== null ? (
            <span className="text-gray-400"> · vistas al {formatWhen(dataDay, now, false)}</span>
          ) : null}
        </p>

        <div className="mt-1 flex flex-wrap items-center gap-x-4 text-sm sm:gap-x-3 sm:text-xs">
          {v.page_url && (
            <a href={v.page_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 text-gray-600 underline sm:min-h-0">
              <ExternalLink size={12} />
              Página en la tienda
            </a>
          )}
          {v.yt_url && (
            <a href={v.yt_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 text-gray-600 underline sm:min-h-0">
              <Youtube size={12} />
              YouTube
            </a>
          )}
          {v.guide_key && (
            <Link
              to={`/guias?q=${encodeURIComponent(v.guide?.title ?? v.title)}`}
              className="inline-flex min-h-11 items-center gap-1 text-gray-600 underline sm:min-h-0"
            >
              <BookOpen size={12} />
              Ver la guía
            </Link>
          )}
          {v.guide?.buy_url && (
            <button
              type="button"
              onClick={() => onCopy(v.guide!.buy_url!)}
              className="inline-flex min-h-11 items-center gap-1 border-0 bg-transparent p-0 text-gray-600 underline sm:min-h-0"
            >
              <Copy size={12} />
              Copiar link de compra
            </button>
          )}
        </div>

        {hasMore && (
          <details className="text-sm text-gray-700">
            <summary className="cursor-pointer py-3 text-sm font-medium text-gray-500 sm:py-1 sm:text-xs">Rentabilidad y notas</summary>
            <dl className="mt-1 space-y-1 text-sm">
              {v.rentabilidad && (
                <div>
                  <dt className="inline font-medium text-gray-500">Rentabilidad: </dt>
                  <dd className="inline">{v.rentabilidad}</dd>
                </div>
              )}
              {guideNote && (
                <div>
                  <dt className="inline font-medium text-gray-500">Guía: </dt>
                  <dd className="inline">{guideNote}</dd>
                </div>
              )}
              {v.notes && (
                <div>
                  <dt className="inline font-medium text-gray-500">Notas: </dt>
                  <dd className="inline break-words">{v.notes}</dd>
                </div>
              )}
              {v.folder && (
                <div>
                  <dt className="inline font-medium text-gray-500">Carpeta: </dt>
                  <dd className="inline font-mono text-xs">episodes/{v.folder}</dd>
                </div>
              )}
            </dl>
          </details>
        )}
      </div>
    </Card>
  );
}

export default VideosPage;
