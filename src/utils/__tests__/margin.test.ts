import { describe, expect, test } from 'vitest';
import { floorExplanation, marginForMarkup, marginHelpText, markupOverCost } from '../margin';

describe('margin helpers: the margin is a share of the sale price', () => {
  test('15% margin is 17.6% over cost; 15% over cost is a 0.13 margin', () => {
    expect(markupOverCost(0.15)).toBeCloseTo(0.17647, 4);
    expect(marginForMarkup(0.15)).toBeCloseTo(0.13043, 4);
    // #979 on 12-04: cost $22,787.14 at 15% → $26,808.40, the floor Hernán could not place.
    expect(22787.14 / (1 - 0.15)).toBeCloseTo(26808.4, 1);
  });

  test('help text under the input explains both rules with the typed number', () => {
    expect(marginHelpText(0.15)).toBe(
      '15% del precio de venta: el precio mínimo es costo ÷ 0.85, o sea 17.6% arriba del costo. Para sumarle 15% al costo, como en los concentrados, pon 0.13.',
    );
    expect(marginHelpText(0.25)).toContain('costo ÷ 0.75, o sea 33.3% arriba del costo');
    expect(marginHelpText(0.3)).toContain('42.9% arriba del costo');
  });

  test('empty, zero, 1 or garbage fall back to the general rule', () => {
    for (const m of [null, undefined, 0, 1, 1.5, -0.1, Number.NaN]) {
      expect(marginHelpText(m)).toContain('precio mínimo = costo ÷ (1 − margen)');
      expect(floorExplanation(m)).toBe('costo + margen');
    }
  });
});
