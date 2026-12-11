// Reproduce una sesión grabada (rrweb) con la lista de errores, llamadas y
// cambios de esa sesión al lado: clic en uno = brincar a ese momento.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import Player from 'rrweb-player';
import 'rrweb-player/dist/style.css';
import { Card } from '@/components/ui/card';
import LoadError from '@/components/ui/LoadError';
import {
  deviceOf,
  fetchSessionChunk,
  fetchSessionDetail,
  formatDuration,
  formatWhen,
  kindLabel,
  shortPath,
  type SessionDetail,
  type TimelineItem,
} from '@/utils/activityApi';
import { ChangeItem } from './ActividadPage';

type RREvent = { type: number; timestamp: number; data?: unknown };

const PARALLEL = 6;

async function loadAllChunks(id: string, seqs: number[], onProgress: (n: number) => void): Promise<{ events: RREvent[]; missing: number }> {
  const parts: (RREvent[] | null)[] = new Array(seqs.length).fill(null);
  let done = 0;
  let missing = 0;
  let cursor = 0;
  const worker = async () => {
    while (cursor < seqs.length) {
      const i = cursor++;
      try {
        const data = await fetchSessionChunk(id, seqs[i]);
        parts[i] = Array.isArray(data) ? (data as RREvent[]) : [];
      } catch {
        missing += 1;
        parts[i] = [];
      }
      done += 1;
      onProgress(done);
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, seqs.length) }, worker));
  const events = parts.flat().filter((e): e is RREvent => !!e && typeof e.timestamp === 'number');
  events.sort((a, b) => a.timestamp - b.timestamp);
  return { events, missing };
}

function offsetOf(item: TimelineItem, firstTs: number): number | null {
  if (item.ts) return item.ts - firstTs;
  const at = Date.parse(item.at);
  return Number.isNaN(at) ? null : at - firstTs;
}

const clock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
};

export default function ActividadSessionPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const seekTs = Number(params.get('t')) || null;
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [events, setEvents] = useState<RREvent[] | null>(null);
  const [missing, setMissing] = useState(0);
  const holder = useRef<HTMLDivElement>(null);
  const player = useRef<Player | null>(null);
  const [ready, setReady] = useState(false);

  const load = useCallback(() => {
    setError(null);
    setDetail(null);
    setEvents(null);
    setProgress(0);
    fetchSessionDetail(id)
      .then(async (d) => {
        setDetail(d);
        if (!d.chunks.length) {
          setEvents([]);
          return;
        }
        const res = await loadAllChunks(id, d.chunks, setProgress);
        setMissing(res.missing);
        setEvents(res.events);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'No se pudo cargar'));
  }, [id]);
  useEffect(load, [load]);

  const firstTs = events?.length ? events[0].timestamp : detail?.session.first_ts ?? 0;
  const playable = !!events && events.length >= 2 && events.some((e) => e.type === 2);

  useEffect(() => {
    if (!playable || !holder.current || !events) return;
    holder.current.innerHTML = '';
    const width = holder.current.clientWidth || 800;
    const height = Math.max(280, Math.min(Math.round(width * 0.62), window.innerHeight - 220));
    try {
      player.current = new Player({
        target: holder.current,
        props: {
          events: events as never,
          width,
          height,
          autoPlay: false,
          skipInactive: true,
          showController: true,
          speedOption: [1, 2, 4, 8],
          tags: { 'impag-error': '#dc2626' },
        },
      });
      setReady(true);
      if (seekTs) player.current.goto(Math.max(0, seekTs - events[0].timestamp - 3000), false);
    } catch (e) {
      setError(e instanceof Error ? `La grabación no se pudo reproducir: ${e.message}` : 'La grabación no se pudo reproducir');
    }
    return () => {
      try {
        player.current?.pause();
        (player.current as unknown as { $destroy?: () => void } | null)?.$destroy?.();
      } catch {
        /* ignore */
      }
      player.current = null;
      setReady(false);
    };
  }, [playable, events, seekTs]);

  const timeline = useMemo(() => {
    if (!detail) return [];
    return detail.timeline
      .map((item) => ({ item, offset: offsetOf(item, firstTs) }))
      .filter(({ item }) => item.type !== 'request' || item.status >= 400 || item.method !== 'GET');
  }, [detail, firstTs]);

  const seek = (offset: number | null) => {
    if (offset === null || !player.current) return;
    player.current.goto(Math.max(0, offset - 3000), true);
    holder.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const s = detail?.session;
  return (
    <div className="w-full min-h-screen bg-gradient-to-br from-emerald-50 via-green-50 to-teal-50">
      <div className="container mx-auto max-w-7xl px-3 sm:px-4 md:px-6 pt-20 pb-8">
        <Link to="/actividad?tab=sesiones" className="mb-3 inline-flex items-center gap-1 text-sm text-emerald-700 underline">
          <ArrowLeft size={16} /> Actividad
        </Link>
        {error ? (
          <LoadError message={error} onRetry={load} />
        ) : !detail ? (
          <p className="py-16 text-center text-sm text-gray-500">Cargando…</p>
        ) : (
          <>
            <div className="mb-3">
              <h1 className="text-xl sm:text-2xl font-bold text-gray-900">
                {s?.actor_name || s?.actor || 'Sesión'} · {formatWhen(s?.started_at ?? null)}
              </h1>
              <p className="text-sm text-gray-600">
                {formatDuration(s?.duration_s ?? null)} · {deviceOf(s?.user_agent ?? null)}
                {s?.ip ? ` · IP ${s.ip}` : ''} · empezó en {shortPath(s?.first_url ?? null) || '—'}
              </p>
            </div>
            <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
              <Card className="border-0 shadow-sm rounded-xl overflow-hidden bg-white p-2">
                {detail.expired ? (
                  <p className="py-16 text-center text-sm text-gray-500">
                    Esta grabación ya se borró (se guardan 90 días). La lista de la derecha sigue disponible.
                  </p>
                ) : !events ? (
                  <div className="py-16 text-center text-sm text-gray-500">
                    Cargando grabación… {progress}/{detail.chunks.length}
                    <div className="mx-auto mt-3 h-1.5 w-48 overflow-hidden rounded bg-gray-100">
                      <div className="h-full bg-emerald-500 transition-all" style={{ width: `${(progress / Math.max(1, detail.chunks.length)) * 100}%` }} />
                    </div>
                  </div>
                ) : !playable ? (
                  <p className="py-16 text-center text-sm text-gray-500">
                    Esta sesión no tiene suficiente grabación para reproducirse (se cerró a los pocos segundos o no se pudo subir).
                  </p>
                ) : (
                  <>
                    <div ref={holder} className="w-full overflow-hidden" />
                    {missing > 0 && (
                      <p className="px-2 pt-2 text-xs text-amber-700">
                        Faltan {missing} pedazos de la grabación; puede brincar en esas partes.
                      </p>
                    )}
                  </>
                )}
              </Card>
              <Card className="border-0 shadow-sm rounded-xl overflow-hidden bg-white lg:max-h-[75vh] lg:overflow-y-auto">
                <p className="border-b border-gray-100 px-3 py-2 text-sm font-medium text-gray-800">
                  Lo que pasó ({timeline.length})
                </p>
                {timeline.length === 0 ? (
                  <p className="px-3 py-6 text-center text-xs text-gray-500">Sin errores ni cambios en esta sesión.</p>
                ) : (
                  <ul className="divide-y divide-gray-100">
                    {timeline.map(({ item, offset }, i) => (
                      <li key={i}>
                        <button
                          type="button"
                          onClick={() => seek(offset)}
                          disabled={!ready || offset === null}
                          className="w-full border-0 bg-white px-3 py-2 text-left hover:bg-gray-50 disabled:cursor-default"
                        >
                          <span className="text-[11px] font-mono text-gray-400">{offset !== null ? `${item.ts ? '' : '≈'}${clock(offset)}` : ''}</span>
                          {item.type === 'error' && (
                            <div className="text-xs">
                              <span className={`rounded px-1.5 py-0.5 ${kindLabel(item.kind).className}`}>{kindLabel(item.kind).text}</span>
                              <p className="mt-1 text-gray-800 break-words">{item.message}</p>
                            </div>
                          )}
                          {item.type === 'request' && (
                            <div className="text-xs">
                              <span className={`font-mono ${item.status >= 400 ? 'text-red-700' : 'text-gray-700'}`}>
                                {item.method} {item.path} → {item.status}
                              </span>
                              {item.error_detail && <p className="mt-0.5 text-red-700 break-words">{item.error_detail}</p>}
                            </div>
                          )}
                          {item.type === 'change' && <ChangeItem c={item} compact />}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
