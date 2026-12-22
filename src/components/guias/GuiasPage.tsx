// «Guías de video»: every build guide of the «Felicidades, construiste» reels,
// for the whole team, from the day it is written — before its reel goes out —
// so nobody waits for the post to know what the customer will ask about.
// Posted from impag-videos (tools/guias_admin.py); read from GET /guias.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowUpDown, BookOpen, Copy, Download, ExternalLink, FileText, Play, X } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import LoadError from '@/components/ui/LoadError';
import LoadingSpinner from '@/components/ui/LoadingSpinner';
import { useNotifications } from '@/components/ui/notification';
import {
  copyText,
  fetchGuias,
  formatMb,
  freshness,
  isGuiaOrder,
  matchesFilter,
  matchesQuery,
  ORDERS,
  reelLine,
  reelTiming,
  sortGuias,
  type Guia,
  type GuiaFilter,
  type GuiaOrder,
  type GuiasData,
} from '@/utils/guias';

const FILTERS: { key: GuiaFilter; label: string }[] = [
  { key: 'todas', label: 'Todas' },
  { key: 'por_salir', label: 'Video por salir' },
  { key: 'publicadas', label: 'Video publicado' },
  { key: 'a_la_venta', label: 'A la venta' },
  { key: 'en_revision', label: 'En revisión' },
];

// Signed links last 12 h; reload the list when the tab comes back after an hour.
const STALE_MS = 60 * 60 * 1000;

// The chosen order lives in the link (?orden=, so back, refresh and a shared link keep it)
// and is remembered for the next visit.
const ORDER_KEY = 'guias.orden';
const savedOrder = (): GuiaOrder | null => {
  try {
    const v = localStorage.getItem(ORDER_KEY);
    return isGuiaOrder(v) ? v : null;
  } catch {
    return null;
  }
};

const GuiasPage: React.FC = () => {
  const { addNotification } = useNotifications();
  const [data, setData] = useState<GuiasData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  // «Ver la guía» on /videos opens this page searched for it (?q=).
  const [query, setQuery] = useState(() => searchParams.get('q') ?? '');
  const [filter, setFilter] = useState<GuiaFilter>('todas');
  const [playing, setPlaying] = useState<Guia | null>(null);
  const urlOrder = searchParams.get('orden');
  const order: GuiaOrder = isGuiaOrder(urlOrder) ? urlOrder : (savedOrder() ?? 'recomendado');
  const setOrder = (o: GuiaOrder) => {
    try {
      localStorage.setItem(ORDER_KEY, o);
    } catch {
      /* private mode: the link still keeps it */
    }
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (o === 'recomendado') next.delete('orden');
        else next.set('orden', o);
        return next;
      },
      { replace: true },
    );
  };
  const loadedAt = useRef(0);

  const load = useCallback(async () => {
    setError(null);
    try {
      const d = await fetchGuias();
      setData(d);
      loadedAt.current = Date.now();
    } catch (err) {
      setError((err instanceof Error && err.message) || 'No se pudo cargar la lista de guías.');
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
  const guides = useMemo(() => sortGuias(data?.guides ?? [], now, order), [data, now, order]);
  const counts = useMemo(
    () => Object.fromEntries(FILTERS.map((f) => [f.key, guides.filter((g) => matchesFilter(g, f.key, now)).length])),
    [guides, now],
  ) as Record<GuiaFilter, number>;
  const visible = useMemo(
    () => guides.filter((g) => matchesFilter(g, filter, now) && matchesQuery(g, query)),
    [guides, filter, query, now],
  );

  const copyBuyLink = async (g: Guia) => {
    if (!g.buy_url) return;
    const ok = await copyText(g.buy_url);
    addNotification(
      ok
        ? { type: 'success', title: 'Link copiado', message: `Pégalo en el chat: ${g.buy_url}`, duration: 5000 }
        : { type: 'error', title: 'No se pudo copiar', message: g.buy_url, duration: 10000 },
    );
  };

  return (
    <div className="w-full min-h-screen bg-gradient-to-br from-emerald-50 via-green-50 to-teal-50">
      <div className="container mx-auto max-w-5xl px-3 sm:px-4 md:px-6 pt-20 pb-8">
        <div className="mb-6">
          <h1 className="text-2xl sm:text-3xl font-bold bg-gradient-to-r from-green-700 to-emerald-600 bg-clip-text text-transparent mb-2">
            Guías de video
          </h1>
          <p className="text-sm sm:text-base text-gray-600">
            La guía con planos de cada video de «Felicidades, construiste». Aparece aquí en cuanto se escribe, antes de
            que salga el video, para que sepas qué trae y qué te van a preguntar. Las que están a la venta tienen su link
            de compra para mandarlo al cliente.
          </p>
        </div>

        <Card className="p-3 sm:p-4 mb-4 shadow-sm border-0 rounded-xl">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar guía: gallinero, cerdos, riego, solar…"
                aria-label="Buscar guía"
                className="h-11 sm:h-9"
                maxLength={120}
              />
            </div>
            <label className="flex shrink-0 items-center gap-2 text-sm text-gray-600">
              <ArrowUpDown size={15} className="text-gray-400" aria-hidden="true" />
              <span className="whitespace-nowrap">Ordenar:</span>
              <select
                value={order}
                onChange={(e) => isGuiaOrder(e.target.value) && setOrder(e.target.value)}
                aria-label="Ordenar guías"
                className="h-11 min-w-0 flex-1 rounded-md sm:h-9 border border-gray-300 bg-white px-2 text-sm text-gray-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100 sm:flex-none"
              >
                {ORDERS.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {FILTERS.map((f) => (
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
          <LoadingSpinner text="Cargando las guías…" />
        ) : guides.length === 0 ? (
          <div className="py-12 text-center text-gray-500">
            <BookOpen size={36} className="mx-auto mb-3 text-gray-300" />
            Todavía no hay guías publicadas aquí.
          </div>
        ) : visible.length === 0 ? (
          <div className="py-12 text-center text-gray-500">
            <p>Ninguna guía coincide{query.trim() ? ` con «${query.trim()}»` : ''}.</p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setFilter('todas');
              }}
              className="mt-3 border-0 bg-transparent p-0 text-sm text-emerald-700 underline"
            >
              Ver todas
            </button>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {visible.map((g) => (
              <GuiaCard key={g.key} guide={g} now={now} onPlay={() => setPlaying(g)} onCopy={() => copyBuyLink(g)} />
            ))}
          </div>
        )}

        {data?.synced_at && (
          <p className="mt-6 text-center text-xs text-gray-400">
            Última actualización:{' '}
            {new Date(data.synced_at).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
          </p>
        )}
      </div>

      {playing?.video_url && <VideoDialog guide={playing} onClose={() => setPlaying(null)} />}
    </div>
  );
};

function GuiaCard({ guide: g, now, onPlay, onCopy }: { guide: Guia; now: Date; onPlay: () => void; onCopy: () => void }) {
  const timing = reelTiming(g, now);
  const fresh = freshness(g, now);
  const main = g.files[0];
  const onSale = g.status === 'a_la_venta';

  return (
    <Card className="flex gap-3 border-0 p-3 shadow-sm rounded-xl">
      <button
        type="button"
        onClick={onPlay}
        disabled={!g.video_url}
        aria-label={g.video_url ? `Ver el video de ${g.title}` : 'Sin video'}
        className="relative h-[142px] w-[80px] shrink-0 overflow-hidden rounded-lg border-0 bg-gray-100 p-0 disabled:cursor-default"
      >
        {g.cover_url ? (
          <img src={g.cover_url} alt="" loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <FileText className="mx-auto text-gray-300" size={28} />
        )}
        {g.video_url && (
          <span className="absolute inset-0 flex items-center justify-center bg-black/15">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-gray-900 shadow">
              <Play size={16} className="ml-0.5" fill="currentColor" />
            </span>
          </span>
        )}
      </button>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {onSale ? (
            <span className="rounded-full bg-green-100 px-2 py-0.5 font-medium text-green-800">
              A la venta{g.price ? ` · $${g.price}` : ''}
            </span>
          ) : (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800">En revisión</span>
          )}
          {fresh && (
            <span className="rounded-full bg-sky-100 px-2 py-0.5 font-medium text-sky-800">
              {fresh === 'nueva' ? 'Nueva' : 'Actualizada'}
            </span>
          )}
        </div>
        <h2 className="mt-1 text-base font-semibold leading-snug text-gray-900">{g.title}</h2>
        {g.subtitle && <p className="text-sm text-gray-600">{g.subtitle}</p>}
        <p className={`mt-1 text-xs ${timing.state === 'por_salir' ? 'font-medium text-emerald-700' : 'text-gray-500'}`}>
          {reelLine(timing, now)}
        </p>
        {!onSale && (
          <p className="mt-1 text-xs text-amber-800">
            Borrador: Jared todavía la revisa y lo amarillo falta confirmarlo. No la mandes a clientes todavía.
          </p>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-2">
          {main && (
            <a
              href={main.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md sm:min-h-0 bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700"
            >
              <FileText size={15} />
              Abrir guía{main.pages ? ` · ${main.pages} p.` : ''}
            </a>
          )}
          {g.files.slice(1).map((f) => (
            <a
              key={f.url}
              href={f.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md sm:min-h-0 bg-white px-3 py-1.5 text-sm font-medium text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-50"
            >
              {f.label.replace(/\s*\(.*\)$/, '')}
              {f.pages ? ` · ${f.pages} p.` : ''}
            </a>
          ))}
          {onSale && g.buy_url && (
            <button
              type="button"
              onClick={onCopy}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md sm:min-h-0 border-0 bg-white px-3 py-1.5 text-sm font-medium text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-50"
            >
              <Copy size={15} />
              Copiar link de compra
            </button>
          )}
        </div>

        {/* Full finger-size tap targets on phones (44 px); compact from sm up. */}
        <div className="mt-1 flex flex-wrap items-center gap-x-4 text-sm sm:mt-2 sm:gap-x-3 sm:gap-y-1 sm:text-xs">
          {g.files.map((f) => (
            <a key={f.download_url} href={f.download_url} className="inline-flex min-h-11 items-center gap-1 text-gray-600 underline sm:min-h-0">
              <Download size={12} />
              Descargar {g.files.length > 1 ? f.label.replace(/\s*\(.*\)$/, '').toLowerCase() : 'PDF'}
              {f.bytes ? <span className="whitespace-nowrap">&nbsp;({formatMb(f.bytes)})</span> : null}
            </a>
          ))}
          {g.page_url && (
            <a href={g.page_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 text-gray-600 underline sm:min-h-0">
              <ExternalLink size={12} />
              Página en la tienda
            </a>
          )}
        </div>

        {g.bullets.length > 0 && (
          <details className="text-sm text-gray-700 sm:mt-2">
            <summary className="cursor-pointer py-3 text-sm font-medium text-gray-500 sm:py-0 sm:text-xs">Qué trae la guía</summary>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              {g.bullets.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </Card>
  );
}

function VideoDialog({ guide, onClose }: { guide: Guia; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Video: ${guide.title}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onClick={onClose}
    >
      <div className="relative w-full max-w-[380px]" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar video"
          className="absolute -top-11 right-0 flex h-9 w-9 items-center justify-center rounded-full border-0 bg-white/90 p-0 text-gray-900"
        >
          <X size={18} />
        </button>
        <video
          src={guide.video_url ?? undefined}
          poster={guide.cover_url ?? undefined}
          controls
          autoPlay
          playsInline
          className="max-h-[80vh] w-full rounded-lg bg-black"
        />
        <p className="mt-2 text-center text-sm text-white">{guide.title}</p>
      </div>
    </div>
  );
}

export default GuiasPage;
