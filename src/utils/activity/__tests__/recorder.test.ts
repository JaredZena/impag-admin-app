import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// The recorder wraps window.fetch once; give it a fake network first.
const calls: { url: string; init?: RequestInit }[] = [];
const fakeFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  calls.push({ url, init });
  if (url.includes('/boom')) return new Response(JSON.stringify({ detail: 'El precio está abajo del mínimo' }), { status: 409 });
  return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
});

const API = import.meta.env.VITE_API_BASE_URL || '';
const shownAlert = vi.fn();

describe('activity recorder', () => {
  beforeAll(async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    window.fetch = fakeFetch as unknown as typeof fetch;
    window.alert = shownAlert as unknown as typeof window.alert;
    localStorage.setItem('google_token', 'impag1.x.y');
    const { installActivityCapture } = await import('../recorder');
    installActivityCapture();
  });
  afterAll(() => {
    vi.useRealTimers();
  });

  it('tags API calls with a request id and leaves other sites alone', async () => {
    await window.fetch(`${API}/products/1`);
    const api = calls.at(-1)!;
    expect(new Headers(api.init?.headers).get('X-Client-Request-Id')).toMatch(/^[0-9a-f-]{36}$/);
    await window.fetch('https://example.com/x');
    expect(calls.at(-1)!.init?.headers).toBeUndefined();
  });

  it('reports a failed raw fetch once, and the toast repeating it is not stored again', async () => {
    const { reportClientError } = await import('../recorder');
    calls.length = 0;
    await window.fetch(`${API}/boom`, { method: 'PUT' });
    reportClientError({ kind: 'toast', message: 'El precio está abajo del mínimo' });
    await vi.advanceTimersByTimeAsync(1500);
    const sent = calls.filter((c) => c.url.endsWith('/audit/client-events'));
    expect(sent).toHaveLength(1);
    const body = JSON.parse(String(sent[0].init?.body));
    expect(body.events).toHaveLength(1);
    expect(body.events[0]).toMatchObject({ kind: 'api_error', status: 409, method: 'PUT', endpoint: '/boom' });
    expect(body.events[0].client_request_id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('apiRequest errors carry the message the person saw', async () => {
    const { apiRequest } = await import('../../api');
    await vi.advanceTimersByTimeAsync(6000); // past the 5 s repeat window of the last test
    calls.length = 0;
    await expect(apiRequest('/boom', { method: 'POST' })).rejects.toThrow('abajo del mínimo');
    await vi.advanceTimersByTimeAsync(1500);
    const sent = calls.filter((c) => c.url.endsWith('/audit/client-events'));
    // the fetch wrapper skips it (apiRequest reports it itself) → exactly one
    const events = sent.flatMap((c) => JSON.parse(String(c.init?.body)).events);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ kind: 'api_error', message: 'El precio está abajo del mínimo', method: 'POST' });
  });

  it('alert() is captured and still shown', async () => {
    calls.length = 0;
    window.alert('La cuenta x no tiene acceso');
    expect(shownAlert).toHaveBeenCalledWith('La cuenta x no tiene acceso');
    await vi.advanceTimersByTimeAsync(1500);
    const events = calls
      .filter((c) => c.url.endsWith('/audit/client-events'))
      .flatMap((c) => JSON.parse(String(c.init?.body)).events);
    expect(events).toMatchObject([{ kind: 'alert', message: 'La cuenta x no tiene acceso' }]);
  });
});
