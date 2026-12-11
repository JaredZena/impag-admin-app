// «Actividad» (sólo Jared): los errores que vio el equipo, quién cambió qué,
// y las grabaciones de cada sesión. Backend: impag-quot routes/audit.py.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronDown, ChevronRight, PlayCircle } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import LoadError from '@/components/ui/LoadError';
import LoadingSpinner from '@/components/ui/LoadingSpinner';
import {
  ACTION_LABELS,
  deviceOf,
  fetchChanges,
  fetchErrorGroups,
  fetchErrorOccurrences,
  fetchPeople,
  fetchSessions,
  fetchTables,
  formatAgo,
  formatDuration,
  formatValue,
  fieldLabel,
  formatWhen,
  kindLabel,
  replayLink,
  shortPath,
  tableLabel,
  type ChangeRow,
  type ErrorGroup,
  type ErrorOccurrence,
  type Person,
  type SessionRow,
} from '@/utils/activityApi';

type Tab = 'errores' | 'cambios' | 'sesiones';
const TABS: { key: Tab; label: string }[] = [
  { key: 'errores', label: 'Errores' },
  { key: 'cambios', label: 'Cambios' },
  { key: 'sesiones', label: 'Sesiones' },
];
const DAY_OPTIONS = [1, 7, 30, 90];


function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

const selectClass =
  'rounded-md border border-gray-200 bg-white px-2 py-2 text-sm text-gray-800 hover:border-gray-300 focus:outline-none focus:ring-2 focus:ring-emerald-500';

export default function ActividadPage() {
  const [params, setParams] = useSearchParams();
  const tab = (TABS.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'errores') as Tab;
  const days = DAY_OPTIONS.includes(Number(params.get('dias'))) ? Number(params.get('dias')) : 7;
  const actor = params.get('persona') || '';
  const [people, setPeople] = useState<Person[]>([]);

  useEffect(() => {
    fetchPeople(90).then(setPeople).catch(() => setPeople([]));
  }, []);

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  return (
    <div className="w-full min-h-screen bg-gradient-to-br from-emerald-50 via-green-50 to-teal-50">
      <div className="container mx-auto max-w-5xl px-3 sm:px-4 md:px-6 pt-20 pb-8">
        <div className="mb-5">
          <h1 className="text-2xl sm:text-3xl font-bold bg-gradient-to-r from-green-700 to-emerald-600 bg-clip-text text-transparent mb-2">
            Actividad
          </h1>
          <p className="text-sm sm:text-base text-gray-600">
            Los errores que vio cada persona, quién cambió qué, y la grabación de cada sesión para ver exactamente qué pasó.
            Las grabaciones se guardan 90 días; el registro, un año.
          </p>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div role="tablist" className="flex rounded-lg bg-white p-1 shadow-sm ring-1 ring-gray-200">
            {TABS.map((t) => (
              <button
                key={t.key}
                role="tab"
                aria-selected={tab === t.key}
                type="button"
                onClick={() => setParam('tab', t.key === 'errores' ? '' : t.key)}
                className={`rounded-md border-0 px-3 py-1.5 text-sm font-medium ${
                  tab === t.key ? 'bg-emerald-600 text-white' : 'bg-transparent text-gray-700 hover:bg-gray-50'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <select aria-label="Persona" value={actor} onChange={(e) => setParam('persona', e.target.value)} className={selectClass}>
            <option value="">Todas las personas</option>
            {people.map((p) => (
              <option key={p.email} value={p.email}>
                {p.name}
                {p.name !== p.email ? ` (${p.email})` : ''}
              </option>
            ))}
            {actor && !people.some((p) => p.email === actor) && <option value={actor}>{actor}</option>}
          </select>
          <select aria-label="Días" value={days} onChange={(e) => setParam('dias', e.target.value === '7' ? '' : e.target.value)} className={selectClass}>
            {DAY_OPTIONS.map((d) => (
              <option key={d} value={d}>
                {d === 1 ? 'Último día' : `Últimos ${d} días`}
              </option>
            ))}
          </select>
        </div>

        {tab === 'errores' && <ErrorsTab days={days} actor={actor} />}
        {tab === 'cambios' && <ChangesTab days={days} actor={actor} />}
        {tab === 'sesiones' && <SessionsTab days={days} actor={actor} />}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Errores

const ERROR_KINDS = [
  { key: '', label: 'Todos los tipos' },
  { key: 'api_error', label: 'Error al guardar o cargar' },
  { key: 'toast', label: 'Aviso de error' },
  { key: 'blocked', label: 'Bloqueo mostrado' },
  { key: 'form_error', label: 'Error en formulario' },
  { key: 'screen_crash', label: 'Pantalla rota' },
  { key: 'js_error', label: 'Error de la página' },
  { key: 'network_error', label: 'Sin conexión' },
  { key: 'server_error', label: 'Error del servidor' },
  { key: 'alert', label: 'Alerta' },
  { key: 'session_expired', label: 'Sesión expirada' },
];

function ErrorsTab({ days, actor }: { days: number; actor: string }) {
  const [kind, setKind] = useState('');
  const [q, setQ] = useState('');
  const query = useDebounced(q.trim());
  const [groups, setGroups] = useState<ErrorGroup[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const reqId = useRef(0);

  const load = useCallback(() => {
    const id = ++reqId.current;
    setError(null);
    setGroups(null);
    fetchErrorGroups({ days, actor: actor || undefined, kind: kind || undefined, q: query || undefined })
      .then((g) => id === reqId.current && setGroups(g))
      .catch((e) => id === reqId.current && setError(e instanceof Error ? e.message : 'No se pudo cargar'));
  }, [days, actor, kind, query]);

  useEffect(load, [load]);

  return (
    <>
      <div className="mb-3 flex flex-col gap-2 sm:flex-row">
        <Input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar en el mensaje o la pantalla (ej. mínimo, productos/979)"
          maxLength={200}
          className="bg-white"
        />
        <select aria-label="Tipo de error" value={kind} onChange={(e) => setKind(e.target.value)} className={selectClass}>
          {ERROR_KINDS.map((k) => (
            <option key={k.key} value={k.key}>
              {k.label}
            </option>
          ))}
        </select>
      </div>
      {error ? (
        <LoadError message={error} onRetry={load} />
      ) : groups === null ? (
        <LoadingSpinner />
      ) : groups.length === 0 ? (
        <EmptyCard text={query || kind ? 'Ningún error coincide con la búsqueda.' : 'Sin errores en estos días.'} />
      ) : (
        <Card className="border-0 shadow-sm rounded-xl overflow-hidden divide-y divide-gray-100">
          {groups.map((g) => (
            <div key={g.fingerprint}>
              <button
                type="button"
                onClick={() => setOpen(open === g.fingerprint ? null : g.fingerprint)}
                aria-expanded={open === g.fingerprint}
                className="flex w-full items-start gap-3 border-0 bg-white px-3 sm:px-4 py-3 text-left hover:bg-gray-50"
              >
                {open === g.fingerprint ? <ChevronDown size={18} className="mt-0.5 shrink-0 text-gray-400" /> : <ChevronRight size={18} className="mt-0.5 shrink-0 text-gray-400" />}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-gray-900 break-words">{g.message}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500">
                    <span className={`rounded px-1.5 py-0.5 ${kindLabel(g.kind).className}`}>{kindLabel(g.kind).text}</span>
                    {g.endpoint && <span className="font-mono">{g.endpoint}</span>}
                    {g.status ? <span>error {g.status}</span> : null}
                    <span>{g.people.map((p) => p.name).join(', ') || 'sin persona'}</span>
                    <span>· {formatAgo(g.last_at)}</span>
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-700" title="Veces">
                  {g.count}×
                </span>
              </button>
              <div className="flex justify-end px-3 sm:px-4 pb-2 -mt-1 bg-white">
                {g.last_session_id ? (
                  <Link to={replayLink(g.last_session_id, g.last_client_ts)} className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 underline">
                    <PlayCircle size={14} /> Ver grabación de la última vez
                  </Link>
                ) : (
                  <span className="text-xs text-gray-400">Sin grabación</span>
                )}
              </div>
              {open === g.fingerprint && <Occurrences fp={g.fingerprint} days={Math.max(days, 30)} actor={actor} />}
            </div>
          ))}
        </Card>
      )}
    </>
  );
}

function Occurrences({ fp, days, actor }: { fp: string; days: number; actor: string }) {
  const [items, setItems] = useState<ErrorOccurrence[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    setError(null);
    fetchErrorOccurrences(fp, { days, actor: actor || undefined })
      .then(setItems)
      .catch((e) => setError(e instanceof Error ? e.message : 'No se pudo cargar'));
  }, [fp, days, actor]);
  useEffect(load, [load]);

  if (error) return <div className="px-4 pb-3"><LoadError message={error} onRetry={load} /></div>;
  if (!items) return <div className="px-4 pb-3 text-sm text-gray-500">Cargando…</div>;
  return (
    <div className="bg-gray-50 px-3 sm:px-6 py-3 space-y-3">
      {items.map((o) => (
        <div key={`${o.source}-${o.id}`} className="rounded-lg bg-white p-3 text-xs text-gray-700 ring-1 ring-gray-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium text-gray-900">
              {o.actor_name || o.actor || 'sin persona'} · {formatWhen(o.at)}
            </span>
            {o.replay_session_id && (
              <Link to={replayLink(o.replay_session_id, o.client_ts)} className="inline-flex items-center gap-1 font-medium text-emerald-700 underline">
                <PlayCircle size={14} /> Ver en la grabación
              </Link>
            )}
          </div>
          <p className="mt-1 break-words">{o.message}</p>
          <dl className="mt-2 grid grid-cols-[6rem_1fr] gap-x-2 gap-y-1">
            {o.page_url && (<><dt className="text-gray-500">Pantalla</dt><dd className="font-mono break-all">{shortPath(o.page_url)}</dd></>)}
            {o.endpoint && (<><dt className="text-gray-500">Llamada</dt><dd className="font-mono break-all">{o.method} {o.endpoint} {o.status ? `→ ${o.status}` : ''}</dd></>)}
            {o.user_agent && (<><dt className="text-gray-500">Equipo</dt><dd>{deviceOf(o.user_agent)}</dd></>)}
          </dl>
          {o.request?.error_detail && o.request.error_detail !== o.message && <Pre title="Respuesta del servidor" text={o.request.error_detail} />}
          {o.request?.request_body && <Pre title="Lo que se mandó" text={o.request.request_body} />}
          {o.request?.traceback && <Pre title="Traceback" text={o.request.traceback} />}
          {typeof o.detail?.stack === 'string' && <Pre title="Stack" text={o.detail.stack as string} />}
          {typeof o.detail?.componentStack === 'string' && <Pre title="Componentes" text={o.detail.componentStack as string} />}
          {typeof o.detail?.server === 'string' && !o.request && (o.detail.server as string) && <Pre title="Respuesta del servidor" text={o.detail.server as string} />}
        </div>
      ))}
    </div>
  );
}

function Pre({ title, text }: { title: string; text: string }) {
  return (
    <details className="mt-2">
      <summary className="cursor-pointer text-gray-500">{title}</summary>
      <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-all rounded bg-gray-900 p-2 text-[11px] text-gray-100">{text}</pre>
    </details>
  );
}

function EmptyCard({ text }: { text: string }) {
  return (
    <Card className="border-0 shadow-sm rounded-xl px-4 py-10 text-center text-sm text-gray-500">{text}</Card>
  );
}

// ------------------------------------------------------------------ Cambios

function ChangesTab({ days, actor }: { days: number; actor: string }) {
  const [table, setTable] = useState('');
  const [who, setWho] = useState<'people' | 'jobs' | 'all'>('people');
  const [q, setQ] = useState('');
  const query = useDebounced(q.trim());
  const [tables, setTables] = useState<{ table: string; count: number }[]>([]);
  const [rows, setRows] = useState<ChangeRow[] | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const reqId = useRef(0);

  useEffect(() => {
    fetchTables(90).then(setTables).catch(() => setTables([]));
  }, []);

  const filters = useMemo(
    () => ({ days, actor: actor || undefined, who: actor ? undefined : who, table: table || undefined, q: query || undefined }),
    [days, actor, who, table, query],
  );

  const load = useCallback(() => {
    const id = ++reqId.current;
    setError(null);
    setRows(null);
    fetchChanges(filters)
      .then((r) => {
        if (id !== reqId.current) return;
        setRows(r.rows);
        setNext(r.next);
      })
      .catch((e) => id === reqId.current && setError(e instanceof Error ? e.message : 'No se pudo cargar'));
  }, [filters]);
  useEffect(load, [load]);

  const more = () => {
    if (!next || loadingMore) return;
    setLoadingMore(true);
    fetchChanges({ ...filters, before_id: next })
      .then((r) => {
        setRows((prev) => [...(prev || []), ...r.rows]);
        setNext(r.next);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'No se pudo cargar'))
      .finally(() => setLoadingMore(false));
  };

  return (
    <>
      <div className="mb-3 flex flex-col gap-2 sm:flex-row">
        <Input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por nombre, folio o número (ej. kit solar, 979)"
          maxLength={200}
          className="bg-white"
        />
        <select aria-label="Qué se cambió" value={table} onChange={(e) => setTable(e.target.value)} className={selectClass}>
          <option value="">Todo</option>
          {tables.map((t) => (
            <option key={t.table} value={t.table}>
              {tableLabel(t.table)} ({t.count})
            </option>
          ))}
        </select>
        {!actor && (
          <select aria-label="Quién" value={who} onChange={(e) => setWho(e.target.value as typeof who)} className={selectClass}>
            <option value="people">Personas</option>
            <option value="jobs">Procesos automáticos</option>
            <option value="all">Todos</option>
          </select>
        )}
      </div>
      {error && !rows ? (
        <LoadError message={error} onRetry={load} />
      ) : rows === null ? (
        <LoadingSpinner />
      ) : rows.length === 0 ? (
        <EmptyCard text={query || table ? 'Ningún cambio coincide con la búsqueda.' : 'Sin cambios en estos días.'} />
      ) : (
        <>
          <Card className="border-0 shadow-sm rounded-xl overflow-hidden divide-y divide-gray-100">
            {rows.map((c) => (
              <ChangeItem key={c.id} c={c} />
            ))}
          </Card>
          {next && (
            <div className="mt-3 text-center">
              <button
                type="button"
                onClick={more}
                disabled={loadingMore}
                className="rounded-md border-0 bg-white px-4 py-2 text-sm font-medium text-emerald-700 shadow-sm ring-1 ring-emerald-200 hover:bg-emerald-50 disabled:opacity-50"
              >
                {loadingMore ? 'Cargando…' : 'Ver más'}
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}

function entityLink(table: string, rowId: string | null): string | null {
  if (!rowId) return null;
  if (table === 'product') return `/product-admin/${rowId}`;
  if (table === 'quote') return `/quotes/${rowId}`;
  if (table === 'customer') return `/customers/${rowId}`;
  if (table === 'supplier') return `/supplier-admin/${rowId}`;
  if (table === 'tool') return `/tools/${rowId}`;
  if (table === 'agro_project') return `/agroproyectos/${rowId}`;
  return null;
}

export function ChangeItem({ c, compact = false }: { c: ChangeRow; compact?: boolean }) {
  const link = entityLink(c.table, c.row_id);
  const changes = c.changes || {};
  const isBulk = c.action.startsWith('bulk');
  const entries = isBulk ? [] : Object.entries(changes);
  const shown = c.action === 'update' ? entries : entries.slice(0, 6);
  const what = (
    <>
      {tableLabel(c.table)}
      {c.row_id ? ` #${c.row_id}` : ''}
      {c.label ? ` · ${c.label}` : ''}
    </>
  );
  return (
    <div className={`bg-white ${compact ? 'px-2 py-2' : 'px-3 sm:px-4 py-3'}`}>
      <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
        <span className="font-medium text-gray-900">{c.actor_name || c.actor || 'alguien'}</span>
        <span className="text-gray-500">{ACTION_LABELS[c.action] || c.action}</span>
        <span className="min-w-0 text-gray-900 break-words">
          {link ? (
            <Link to={link} className="text-emerald-700 underline">
              {what}
            </Link>
          ) : (
            what
          )}
        </span>
        {!compact && <span className="text-xs text-gray-400">· {formatWhen(c.at)}</span>}
      </div>
      {isBulk ? (
        <p className="mt-1 font-mono text-[11px] text-gray-600 break-all">
          {String(changes.rows ?? '?')} filas · {formatValue(changes.sql)}
        </p>
      ) : (
        shown.length > 0 && (
          <ul className="mt-1 space-y-0.5 text-xs text-gray-600">
            {shown.map(([field, pair]) => {
              const [oldV, newV] = Array.isArray(pair) ? pair : [undefined, pair];
              return (
                <li key={field} className="break-words">
                  <span className="text-gray-500" title={field}>{fieldLabel(field)}:</span>{' '}
                  {c.action === 'update' ? (
                    <>
                      <span className="line-through decoration-red-300">{formatValue(oldV)}</span> → <span className="font-medium text-gray-900">{formatValue(newV)}</span>
                    </>
                  ) : (
                    <span>{formatValue(c.action === 'delete' ? oldV : newV)}</span>
                  )}
                </li>
              );
            })}
            {entries.length > shown.length && <li className="text-gray-400">y {entries.length - shown.length} campos más</li>}
          </ul>
        )
      )}
      {!compact && c.replay_session_id && (
        <Link to={replayLink(c.replay_session_id)} className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-emerald-700 underline">
          <PlayCircle size={14} /> Ver la sesión
        </Link>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Sesiones

function SessionsTab({ days, actor }: { days: number; actor: string }) {
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [rows, setRows] = useState<SessionRow[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const reqId = useRef(0);

  const load = useCallback(() => {
    const id = ++reqId.current;
    setError(null);
    setRows(null);
    fetchSessions({ days, actor: actor || undefined, errors_only: errorsOnly })
      .then((r) => {
        if (id !== reqId.current) return;
        setRows(r.rows);
        setNext(r.next);
      })
      .catch((e) => id === reqId.current && setError(e instanceof Error ? e.message : 'No se pudo cargar'));
  }, [days, actor, errorsOnly]);
  useEffect(load, [load]);

  const more = () => {
    if (!next || loadingMore) return;
    setLoadingMore(true);
    fetchSessions({ days, actor: actor || undefined, errors_only: errorsOnly, before: next })
      .then((r) => {
        setRows((prev) => [...(prev || []), ...r.rows]);
        setNext(r.next);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'No se pudo cargar'))
      .finally(() => setLoadingMore(false));
  };

  return (
    <>
      <label className="mb-3 inline-flex items-center gap-2 text-sm text-gray-700">
        <input type="checkbox" checked={errorsOnly} onChange={(e) => setErrorsOnly(e.target.checked)} className="h-4 w-4 rounded border-gray-300" />
        Sólo sesiones con errores
      </label>
      {error && !rows ? (
        <LoadError message={error} onRetry={load} />
      ) : rows === null ? (
        <LoadingSpinner />
      ) : rows.length === 0 ? (
        <EmptyCard text={errorsOnly ? 'Ninguna sesión con errores en estos días.' : 'Sin sesiones grabadas en estos días.'} />
      ) : (
        <>
          <Card className="border-0 shadow-sm rounded-xl overflow-hidden divide-y divide-gray-100">
            {rows.map((s) => (
              <Link key={s.id} to={replayLink(s.id)} className="flex items-center gap-3 bg-white px-3 sm:px-4 py-3 hover:bg-gray-50">
                <PlayCircle size={22} className="shrink-0 text-emerald-600" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-gray-900">
                    {s.actor_name || s.actor || 'sin persona'} · {formatWhen(s.started_at)}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-gray-500">
                    {formatDuration(s.duration_s)} · {deviceOf(s.user_agent)} · última pantalla {shortPath(s.last_url) || '—'}
                  </p>
                </div>
                {s.error_count > 0 && (
                  <span className="shrink-0 rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">
                    {s.error_count} {s.error_count === 1 ? 'error' : 'errores'}
                  </span>
                )}
              </Link>
            ))}
          </Card>
          {next && (
            <div className="mt-3 text-center">
              <button
                type="button"
                onClick={more}
                disabled={loadingMore}
                className="rounded-md border-0 bg-white px-4 py-2 text-sm font-medium text-emerald-700 shadow-sm ring-1 ring-emerald-200 hover:bg-emerald-50 disabled:opacity-50"
              >
                {loadingMore ? 'Cargando…' : 'Ver más'}
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}

export { EmptyCard };
