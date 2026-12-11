// «Actividad»: records each admin session (rrweb) and every error the person
// sees, so Jared can replay what happened and fix it later. Backend:
// impag-quot routes/audit.py; plan: impag-quot docs/AUDIT_LOG_PLAN.md.
//
// Rules: nothing here may ever show an error, block a click or slow the app.
// Uploads are async and retried; when the backend is down the buffer is capped
// and the oldest pieces are dropped. Passwords are masked by rrweb.

import type { eventWithTime } from '@rrweb/types';

// rrweb is loaded after login, in its own chunk: the first screen stays light.
type RecordFn = typeof import('@rrweb/record').record;
let record: RecordFn | null = null;
let loadingRecord: Promise<RecordFn | null> | null = null;
function loadRecord(): Promise<RecordFn | null> {
  if (!loadingRecord) {
    loadingRecord = import('@rrweb/record')
      .then((m) => (record = m.record))
      .catch(() => {
        loadingRecord = null;
        return null;
      });
  }
  return loadingRecord;
}

const API_BASE: string = import.meta.env.VITE_API_BASE_URL || '';
const SESSION_KEY = 'impag_replay_session';
const IDLE_MS = 30 * 60 * 1000; // a new recording after 30 min without activity
const FLUSH_MS = 15_000;
const FLUSH_CHARS = 300_000; // ~300 KB of JSON → upload early
const MAX_PENDING_BYTES = 3 * 1024 * 1024;
const MAX_ERRORS_PER_SESSION = 200;

// apiRequest marks its own fetches so the fetch wrapper doesn't report its
// errors a second time (apiRequest reports them with the message it showed).
export const API_MARK = '__impagApiRequest';

type Pending = { sessionId: string; seq: number; body: BodyInit; size: number; gz: boolean; firstTs: number; lastTs: number; url: string };
type Unsent = { sessionId: string; seq: number; text: string; firstTs: number; lastTs: number; url: string };
const UNSENT_KEY = 'impag_replay_unsent';
const MAX_UNSENT_CHARS = 1_500_000;

type SessionState = { id: string; seq: number; last: number; email: string };

export type ClientErrorKind =
  | 'api_error'
  | 'network_error'
  | 'js_error'
  | 'unhandled_rejection'
  | 'screen_crash'
  | 'toast'
  | 'alert'
  | 'session_expired'
  | 'blocked'
  | 'form_error';

export type ClientError = {
  kind: ClientErrorKind;
  message: string;
  status?: number;
  method?: string;
  endpoint?: string;
  clientRequestId?: string;
  detail?: Record<string, unknown>;
};

let email: string | null = null;
let session: SessionState | null = null;
let stopRecording: (() => void) | undefined;
let paused = false;
let buffer: eventWithTime[] = [];
let bufferChars = 0;
const pending: Pending[] = [];
let uploading = false;
let flushTimer: ReturnType<typeof setInterval> | undefined;
const errorQueue: (ClientError & { ts: number; url: string })[] = [];
let errorTimer: ReturnType<typeof setTimeout> | undefined;
let errorsThisSession = 0;
const recentErrors: { key: string; at: number }[] = [];
let installed = false;

// ------------------------------------------------------------------ helpers

export function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = new Uint8Array(16);
  (typeof crypto !== 'undefined' ? crypto : { getRandomValues: (a: Uint8Array) => a.map(() => Math.floor(Math.random() * 256)) }).getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function token(): string | null {
  try {
    return localStorage.getItem('google_token');
  } catch {
    return null;
  }
}

function readSession(): SessionState | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as SessionState) : null;
  } catch {
    return null;
  }
}

function saveSession() {
  if (!session) return;
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    /* private mode: memory only */
  }
}

/** Same tab, same person, active in the last 30 min → same recording. */
function ensureSession(forEmail: string): SessionState {
  const now = Date.now();
  if (session && session.email === forEmail && now - session.last < IDLE_MS) return session;
  const stored = readSession();
  if (stored && stored.email === forEmail && now - stored.last < IDLE_MS && /^[0-9a-f-]{36}$/.test(stored.id)) {
    session = stored;
  } else {
    session = { id: newId(), seq: 0, last: now, email: forEmail };
    errorsThisSession = 0;
  }
  saveSession();
  return session;
}

export function currentReplaySessionId(): string | null {
  return session && email ? session.id : null;
}

function isApiUrl(url: string): boolean {
  if (API_BASE) return url.startsWith(API_BASE);
  return url.startsWith('/') && !url.startsWith('//');
}

function isAuditUrl(url: string): boolean {
  return url.includes('/audit/replay/') || url.includes('/audit/client-events');
}

function pathOf(url: string): string {
  const rest = API_BASE && url.startsWith(API_BASE) ? url.slice(API_BASE.length) : url;
  return rest.slice(0, 500);
}

async function gzip(text: string): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ recording

function onEvent(event: eventWithTime) {
  buffer.push(event);
  // Cheap size estimate; exact JSON only at flush time.
  bufferChars += event.type === 2 ? 200_000 : 300;
  if (session) session.last = Date.now();
  if (bufferChars >= FLUSH_CHARS) void flush();
}

function startRecorder() {
  if (stopRecording || paused || !email) return;
  if (!record) {
    void loadRecord().then((r) => r && startRecorder());
    return;
  }
  try {
    stopRecording = record({
      emit: onEvent,
      maskInputOptions: { password: true },
      blockClass: 'rr-block',
      maskTextClass: 'rr-mask',
      sampling: { mousemove: 100, scroll: 150, input: 'last', media: 800 },
      inlineImages: false,
      collectFonts: false,
      recordCanvas: false,
      // Fresh full snapshot every 10 min so a long session can start playing
      // from the middle without replaying everything before it.
      checkoutEveryNms: 10 * 60 * 1000,
    });
  } catch (err) {
    console.warn('Actividad: no se pudo iniciar la grabación', err);
    stopRecording = undefined;
  }
}

function stopRecorder() {
  try {
    stopRecording?.();
  } catch {
    /* ignore */
  }
  stopRecording = undefined;
}

async function packBuffer(compress: boolean) {
  if (!buffer.length || !session) return;
  const events = buffer;
  buffer = [];
  bufferChars = 0;
  const text = JSON.stringify(events);
  const zipped = compress ? await gzip(text) : null;
  const seq = session.seq++;
  saveSession();
  const body: BodyInit = zipped ? new Blob([zipped]) : text;
  pending.push({
    sessionId: session.id,
    seq,
    body,
    size: zipped ? zipped.byteLength : text.length,
    gz: !!zipped,
    firstTs: events[0].timestamp,
    lastTs: events[events.length - 1].timestamp,
    url: location.href.slice(0, 1500),
  });
  // Backend down for a long time: keep the newest 3 MB.
  let total = pending.reduce((n, p) => n + p.size, 0);
  while (total > MAX_PENDING_BYTES && pending.length > 1) {
    total -= pending.shift()!.size;
  }
}

async function sendPending() {
  if (uploading) return;
  const auth = token();
  if (!auth && import.meta.env.VITE_DISABLE_AUTH !== 'true') return;
  uploading = true;
  try {
    while (pending.length) {
      const item = pending[0];
      const params = new URLSearchParams({
        seq: String(item.seq),
        gz: item.gz ? '1' : '0',
        first_ts: String(item.firstTs),
        last_ts: String(item.lastTs),
        url: item.url,
      });
      const res = await nativeFetch(`${API_BASE}/audit/replay/${item.sessionId}/chunk?${params}`, {
        method: 'POST',
        headers: {
          ...(auth ? { Authorization: `Bearer ${auth}` } : {}),
          'Content-Type': item.gz ? 'application/octet-stream' : 'application/json',
        },
        body: item.body,
      });
      // 4xx (bad piece, no permission) won't get better on retry: drop it.
      if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 401 && res.status !== 429)) {
        pending.shift();
      } else {
        break;
      }
    }
  } catch {
    /* offline: retried on the next tick */
  } finally {
    uploading = false;
  }
}

export async function flush() {
  try {
    await packBuffer(true);
    await sendPending();
  } catch {
    /* never surface */
  }
}

// Closing or reloading the tab: a fetch can't outlive the page here (the API
// is cross-origin with an Authorization header, and Chrome drops keepalive
// requests that need a CORS preflight). So the last seconds are written to
// localStorage synchronously and uploaded on the next start.
function saveUnsent() {
  if (!buffer.length || !session) return;
  try {
    const events = buffer;
    const item: Unsent = {
      sessionId: session.id,
      seq: session.seq++,
      text: JSON.stringify(events),
      firstTs: events[0].timestamp,
      lastTs: events[events.length - 1].timestamp,
      url: location.href.slice(0, 1500),
    };
    buffer = [];
    bufferChars = 0;
    saveSession();
    const list: Unsent[] = JSON.parse(localStorage.getItem(UNSENT_KEY) || '[]');
    list.push(item);
    let total = list.reduce((n, u) => n + u.text.length, 0);
    while (total > MAX_UNSENT_CHARS && list.length > 1) total -= list.shift()!.text.length;
    if (total <= MAX_UNSENT_CHARS) localStorage.setItem(UNSENT_KEY, JSON.stringify(list));
  } catch {
    /* storage full or blocked: those seconds are lost */
  }
}

function restoreUnsent() {
  try {
    const list: Unsent[] = JSON.parse(localStorage.getItem(UNSENT_KEY) || '[]');
    localStorage.removeItem(UNSENT_KEY);
    for (const u of list) {
      if (!/^[0-9a-f-]{36}$/.test(u.sessionId) || typeof u.text !== 'string') continue;
      pending.push({ sessionId: u.sessionId, seq: u.seq, body: u.text, size: u.text.length, gz: false, firstTs: u.firstTs, lastTs: u.lastTs, url: u.url });
    }
  } catch {
    /* ignore */
  }
}

// ------------------------------------------------------------------ errors

export function reportClientError(err: ClientError) {
  try {
    if (!err.message) return;
    const key = `${err.kind === 'toast' ? 'msg' : err.kind}|${err.message}|${err.method || ''} ${err.endpoint || ''}`;
    const now = Date.now();
    while (recentErrors.length && now - recentErrors[0].at > 5000) recentErrors.shift();
    // The toast that repeats the API error the person just got, StrictMode
    // double effects, render loops: one report is enough.
    const msgKey = `msg|${err.message}`;
    if (recentErrors.some((r) => r.key === key || (err.kind === 'toast' && r.key === msgKey))) return;
    recentErrors.push({ key, at: now }, { key: msgKey, at: now });
    if (errorsThisSession >= MAX_ERRORS_PER_SESSION) return;
    errorsThisSession += 1;

    const entry = { ...err, message: err.message.slice(0, 1000), ts: now, url: location.href.slice(0, 1500) };
    errorQueue.push(entry);
    try {
      if (stopRecording && record) record.addCustomEvent('impag-error', { kind: err.kind, message: entry.message, status: err.status });
    } catch {
      /* ignore */
    }
    if (errorTimer) clearTimeout(errorTimer);
    errorTimer = setTimeout(() => void sendErrors(), 1000);
  } catch {
    /* never surface */
  }
}

async function sendErrors() {
  const auth = token();
  if (!errorQueue.length || (!auth && import.meta.env.VITE_DISABLE_AUTH !== 'true')) return;
  const batch = errorQueue.splice(0, 50);
  try {
    const res = await nativeFetch(`${API_BASE}/audit/client-events`, {
      method: 'POST',
      headers: { ...(auth ? { Authorization: `Bearer ${auth}` } : {}), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        session_id: currentReplaySessionId(),
        events: batch.map((e) => ({
          kind: e.kind,
          message: e.message,
          ts: e.ts,
          url: e.url,
          status: e.status,
          method: e.method,
          endpoint: e.endpoint,
          client_request_id: e.clientRequestId,
          detail: e.detail,
        })),
      }),
      keepalive: true,
    });
    if (!res.ok && res.status >= 500) errorQueue.unshift(...batch);
  } catch {
    errorQueue.unshift(...batch.slice(0, 50));
  }
  if (errorQueue.length) errorTimer = setTimeout(() => void sendErrors(), 5000);
  // Save the seconds around the error now, not in 15 s.
  setTimeout(() => void flush(), 2000);
}

// ------------------------------------------------------------------ global capture

let nativeFetch: typeof fetch = (...args) => fetch(...args);

function stackOf(value: unknown): string | undefined {
  return value instanceof Error && value.stack ? value.stack.slice(0, 4000) : undefined;
}

function messageOf(value: unknown): string {
  if (value instanceof Error) return value.message || value.name;
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value).slice(0, 500);
  } catch {
    return String(value);
  }
}

const NOISE = [/ResizeObserver loop/i, /^Script error\.?$/i];

/** Once, at startup (main.tsx): fetch headers, JS errors, alert(). */
export function installActivityCapture() {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  const original = window.fetch.bind(window);
  nativeFetch = original;
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!isApiUrl(url) || isAuditUrl(url)) return original(input, init);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    const sid = currentReplaySessionId();
    if (sid) headers.set('X-Replay-Session', sid);
    if (!headers.has('X-Client-Request-Id')) headers.set('X-Client-Request-Id', newId());
    const viaApiRequest = Boolean(init && (init as Record<string, unknown>)[API_MARK]);
    const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    let res: Response;
    try {
      res = await original(input, { ...init, headers });
    } catch (err) {
      if (!viaApiRequest) {
        reportClientError({ kind: 'network_error', message: 'Sin conexión con el servidor', method, endpoint: pathOf(url) });
      }
      throw err;
    }
    if (!res.ok && !viaApiRequest) {
      let body = '';
      try {
        body = (await res.clone().text()).slice(0, 1000);
      } catch {
        /* ignore */
      }
      let detail = body;
      try {
        const parsed = JSON.parse(body);
        detail = typeof parsed?.detail === 'string' ? parsed.detail : body;
      } catch {
        /* not JSON */
      }
      reportClientError({
        kind: res.status === 401 ? 'session_expired' : 'api_error',
        message: detail || `Error ${res.status}`,
        status: res.status,
        method,
        endpoint: pathOf(url),
        clientRequestId: headers.get('X-Client-Request-Id') || undefined,
        detail: { server: body },
      });
    }
    return res;
  };

  window.addEventListener('error', (e: ErrorEvent) => {
    const message = e.message || messageOf(e.error);
    if (!message || NOISE.some((re) => re.test(message))) return;
    reportClientError({
      kind: 'js_error',
      message,
      detail: { stack: stackOf(e.error), source: `${e.filename || ''}:${e.lineno || ''}:${e.colno || ''}` },
    });
  });
  window.addEventListener('unhandledrejection', (e: PromiseRejectionEvent) => {
    const message = messageOf(e.reason);
    if (!message || NOISE.some((re) => re.test(message))) return;
    reportClientError({ kind: 'unhandled_rejection', message, detail: { stack: stackOf(e.reason) } });
  });

  if (typeof window.alert === 'function') {
    const originalAlert = window.alert.bind(window);
    window.alert = (message?: unknown) => {
      reportClientError({ kind: 'alert', message: messageOf(message ?? '') });
      originalAlert(message as string);
    };
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flush();
  });
  window.addEventListener('pagehide', saveUnsent);
  window.addEventListener('online', () => {
    void sendPending();
    void sendErrors();
  });
}

// ------------------------------------------------------------------ lifecycle

/** After login (and on every reload while logged in). */
export function startActivity(userEmail: string) {
  if (email === userEmail && (stopRecording || paused)) return;
  if (email && email !== userEmail) stopActivity();
  email = userEmail;
  ensureSession(userEmail);
  restoreUnsent();
  startRecorder();
  void sendPending();
  if (!flushTimer) {
    flushTimer = setInterval(() => {
      if (session && Date.now() - session.last >= IDLE_MS && stopRecording) {
        // Idle 30 min: close this recording; the next activity starts a new one.
        void flush().then(() => {
          stopRecorder();
          if (email) {
            session = null;
            ensureSession(email);
            startRecorder();
          }
        });
        return;
      }
      void flush();
      void sendErrors();
    }, FLUSH_MS);
  }
}

/** Logout: send what's left and stop. */
export function stopActivity() {
  stopRecorder();
  void flush();
  if (flushTimer) clearInterval(flushTimer);
  flushTimer = undefined;
  email = null;
  session = null;
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

/** «Actividad» screens are not recorded (no recording of the player). */
export function setActivityPaused(value: boolean) {
  if (paused === value) return;
  paused = value;
  if (value) {
    stopRecorder();
    void flush();
  } else {
    startRecorder();
  }
}
