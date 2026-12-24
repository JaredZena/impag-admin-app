import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { apiRequest } from '@/utils/api';
import type { OnlinePriceItem, OnlinePrices } from '@/utils/onlinePrices';
import OnlinePricesPage from '../OnlinePricesPage';

vi.mock('@/utils/api', () => ({ apiRequest: vi.fn() }));
const api = vi.mocked(apiRequest);

const item = (over: Partial<OnlinePriceItem>): OnlinePriceItem => ({
  id: 1, name: 'Bomba solar', sku: 'B1', unit: 'PIEZA', category_id: 7, category: 'Bombeo', iva: true, cost: 1000,
  cost_supplier: 'VDE', cost_currency: 'MXN', suppliers: [], sale_price: null, sale_floor: null, alert: null,
  commission_pct: 0.15, min_profit_pct: 0.15, rule: null, public_price: 1716, price: 1479.31, commission_amount: 257.4,
  shipping_amount: 0, fee_amount: 0, profit: 221.91, profit_pct: 0.15, suggested_public_price: 1716, status: 'ok', thin: false, ...over,
});
const data = (over: Partial<OnlinePrices> = {}): OnlinePrices => ({
  settings: { platform_name: 'Mercado Libre', commission_pct: 0.15, commission_by_category: {}, fixed_fee: 0, shipping_payer: 'cliente', shipping_cost: null, min_profit_pct: 0.15, round_to: 1 },
  missing: [], without_cost: 3, usd_mxn: null, updated: { updated_at: null, updated_by: null },
  alerts: { below_cost: 1, units: 0, below_margin: 0, thin: 0 },
  items: [item({}), item({ id: 2, name: 'Malla sombra', category_id: 8, category: 'Mallas', sale_price: 90, cost: 100, alert: 'below_cost' })],
  ...over,
});
const show = (url = '/precios-en-linea') => render(<MemoryRouter initialEntries={[url]}><OnlinePricesPage /></MemoryRouter>);
const sent = () => JSON.parse(String((api.mock.calls.at(-1)![1] as RequestInit).body));

beforeEach(() => { api.mockReset(); api.mockResolvedValue({ data: data() }); });
afterEach(cleanup);

test('lists prices; search and the alert filter narrow them', async () => {
  show();
  expect(await screen.findAllByTestId('price-row')).toHaveLength(2);
  expect(screen.getAllByText('$1,716.00')).toHaveLength(2);
  fireEvent.change(screen.getByLabelText('Buscar producto'), { target: { value: 'solares bomba' } });
  expect(screen.getAllByTestId('price-row')).toHaveLength(1);
  fireEvent.change(screen.getByLabelText('Buscar producto'), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: /Venta abajo del costo/ }));
  expect(within(screen.getByTestId('price-row')).getByText(/está abajo del costo/)).toBeTruthy();
});

test('the link from Hoy opens already filtered', async () => {
  show('/precios-en-linea?ver=below_cost');
  expect(await screen.findAllByTestId('price-row')).toHaveLength(1);
});

test('first visit asks for the rules and saves them', async () => {
  const empty = data({ missing: ['commission', 'shipping_payer'] });
  empty.settings = { ...empty.settings, commission_pct: null, shipping_payer: null };
  api.mockResolvedValueOnce({ data: empty });
  show();
  expect(await screen.findByText(/falta la comisión y quién paga el envío/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Comisión (%)'), { target: { value: '90' } });
  fireEvent.click(screen.getByText('Guardar reglas'));
  expect(screen.getByRole('alert').textContent).toContain('0 a 60%');
  expect(api).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByLabelText('Comisión (%)'), { target: { value: '17.5%' } });
  fireEvent.change(screen.getByLabelText('¿Quién paga el envío?'), { target: { value: 'impag' } });
  fireEvent.change(screen.getByLabelText('Envío por pieza ($)'), { target: { value: '$1,250' } });
  fireEvent.click(screen.getByText('Guardar reglas'));
  fireEvent.click(screen.getByText('Guardando…'));
  await screen.findByText('Cambiar reglas');
  expect(api).toHaveBeenCalledTimes(2);
  expect(sent()).toMatchObject({ commission_pct: 0.175, shipping_payer: 'impag', shipping_cost: 1250, min_profit_pct: 0.15 });
});

test('a product exception is saved and its row changes', async () => {
  show();
  fireEvent.click(await screen.findByLabelText('Ajustar Bomba solar'));
  const dialog = screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('Precio fijo ($ con IVA)'), { target: { value: '1,200' } });
  api.mockResolvedValueOnce({ data: { item: item({ public_price: 1200, status: 'manual', thin: true, profit: -145.52, profit_pct: -0.14, rule: { public_price: 1200 } }), settings: data().settings, missing: [] } });
  fireEvent.click(within(dialog).getByText('Guardar'));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(sent()).toEqual({ public_price: 1200 });
  expect(screen.getByText(/Pierde \$145.52/)).toBeTruthy();
});

test('a failed save keeps the dialog open with what was typed', async () => {
  show();
  fireEvent.click(await screen.findByLabelText('Ajustar Bomba solar'));
  fireEvent.change(screen.getByLabelText('Nota'), { target: { value: 'hola' } });
  api.mockRejectedValueOnce(new Error('Sin conexión'));
  fireEvent.click(screen.getByText('Guardar'));
  expect((await screen.findByRole('alert')).textContent).toBe('Sin conexión');
  expect((screen.getByLabelText('Nota') as HTMLInputElement).value).toBe('hola');
});

test('load error offers a retry', async () => {
  api.mockRejectedValueOnce(new Error('Sin conexión'));
  show();
  fireEvent.click(await screen.findByText('Reintentar'));
  expect(await screen.findAllByTestId('price-row')).toHaveLength(2);
});
