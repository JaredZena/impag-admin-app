import { describe, expect, test } from 'vitest';
import { alertText, matchesFilter, matchesSearch, parseMoney, parsePct, pctText, sortItems, toCsv, type OnlinePriceItem } from '@/utils/onlinePrices';

const item = (over: Partial<OnlinePriceItem> = {}): OnlinePriceItem => ({
  id: 1, name: 'Bomba Solar Sumergible 1 HP', sku: 'BOM-1', unit: 'PIEZA', category_id: 7, category: 'Equipos de Bombeo',
  iva: true, cost: 1000, cost_supplier: 'Villarreal', cost_currency: 'MXN', suppliers: [], sale_price: null, sale_floor: null,
  alert: null, commission_pct: 0.15, min_profit_pct: 0.15, rule: null, public_price: 1716, price: 1479.31,
  commission_amount: 257.4, shipping_amount: 0, fee_amount: 0, profit: 221.91, profit_pct: 0.15,
  suggested_public_price: 1716, status: 'ok', thin: false, ...over,
});

test.each([['$1,234.50', 1234.5], ['1234', 1234], ['1,234', 1234], ['12,5', 12.5], ['', null], ['  ', null], ['0', 0]])(
  'parseMoney %s', (text, value) => expect(parseMoney(text)).toBe(value));
test.each(['abc', '-5', '1.2.3', '12 kg'])('parseMoney refuses %s', (text) => expect(parseMoney(text)).toBeNaN());
test.each([['15', 0.15], ['15%', 0.15], ['15.5 %', 0.155], ['15,5', 0.155], ['0', 0], ['', null]])(
  'parsePct %s', (text, value) => expect(parsePct(text)).toBe(value));
test('pctText has no float dust', () => expect([pctText(0.07), pctText(0.145), pctText(null)]).toEqual(['7', '14.5', '']));

describe('search', () => {
  test.each(['bomba solar', 'SOLAR bombas', 'bómba', 'bom-1', 'villarreal 1 hp', 'bombeo', ''])('finds «%s»', (q) =>
    expect(matchesSearch(item(), q)).toBe(true));
  test('short plural', () => expect(matchesSearch(item({ name: 'Kit Bombeo Solar' }), 'kits solares')).toBe(true));
  test('plural in -es', () => expect(matchesSearch(item({ name: 'Aspersor Rondo' }), 'aspersores')).toBe(true));
  test('does not find what is not there', () => expect(matchesSearch(item(), 'bomba gasolina')).toBe(false));
});

test('products without a price sort last either way', () => {
  const list = [item({ id: 1, public_price: null }), item({ id: 2, public_price: 50 }), item({ id: 3, public_price: 90 })];
  expect(sortItems(list, 'price_asc').map((i) => i.id)).toEqual([2, 3, 1]);
  expect(sortItems(list, 'price_desc').map((i) => i.id)).toEqual([3, 2, 1]);
});

test('filters', () => {
  expect(matchesFilter(item({ alert: 'units' }), 'units')).toBe(true);
  expect(matchesFilter(item(), 'below_cost')).toBe(false);
  expect(matchesFilter(item({ rule: { excluded: true }, status: 'excluded' }), 'excluded')).toBe(true);
});

test('unit warning says which two numbers clash', () => {
  const rolls = item({ alert: 'units', cost: 1.09, suppliers: [{ id: 1, supplier: 'LAMSA', cost: 1.09 }, { id: 2, supplier: 'Popusa', cost: 1371 }] });
  expect(alertText(rolls)).toContain('$1,371.00');
  expect(alertText(item({ alert: 'units', sale_price: 76, cost: 1565.5 }))).toContain('$76.00');
});

test('csv keeps the public price and explains the ones without', () => {
  const [head, a, b] = toCsv([item({ name: 'Tubo 2", PVC' }), item({ status: 'units', public_price: null, profit_pct: null })]).split('\n');
  expect(head).toContain('Precio en línea con IVA');
  expect(a).toContain('"Tubo 2"", PVC"');
  expect(a).toContain(',1716,');
  expect(b).toContain('revisa la unidad');
});
