import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useNotifications } from '@/components/ui/notification';
import { refreshStoreFiles } from '@/hooks/useStoreFile';
import { apiRequest, ApiError } from '@/utils/api';
import { loadLeftOut, type LeftOut } from '@/utils/leftOut';

interface PublishStatus {
  configured: boolean;
  status?: 'queued' | 'in_progress' | 'completed' | null;
  conclusion?: 'success' | 'failure' | null;
  created_at?: string | null;
  html_url?: string | null;
  // A finished run still has to reach the store (~1 min): 'live' = customers see
  // it, 'unchanged' = it had nothing new. null = the server can't tell.
  site?: 'live' | 'deploying' | 'unchanged' | null;
}

const POLL_INTERVAL_MS = 10_000; // 10s
// A store that has not updated by then won't without help.
const DEPLOY_LIMIT_MS = 10 * 60 * 1000;
// Longer than the limit, so the poll itself sees it pass and frees the button.
const POLL_TIMEOUT_MS = DEPLOY_LIMIT_MS + 60 * 1000;
// GitHub can take longer than one poll tick to register a dispatched run; a
// "completed" run older than the dispatch (minus clock skew) is the PREVIOUS
// run and must not stop the poll.
const CLOCK_SKEW_MS = 60_000;

const formatRelativeTime = (iso: string): string => {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const diffMin = Math.floor((Date.now() - then) / 60_000);
  if (diffMin < 1) return 'hace unos segundos';
  if (diffMin < 60) return `hace ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `hace ${diffHours} h`;
  const diffDays = Math.floor(diffHours / 24);
  return `hace ${diffDays} día${diffDays !== 1 ? 's' : ''}`;
};

type Phase = 'running' | 'deploying' | 'stuck' | 'done';

const phaseOf = (status: PublishStatus): Phase => {
  if (status.status !== 'completed') return 'running';
  if (status.conclusion !== 'success' || status.site !== 'deploying') return 'done';
  const age = status.created_at ? Date.now() - new Date(status.created_at).getTime() : 0;
  return age > DEPLOY_LIMIT_MS ? 'stuck' : 'deploying';
};

const runLabel = (status: PublishStatus): string => {
  const phase = phaseOf(status);
  if (phase === 'running') return 'preparando los cambios';
  if (phase === 'deploying') return 'cambios listos, la tienda se está actualizando (1 minuto más o menos)';
  if (phase === 'stuck') return 'la tienda no se actualizó, avísale a Jared';
  if (status.conclusion === 'failure') return 'falló; publica otra vez y, si se repite, avísale a Jared';
  if (status.conclusion !== 'success') return 'se canceló; publica otra vez';
  if (status.site === 'live') return 'ya está en la tienda';
  if (status.site === 'unchanged') return 'no había nada nuevo que publicar';
  return 'terminada; la tienda se actualiza en un minuto';
};

const PublishStorefrontButton: React.FC = () => {
  const { addNotification } = useNotifications();
  const [publishStatus, setPublishStatus] = useState<PublishStatus | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [tokenMissing, setTokenMissing] = useState(false);

  const pollIntervalRef = useRef<number | null>(null);
  const pollDeadlineRef = useRef<number>(0);
  const dispatchTimeRef = useRef<number | null>(null);
  const previousRunRef = useRef<string | null>(null);
  const leftOutBeforeRef = useRef<Set<string> | null>(null);
  const [leftOut, setLeftOut] = useState<(LeftOut & { isNew: boolean })[] | null>(null);
  const mountedRef = useRef(true);

  const stopPolling = useCallback(() => {
    if (pollIntervalRef.current !== null) {
      window.clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }
  }, []);

  const fetchStatusRaw = useCallback(async (): Promise<PublishStatus | null> => {
    try {
      return await apiRequest('/storefront/publish-status');
    } catch (err) {
      console.error('Error fetching storefront publish status:', err);
      return null;
    }
  }, []);

  const fetchStatus = useCallback(async (): Promise<PublishStatus | null> => {
    const data = await fetchStatusRaw();
    if (data) setPublishStatus(data);
    return data;
  }, [fetchStatusRaw]);

  // The publish reached the store: the rows on screen read its new files, and
  // the person sees what stayed out and why.
  const showResult = useCallback(async () => {
    refreshStoreFiles();
    const now = await loadLeftOut();
    const before = leftOutBeforeRef.current;
    leftOutBeforeRef.current = null;
    if (!mountedRef.current) return;
    setLeftOut(
      now
        .map((item) => ({ ...item, isNew: before !== null && !before.has(item.key) }))
        .sort((a, b) => Number(b.isNew) - Number(a.isNew)),
    );
  }, []);

  const startPolling = useCallback(() => {
    stopPolling();
    pollDeadlineRef.current = Date.now() + POLL_TIMEOUT_MS;
    pollIntervalRef.current = window.setInterval(async () => {
      if (Date.now() > pollDeadlineRef.current) {
        stopPolling();
        dispatchTimeRef.current = null;
        // Converge the UI to whatever GitHub reports rather than leaving a
        // stale optimistic "queued" that keeps the button disabled.
        fetchStatus();
        return;
      }
      const data = await fetchStatusRaw();
      if (!data) return; // transient error — keep polling until the deadline
      if (!data.configured) {
        setPublishStatus(data);
        stopPolling();
        return;
      }
      const dispatchedAt = dispatchTimeRef.current;
      const runIsFresh =
        dispatchedAt === null ||
        (!!data.created_at &&
          data.html_url !== previousRunRef.current &&
          new Date(data.created_at).getTime() >= dispatchedAt - CLOCK_SKEW_MS);
      if (!runIsFresh) return; // previous run — keep optimistic state, keep polling
      if (pollIntervalRef.current === null) return; // a slower answer already finished it
      setPublishStatus(data);
      const phase = phaseOf(data);
      if (phase === 'done' || phase === 'stuck') {
        dispatchTimeRef.current = null;
        stopPolling();
        if (phase === 'done' && data.conclusion === 'success') showResult();
      }
    }, POLL_INTERVAL_MS);
  }, [fetchStatus, fetchStatusRaw, showResult, stopPolling]);

  // Fetch status on mount; resume polling if a run is already underway
  // (e.g. the user navigated away and back mid-publish).
  useEffect(() => {
    mountedRef.current = true;
    fetchStatus().then(data => {
      if (!mountedRef.current || !data?.configured || !data.status) return;
      const phase = phaseOf(data);
      if (phase === 'running' || phase === 'deploying') startPolling();
    });
    return () => {
      mountedRef.current = false;
      stopPolling();
    };
  }, [fetchStatus, startPolling, stopPolling]);

  const handleDispatch = async () => {
    setDispatching(true);
    setLeftOut(null);
    try {
      previousRunRef.current = publishStatus?.html_url ?? null;
      const before = await loadLeftOut();
      leftOutBeforeRef.current = new Set(before.map((item) => item.key));
      await apiRequest('/storefront/publish', { method: 'POST' });
      setConfirming(false);
      addNotification({
        type: 'success',
        title: 'Publicación iniciada',
        message: 'Aquí te avisamos cuando ya esté en la tienda.',
      });
      // Optimistic: mark as queued while the workflow run registers
      setPublishStatus(prev => ({
        configured: true,
        status: 'queued',
        conclusion: null,
        created_at: new Date().toISOString(),
        html_url: prev?.html_url ?? null,
        site: null,
      }));
      dispatchTimeRef.current = Date.now();
      startPolling();
    } catch (err: any) {
      setConfirming(false);
      if (err instanceof ApiError && err.status === 503) {
        setTokenMissing(true);
        addNotification({
          type: 'error',
          title: 'Configuración pendiente',
          message: 'Falta token de GitHub en el servidor',
        });
      } else {
        addNotification({
          type: 'error',
          title: 'Error al publicar',
          message: err?.message || 'No se pudo iniciar la publicación',
        });
      }
    } finally {
      setDispatching(false);
    }
  };

  const notConfigured = publishStatus?.configured === false || tokenMissing;
  const phase = publishStatus?.configured && publishStatus.status ? phaseOf(publishStatus) : null;
  const runInProgress = phase === 'running' || phase === 'deploying';

  const helperText = tokenMissing
    ? 'Configuración pendiente (falta token de GitHub en el servidor)'
    : notConfigured
      ? 'Configuración pendiente'
      : null;

  return (
    <div className="flex flex-col items-start sm:items-end gap-1 shrink-0">
      {confirming ? (
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-gray-700">¿Confirmar publicación?</span>
          <Button
            size="sm"
            onClick={handleDispatch}
            disabled={dispatching}
            className="bg-blue-600 hover:bg-blue-700 text-white"
          >
            {dispatching ? (
              <>
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                <span>Publicando...</span>
              </>
            ) : (
              'Sí'
            )}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setConfirming(false)}
            disabled={dispatching}
          >
            Cancelar
          </Button>
        </div>
      ) : (
        <Button
          onClick={() => setConfirming(true)}
          disabled={notConfigured || runInProgress}
          className="bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
        >
          <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
            />
          </svg>
          <span>{phase === 'running' ? 'Publicando…' : phase === 'deploying' ? 'Actualizando la tienda…' : 'Publicar en tienda'}</span>
        </Button>
      )}

      {helperText && <p className="text-xs text-gray-500">{helperText}</p>}

      {!notConfigured && publishStatus?.configured && publishStatus.status && publishStatus.created_at && (
        <p className="text-xs text-gray-500 max-w-sm sm:text-right" role="status">
          Última publicación {formatRelativeTime(publishStatus.created_at)}: {runLabel(publishStatus)}
          {publishStatus.html_url && (
            <>
              {' · '}
              <a
                href={publishStatus.html_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-600 hover:text-blue-700 hover:underline"
              >
                Ver detalle
              </a>
            </>
          )}
        </p>
      )}

      {leftOut && leftOut.length > 0 && (
        <details
          open={leftOut.some((item) => item.isNew)}
          className="w-full max-w-sm rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900"
        >
          <summary className="cursor-pointer font-medium">
            {leftOut.length === 1
              ? '1 producto no salió con su precio'
              : `${leftOut.length} productos no salieron con su precio`}
          </summary>
          <ul className="mt-2 max-h-64 space-y-2 overflow-y-auto">
            {leftOut.map((item) => (
              <li key={item.key}>
                <Link to={`/product-admin/${item.productId}`} className="font-medium underline">
                  {item.title}
                </Link>
                {item.isNew && <span className="ml-1 rounded bg-amber-200 px-1">nuevo</span>}
                <div>{item.why}</div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
};

export default PublishStorefrontButton;
