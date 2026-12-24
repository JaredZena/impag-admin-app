import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { apiRequest } from '@/utils/api';
import { refreshStoreFiles } from '@/hooks/useStoreFile';
import { useSaleStatus } from '@/hooks/useSaleStatus';
import PublishStorefrontButton from '../PublishStorefrontButton';

vi.mock('@/utils/api', () => ({ apiRequest: vi.fn(), ApiError: class extends Error {} }));
vi.mock('@/components/ui/notification', () => ({ useNotifications: () => ({ addNotification: vi.fn() }) }));

const NOW = new Date('2026-12-24T18:00:00Z');
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
const ran = (extra = {}) => ({
  configured: true, status: 'completed', conclusion: 'success', created_at: ago(30), html_url: 'run/1', site: 'live', ...extra,
});

let status: Record<string, unknown>;
let files: Record<string, unknown>;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  status = ran();
  files = {
    'sale-status.json': {
      51: [{ handle: 'alambre', buyable: false, reasons: ['not_verified'] }],
      863: [{ handle: 'malla', buyable: true, reasons: [] }],
      900: [{ handle: 'apagado', buyable: false, reasons: ['disabled'] }],
    },
    'price-holds.json': { 51: [{ handle: 'alambre', kind: 'large_change', store_price: 91.96, price: 1250, floor: 470 }] },
    'backend-links.json': { 51: [{ handle: 'alambre', title: 'Alambre zig zag' }], 863: [{ handle: 'malla', title: 'Malla' }] },
  };
  refreshStoreFiles();
  vi.mocked(apiRequest).mockReset();
  vi.mocked(apiRequest).mockImplementation(async (path: string) => (path.endsWith('publish-status') ? { ...status } : {}));
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(files[url.split('/').pop()!] ?? {}))));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const tick = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const Row = () => <p>malla se vende: {String(useSaleStatus(863)?.[0]?.buyable)}</p>;
const show = async () => {
  render(<MemoryRouter><PublishStorefrontButton /><Row /></MemoryRouter>);
  await tick();
};
const publish = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Publicar en tienda' }));
  fireEvent.click(screen.getByRole('button', { name: 'Sí' }));
  await tick();
};

test('it only says «ya está en la tienda» when it is, then lists what stayed out', async () => {
  await show();
  expect(screen.getByRole('status')).toHaveTextContent('ya está en la tienda');
  await publish();
  expect(screen.getByRole('button', { name: 'Publicando…' })).toBeDisabled();

  // GitHub still answers with the previous run, started moments ago.
  status = ran({ created_at: ago(0.5) });
  await tick(10_000);
  expect(screen.getByRole('button', { name: 'Publicando…' })).toBeDisabled();

  status = ran({ html_url: 'run/2', created_at: ago(0), site: 'deploying' });
  await tick(10_000);
  expect(screen.getByRole('button', { name: 'Actualizando la tienda…' })).toBeDisabled();
  expect(screen.getByRole('status')).not.toHaveTextContent('ya está');
  expect(screen.queryByText(/no salieron/)).toBeNull();

  files['sale-status.json'] = {
    ...(files['sale-status.json'] as object),
    863: [{ handle: 'malla', buyable: false, reasons: ['not_verified'] }],
  };
  status = ran({ html_url: 'run/2', created_at: ago(0) });
  await tick(10_000);
  await tick();
  expect(screen.getByRole('status')).toHaveTextContent('ya está en la tienda');
  expect(screen.getByRole('button', { name: 'Publicar en tienda' })).toBeEnabled();
  expect(screen.getByText('2 productos no salieron con su precio')).toBeInTheDocument();
  const items = screen.getAllByRole('listitem');
  expect(items[0]).toHaveTextContent('Mallanuevo');
  expect(items[1]).toHaveTextContent('la página tenía $91.96 y ahora dice $1,250.00');
  expect(items[1]).not.toHaveTextContent('nuevo');
  expect(screen.getByRole('link', { name: 'Alambre zig zag' })).toHaveAttribute('href', '/product-admin/51');
  expect(screen.queryByText(/apagado/)).toBeNull();
  // The rows on screen read the new files without a reload.
  expect(screen.getByText('malla se vende: false')).toBeInTheDocument();
});

test('a run with nothing new says so', async () => {
  await show();
  await publish();
  status = ran({ html_url: 'run/2', created_at: ago(0), site: 'unchanged' });
  await tick(10_000);
  expect(screen.getByRole('status')).toHaveTextContent('no había nada nuevo que publicar');
});

test('a failed run and a store that never updates say what to do, and let them try again', async () => {
  status = ran({ conclusion: 'failure', site: null });
  await show();
  expect(screen.getByRole('status')).toHaveTextContent('falló; publica otra vez');
  await publish();
  status = ran({ html_url: 'run/2', created_at: ago(0), site: 'deploying' });
  await tick(10_000);
  expect(screen.getByRole('button', { name: 'Actualizando la tienda…' })).toBeDisabled();
  await tick(10 * 60_000 + 10_000);
  expect(screen.getByRole('status')).toHaveTextContent('la tienda no se actualizó, avísale a Jared');
  expect(screen.getByRole('button', { name: 'Publicar en tienda' })).toBeEnabled();
});

test('an old run that never reached the store does not block the button', async () => {
  status = ran({ site: 'deploying', created_at: ago(45) });
  await show();
  expect(screen.getByRole('status')).toHaveTextContent('la tienda no se actualizó, avísale a Jared');
  expect(screen.getByRole('button', { name: 'Publicar en tienda' })).toBeEnabled();
});
