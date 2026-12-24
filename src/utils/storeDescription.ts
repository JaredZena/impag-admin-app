// "Especificaciones en la página" (Product.storefront_description): the
// description rows of the product's page on todoparaelcampo.com.mx, typed as
// plain text, one row per line. The rules mirror the store's renderer
// (todoparaelcampo-storefront src/components/ProductDescription.tsx) and its
// sync (scripts/backend_sync.py admin_description_rows), so the preview here
// is what the page shows.

export type StoreRow =
  | { type: 'header'; text: string }
  | { type: 'spec'; label: string; value: string }
  | { type: 'bullets'; items: string[] }
  | { type: 'text'; text: string };

// Machine-translation leftovers the store never shows ("Sustantivo:").
const JUNK_HEADER = /^(sustantivo|no un|verbo|adjetivo|adverbio)\s*:?\s*$/i;

// Pasted text → the page's format: "## Título", "**Material:** PET", "• texto"
// and headings without their colon. Mirror of impag-quot services/store_text.py,
// which does this when the text is saved; keep both, and their CASES, the same.
const RULE = /^(?:[-*_=]\s?){3,}$/;
const HASHES = /^(?:#\s+|#{2,6}\s*)(.*?)\s*#*$/;
const BOLD_LINE = /^\*\*([^*]+)\*\*\s*(:?)$/;
const CAN_BE_HEADING = /^[^:\-\d]+$/;
const ENDS_SENTENCE = /[.!?,;…]$/;
// Emoji that open a section (✅ 📏 💡…), not the ones that mark a list item (✔ ➤…).
const SECTION_EMOJI =
  /^(?![\u2611\u2713\u2714\u2717\u2718\u2794\u279c\u27a4])[\u{1f300}-\u{1faff}\u2600-\u27bf\u2b00-\u2bff\u2300-\u23ff]/u;
const KNOWN_HEADING =
  /^(?:beneficios|especificaciones|aplicaciones|caracter[ií]sticas|ventajas|descripci[oó]n)(?: (?:y|e) [a-záéíóúñ]+| t[eé]cnicas| principales| generales)*$/i;
const HEADING_MAX = 60;

const cleanLine = (raw: string): { line: string; heading: boolean } | null => {
  let line = raw.replace(/\s+/g, ' ').trim();
  if (RULE.test(line)) return null;
  let heading = false;
  const hashes = HASHES.exec(line);
  if (hashes) {
    line = hashes[1];
    heading = true;
  }
  const bold = BOLD_LINE.exec(line);
  if (bold) {
    line = bold[1].trim() + bold[2];
    heading = heading || ([...line].length <= HEADING_MAX && !ENDS_SENTENCE.test(line));
  }
  line = line.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/^[*•●▪]\s+/, '- ').trim();
  return heading && !line ? null : { line, heading };
};

export const normalizeStoreText = (text: string): string => {
  const rows = text
    .split(/\r?\n/)
    .map(cleanLine)
    .filter((row): row is { line: string; heading: boolean } => row !== null);
  const filled = rows.filter((row) => row.line);
  const headings = new Set(
    filled.filter((row, i) => {
      if (!CAN_BE_HEADING.test(row.line)) return false;
      if (row.heading) return true;
      if (i === filled.length - 1 || [...row.line].length > HEADING_MAX) return false;
      if (KNOWN_HEADING.test(row.line)) return true;
      const before = filled[i - 1]?.line ?? '';
      // Emoji lines in a row are a list ("✅ Fácil", "💧 Ahorra agua").
      const alone =
        !SECTION_EMOJI.test(filled[i + 1].line) && !(SECTION_EMOJI.test(before) && !before.includes(':'));
      return SECTION_EMOJI.test(row.line) && alone && !ENDS_SENTENCE.test(row.line);
    }),
  );
  return rows
    .map((row) => (headings.has(row) ? `${row.line}:` : row.line))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};

/** The page rows for this text: one per non-empty line, spaces collapsed.
 * The page strips anything tag-shaped, so angle brackets become look-alikes. */
export const storeLines = (text: string): string[] =>
  text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim().replace(/</g, '‹').replace(/>/g, '›'))
    .filter((line) => line && !JUNK_HEADER.test(line));

export const storeRows = (text: string): StoreRow[] => {
  const rows: StoreRow[] = [];
  for (const line of storeLines(text)) {
    const spec = !line.startsWith('-') && /^([^:\n]+):\s+(.+)$/.exec(line);
    if (/^[^:\-\d]+:\s*$/.test(line)) {
      rows.push({ type: 'header', text: line.replace(/:$/, '').trim() });
    } else if (spec) {
      rows.push({ type: 'spec', label: spec[1].trim(), value: spec[2].trim() });
    } else if (line.startsWith('-')) {
      const item = line.replace(/^-\s*/, '');
      const last = rows[rows.length - 1];
      if (last && last.type === 'bullets') last.items.push(item);
      else rows.push({ type: 'bullets', items: [item] });
    } else {
      rows.push({ type: 'text', text: line });
    }
  }
  return rows;
};

/** True when both texts show the same rows on the page. */
export const sameStoreRows = (a: string, b: string): boolean =>
  storeLines(a).join('\n') === storeLines(b).join('\n');
