import { beforeEach, expect, test, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import OnlineSaleControl from '../OnlineSaleControl';
import type { PriceHold } from '@/utils/onlineSale';

const mocks = vi.hoisted(() => ({ holds: [] as unknown[], confirmPrice: vi.fn() }));

vi.mock('@/components/ui/notification', () => ({ useNotifications: () => ({ addNotification: vi.fn() }) }));
vi.mock('@/hooks/useSaleStatus', () => ({
  useSaleStatus: () => [{ handle: 'malacate', buyable: false, reasons: ['not_verified', 'disabled'] }],
  usePriceHolds: () => mocks.holds,
}));
vi.mock('@/utils/onlineSaleApi', () => ({ saveOnlineSale: vi.fn(), confirmPrice: mocks.confirmPrice }));

beforeEach(() => {
  mocks.holds = [];
  mocks.confirmPrice.mockReset();
});

const onlineSale = {
  enabled: true,
  unit_label: 'pieza',
  delivery: ['recoger' as const],
  min_qty: 1,
  max_qty: 50,
  stock_status: 'in_stock' as const,
  updated_by: 'hernan@impag.mx',
  updated_at: '2026-11-25T12:00:00Z',
};

test('the blocked badge names the minimum price from the row (#962 on 11-26)', () => {
  render(
    <OnlineSaleControl
      productId={962}
      price={2500}
      floor={2924.27}
      margin={0.25}
      iva
      onlineSale={onlineSale}
      storeHandle="malacate"
      storeTitle="Malacate"
      onSaved={() => {}}
    />,
  );
  expect(
    screen.getByText(
      'No se puede vender: el precio $2,500.00 está abajo del mínimo $2,924.27 (costo ÷ 0.75: 25% de margen sobre el precio, 33.3% arriba del costo); sube el precio o baja el Margen por defecto',
    ),
  ).toBeInTheDocument();
});

const bigChange: PriceHold = { handle: 'alambre', kind: 'large_change', store_price: 91.96, price: 1250, floor: 470.59 };
const row = (props: Partial<React.ComponentProps<typeof OnlineSaleControl>> = {}) => (
  <OnlineSaleControl
    productId={51}
    price={1250}
    floor={470.59}
    margin={0.15}
    iva
    onlineSale={onlineSale}
    storeHandle="alambre"
    storeTitle="Alambre"
    onSaved={() => {}}
    {...props}
  />
);

const openConfirm = () => fireEvent.click(screen.getByRole('button', { name: /^Confirmar \$/ }));
const yes = () => fireEvent.click(screen.getByRole('button', { name: 'Confirmar precio' }));

test('a held large change says why, and confirming it needs the unit (#51, 12-19)', async () => {
  mocks.holds = [bigChange];
  const saved = { ...onlineSale, unit_label: 'rollo de 10 kg', confirmed_price: 1250 };
  mocks.confirmPrice.mockResolvedValue({ id: 51, online_sale: saved });
  const onSaved = vi.fn();
  const view = render(row({ onSaved }));
  expect(screen.getByText(/la página tenía \$91\.96 y ahora dice \$1,250\.00/)).toBeInTheDocument();
  openConfirm();
  yes();
  expect(screen.getByRole('alert')).toHaveTextContent('Elige la unidad');
  expect(mocks.confirmPrice).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'rollo' }));
  expect(screen.getByText(/Escribe cuánto trae/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Se vende por'), { target: { value: ' rollo de 10 kg ' } });
  expect(screen.getByTestId('customer-preview')).toHaveTextContent('$1,450.00 con IVA por rollo de 10 kg');
  yes();
  fireEvent.click(screen.getByRole('button', { name: 'Guardando…' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved));
  expect(mocks.confirmPrice).toHaveBeenCalledTimes(1);
  expect(mocks.confirmPrice).toHaveBeenCalledWith(51, { price: 1250, unit_label: 'rollo de 10 kg', min_qty: 1, max_qty: 50 });
  expect(screen.queryByRole('dialog')).toBeNull();
  view.rerender(row({ onlineSale: saved }));
  expect(screen.getByText('Precio confirmado: pulsa Publicar')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Confirmar/ })).toBeNull();
});

test('keeping the same unit warns, and the smallest order is spelled out (#850)', () => {
  mocks.holds = [{ handle: 'geo', kind: 'large_change', store_price: 950, price: 8189.66, floor: 626.97 }];
  render(row({ price: 8189.66, onlineSale: { ...onlineSale, unit_label: 'metro', min_qty: 10, max_qty: 99 } }));
  openConfirm();
  expect(screen.queryByTestId('customer-preview')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'metro' }));
  expect(screen.getByText(/la página ya vendía por metro a \$1,102\.00/)).toBeInTheDocument();
  expect(screen.getByTestId('customer-preview')).toHaveTextContent('Lo menos que puede comprar son 10: $95,000.10');
  fireEvent.click(screen.getByRole('button', { name: 'rollo' }));
  expect(screen.queryByText(/ya vendía por/)).toBeNull();
  fireEvent.change(screen.getByLabelText('Mínimo por pedido'), { target: { value: '100' } });
  yes();
  expect(screen.getByRole('alert')).toHaveTextContent('La cantidad mínima no puede ser mayor');
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('a failed confirm keeps the dialog and what was typed', async () => {
  mocks.holds = [bigChange];
  mocks.confirmPrice.mockRejectedValue(new Error('El precio cambió'));
  render(row());
  openConfirm();
  fireEvent.change(screen.getByLabelText('Se vende por'), { target: { value: 'caja' } });
  yes();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Confirmar precio' })).toBeEnabled());
  expect(screen.getByLabelText('Se vende por')).toHaveValue('caja');
});

test('a hold about an older price offers nothing to confirm', () => {
  mocks.holds = [bigChange];
  render(row({ price: 1300 }));
  expect(screen.queryByRole('button', { name: /Confirmar/ })).toBeNull();
});

test('a placeholder price asks for the real one, never to confirm it', () => {
  mocks.holds = [{ ...bigChange, kind: 'placeholder', price: 86206.9 }];
  render(row({ price: 86206.9, floor: null }));
  expect(screen.getByText(/precio provisional; pon el precio real/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Confirmar/ })).toBeNull();
});

test('a price under the minimum is explained even with the switch off (FIX 10E, 12-21)', () => {
  mocks.holds = [{ handle: 'fix10e', kind: 'below_floor', store_price: 3900, price: 2413.79, floor: 2988.41 }];
  render(row({ price: 2413.79, floor: 2988.41, onlineSale: null }));
  expect(screen.getByText(/no tomó el precio \$2,413\.79 porque está abajo del mínimo \$2,988\.41/)).toBeInTheDocument();
});
