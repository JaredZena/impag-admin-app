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

test('a held large change says why and one click confirms that price (#51, 12-19)', async () => {
  mocks.holds = [bigChange];
  const saved = { ...onlineSale, confirmed_price: 1250 };
  mocks.confirmPrice.mockResolvedValue({ id: 51, online_sale: saved });
  const onSaved = vi.fn();
  const view = render(row({ onSaved }));
  expect(screen.getByText(/la página tenía \$91\.96 y ahora dice \$1,250\.00/)).toBeInTheDocument();
  expect(screen.queryByText(/pulsa Publicar \(si sigue igual/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar $1,250.00' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved));
  expect(mocks.confirmPrice).toHaveBeenCalledWith(51, 1250);
  view.rerender(row({ onlineSale: saved }));
  expect(screen.getByText('Precio confirmado: pulsa Publicar')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Confirmar/ })).toBeNull();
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
