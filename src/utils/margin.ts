// «Margen por defecto» is a share of the SALE price, the same rule the backend
// uses everywhere (services/price_calculator.py): precio mínimo = costo ÷ (1 − margen).
// Hernán's concentrados add the percentage to the cost instead (costo × 1.15),
// so «15%» meant two different prices (12-04: $26,808.40 vs $26,205.21). These
// helpers spell the rule out wherever the margin is shown or typed.

const pct = (n: number, digits = 1): string => {
  const rounded = Number((n * 100).toFixed(digits));
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(digits)}%`;
};

const isMargin = (m: number | null | undefined): m is number =>
  m != null && Number.isFinite(m) && m > 0 && m < 1;

/** How much above cost the minimum price lands: 0.15 → 0.1765 (17.6%). */
export const markupOverCost = (margin: number): number => 1 / (1 - margin) - 1;

/** The margin that adds `markup` to the cost: 0.15 → 0.1304. */
export const marginForMarkup = (markup: number): number => markup / (1 + markup);

/** "costo ÷ 0.85" for a margin of 0.15. */
export const floorFormula = (margin: number): string =>
  `costo ÷ ${Number((1 - margin).toFixed(4))}`;

/**
 * One line under a margin input, e.g. for 0.15: «15% del precio de venta: el
 * precio mínimo es costo ÷ 0.85, o sea 17.6% arriba del costo. Para sumarle 15%
 * al costo, como en los concentrados, pon 0.13.»
 */
export const marginHelpText = (margin: number | null | undefined): string => {
  if (!isMargin(margin)) {
    return 'El margen es parte del precio de venta: precio mínimo = costo ÷ (1 − margen). Ej: 0.25 → costo ÷ 0.75, 33% arriba del costo.';
  }
  const asMarkup = Number(marginForMarkup(margin).toFixed(2));
  return `${pct(margin, 0)} del precio de venta: el precio mínimo es ${floorFormula(margin)}, o sea ${pct(markupOverCost(margin))} arriba del costo. Para sumarle ${pct(margin, 0)} al costo, como en los concentrados, pon ${asMarkup}.`;
};

/** "costo ÷ 0.85: 15% de margen sobre el precio, 17.6% arriba del costo" */
export const floorExplanation = (margin: number | null | undefined): string =>
  isMargin(margin)
    ? `${floorFormula(margin)}: ${pct(margin, 0)} de margen sobre el precio, ${pct(markupOverCost(margin))} arriba del costo`
    : 'costo + margen';
