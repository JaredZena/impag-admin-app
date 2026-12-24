import { describe, expect, it } from 'vitest';
import { normalizeStoreText, sameStoreRows, storeLines, storeRows } from '../storeDescription';

describe('storeRows', () => {
  it('reads headings, spec rows, bullets and paragraphs like the store page', () => {
    const text = [
      'Trampa para la mosca del gusano barrenador.',
      '',
      'Especificaciones:',
      '  Material:   PET ',
      'Capacidad: 2 L',
      '- Reutilizable',
      '- Incluye   gancho',
      'Sustantivo:',
      'Hecha en México',
    ].join('\n');
    expect(storeRows(text)).toEqual([
      { type: 'text', text: 'Trampa para la mosca del gusano barrenador.' },
      { type: 'header', text: 'Especificaciones' },
      { type: 'spec', label: 'Material', value: 'PET' },
      { type: 'spec', label: 'Capacidad', value: '2 L' },
      { type: 'bullets', items: ['Reutilizable', 'Incluye gancho'] },
      { type: 'text', text: 'Hecha en México' },
    ]);
  });

  it('keeps a line with a number before the colon as a paragraph, like the store', () => {
    // The store treats "Clave:" as a heading only without digits or dashes.
    expect(storeRows('Modelo 2024:')).toEqual([{ type: 'text', text: 'Modelo 2024:' }]);
  });

  it('turns angle brackets into look-alikes the page will not strip', () => {
    expect(storeLines('Presión: <2 bar>')).toEqual(['Presión: ‹2 bar›']);
  });
});

describe('sameStoreRows', () => {
  it('ignores spacing and blank lines', () => {
    expect(sameStoreRows('Material:  PET\n\n- Reutilizable ', 'Material: PET\n- Reutilizable')).toBe(true);
    expect(sameStoreRows('Material: PET', 'Material: PVC')).toBe(false);
  });
});

// Mirrored from impag-quot tests/test_store_text.py CASES (the code that saves it).
const CASES: [string, string][] = [
  [
    "## Descripción y especificaciones\n\n### ✅ Beneficios y Funciones\n✔ Resistente\n\n### 📏 Especificaciones Técnicas\n**Material:** PET",
    "Descripción y especificaciones:\n\n✅ Beneficios y Funciones:\n✔ Resistente\n\n📏 Especificaciones Técnicas:\nMaterial: PET",
  ],
  [
    "Beneficios y funciones\n✔ Uno\n📏 Especificaciones técnicas\nPeso: 3 kg\n🔎 Nota\nPuede variar.",
    "Beneficios y funciones:\n✔ Uno\n📏 Especificaciones técnicas:\nPeso: 3 kg\n🔎 Nota:\nPuede variar.",
  ],
  [
    "**Aplicaciones**\n* Riego\n• Jardín",
    "Aplicaciones:\n- Riego\n- Jardín",
  ],
  [
    "✅ Fácil de usar\n✅ Ligera\nPara el campo.",
    "✅ Fácil de usar\n✅ Ligera\nPara el campo.",
  ],
  [
    "✅ Fácil\n💧 Ahorra agua\nPara el campo.",
    "✅ Fácil\n💧 Ahorra agua\nPara el campo.",
  ],
  [
    "✅ Resiste el sol y la lluvia.\nOtra línea",
    "✅ Resiste el sol y la lluvia.\nOtra línea",
  ],
  [
    "Trampa para mosca\nMaterial: PET",
    "Trampa para mosca\nMaterial: PET",
  ],
  [
    "#1 en ventas\nMide 5 * 3 m\n-10 °C a 40 °C",
    "#1 en ventas\nMide 5 * 3 m\n-10 °C a 40 °C",
  ],
  [
    "Aplicaciones",
    "Aplicaciones",
  ],
  [
    "## Kit de 2 L\nIncluye tapa",
    "Kit de 2 L\nIncluye tapa",
  ],
  [
    "## Nota: revisa el voltaje\nUno",
    "Nota: revisa el voltaje\nUno",
  ],
  [
    "Uno\n---\n***\n##\nDos",
    "Uno\nDos",
  ],
  [
    "Especificaciones:\nMaterial:   PET\n\n\n\n- Uno ",
    "Especificaciones:\nMaterial: PET\n\n- Uno",
  ],
  [
    "",
    "",
  ],
];

describe('normalizeStoreText', () => {
  it.each(CASES)('%j', (text, expected) => {
    expect(normalizeStoreText(text)).toBe(expected);
    expect(normalizeStoreText(expected)).toBe(expected);
  });
});
