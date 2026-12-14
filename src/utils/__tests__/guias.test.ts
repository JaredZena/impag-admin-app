import { describe, expect, it } from 'vitest';
import {
  formatWhen,
  freshness,
  matchesFilter,
  matchesQuery,
  parseFbAt,
  reelLine,
  reelTiming,
  sortGuias,
  type Guia,
} from '../guias';

const NOW = new Date(2026, 11, 13, 12, 0); // dom 13 dic 2026, mediodía

const g = (over: Partial<Guia>): Guia => ({
  key: 'k',
  title: 'Guía',
  subtitle: null,
  bullets: [],
  status: 'a_la_venta',
  price: 149,
  pages: 18,
  buy_url: 'https://www.todoparaelcampo.com.mx/planos/x',
  page_url: null,
  videos: [],
  files: [{ kind: 'guia', label: 'Guía completa', pages: 18, bytes: 1, url: 'u', download_url: 'd' }],
  cover_url: null,
  video_url: null,
  first_seen: null,
  updated_at: null,
  ...over,
});

const vid = (fb_at: string | null, status = 'Programado') => ({ title: 'v', folder: 'f', status, fb_at, page_url: null });

const gallinero = g({
  key: 'gallinero',
  title: 'Gallinero para 20 gallinas',
  subtitle: 'Las ponedoras, las cuentas del huevo',
  videos: [vid('2026-11-20 14:00', 'Publicado')],
});
const cerdos = g({
  key: 'cerdos-traspatio',
  title: 'Corral para tres cerdos de engorda',
  bullets: ['Cuántos caben: de 1 a 10 cochinos'],
  videos: [vid('2026-12-01 16:30', 'Publicado')],
});
const luz = g({
  key: 'kit-solar-rancho',
  title: 'Luz solar para la casa del rancho',
  status: 'en_revision',
  buy_url: null,
  videos: [vid('2026-12-14 14:00')],
});
const destete = g({ key: 'becerro-destete', title: 'Tu becerro, más pesado al destete', videos: [vid('2026-12-13 14:00')] });
const sinFecha = g({ key: 'nueva', title: 'Abejas', videos: [vid(null, 'En construcción')] });

describe('parseFbAt', () => {
  it('reads the sheet format and rejects junk', () => {
    expect(parseFbAt('2026-12-14 14:00')?.getHours()).toBe(14);
    expect(parseFbAt('2026-12-14')?.getDate()).toBe(14);
    expect(parseFbAt('mañana')).toBeNull();
    expect(parseFbAt(null)).toBeNull();
  });
});

describe('reelTiming', () => {
  it('a reel later today is still por salir; one this morning is published', () => {
    expect(reelTiming(destete, NOW).state).toBe('por_salir');
    expect(reelTiming(g({ videos: [vid('2026-12-13 09:00')] }), NOW).state).toBe('publicado');
  });
  it('picks the next scheduled reel of a guide with two videos', () => {
    const t = reelTiming(g({ videos: [vid('2026-11-01 14:00', 'Publicado'), vid('2026-12-20 14:00')] }), NOW);
    expect(t.state).toBe('por_salir');
    expect(t.date?.getDate()).toBe(20);
  });
  it('no date: building counts as por salir, Publicado as published, nothing as sin fecha', () => {
    expect(reelTiming(sinFecha, NOW).state).toBe('por_salir');
    expect(reelTiming(g({ videos: [vid(null, 'Publicado')] }), NOW).state).toBe('publicado');
    expect(reelTiming(g({ videos: [] }), NOW).state).toBe('sin_fecha');
  });
});

describe('reelLine / formatWhen', () => {
  it('says hoy / mañana / the date', () => {
    expect(reelLine(reelTiming(destete, NOW), NOW)).toBe('El video sale hoy, 2:00 p. m.');
    expect(reelLine(reelTiming(luz, NOW), NOW)).toBe('El video sale mañana, 2:00 p. m.');
    expect(reelLine(reelTiming(cerdos, NOW), NOW)).toBe('Video publicado mar 1 dic');
    expect(reelLine(reelTiming(sinFecha, NOW), NOW)).toBe('Video: en construcción');
    expect(formatWhen(new Date(2027, 0, 5, 9, 5), NOW)).toBe('mar 5 ene 2027, 9:05 a. m.');
  });
});

describe('matchesQuery', () => {
  it('ignores accents, case, word order and extra spaces', () => {
    expect(matchesQuery(destete, 'DESTETE becerro')).toBe(true);
    expect(matchesQuery(luz, '  solar   casa ')).toBe(true);
    expect(matchesQuery(destete, 'mas pesado')).toBe(true);
  });
  it('plurals and endings: gallinas finds gallinero, cerdo finds cerdos', () => {
    expect(matchesQuery(gallinero, 'gallinas')).toBe(true);
    expect(matchesQuery(gallinero, 'gallina')).toBe(true);
    expect(matchesQuery(cerdos, 'cerdo')).toBe(true);
  });
  it('what people say: puercos, marranos, pollos de huevo', () => {
    expect(matchesQuery(cerdos, 'puercos')).toBe(true);
    expect(matchesQuery(cerdos, 'marrano')).toBe(true);
    expect(matchesQuery(gallinero, 'huevos')).toBe(true);
    expect(matchesQuery(luz, 'paneles')).toBe(true);
  });
  it('searches the bullets and the folder, partial words too', () => {
    expect(matchesQuery(cerdos, 'cochinos')).toBe(true);
    expect(matchesQuery(cerdos, 'traspa')).toBe(true);
    expect(matchesQuery(luz, 'ranch')).toBe(true);
  });
  it('no match, and empty / punctuation-only input shows all', () => {
    expect(matchesQuery(cerdos, 'trucha')).toBe(false);
    expect(matchesQuery(cerdos, '')).toBe(true);
    expect(matchesQuery(cerdos, '¿?¡!')).toBe(true);
    expect(matchesQuery(cerdos, 'x'.repeat(500))).toBe(false);
  });
});

describe('filters and order', () => {
  const all = [gallinero, cerdos, luz, destete, sinFecha];
  it('filters by reel and by guide status', () => {
    expect(all.filter((x) => matchesFilter(x, 'por_salir', NOW)).map((x) => x.key)).toEqual([
      'kit-solar-rancho',
      'becerro-destete',
      'nueva',
    ]);
    expect(all.filter((x) => matchesFilter(x, 'publicadas', NOW)).map((x) => x.key)).toEqual(['gallinero', 'cerdos-traspatio']);
    expect(all.filter((x) => matchesFilter(x, 'en_revision', NOW)).map((x) => x.key)).toEqual(['kit-solar-rancho']);
    expect(all.filter((x) => matchesFilter(x, 'todas', NOW))).toHaveLength(5);
  });
  it('soonest reel first, undated ones after, then newest published', () => {
    expect(sortGuias(all, NOW).map((x) => x.key)).toEqual([
      'becerro-destete',
      'kit-solar-rancho',
      'nueva',
      'cerdos-traspatio',
      'gallinero',
    ]);
  });
});

describe('freshness', () => {
  it('nueva for a week, actualizada 3 days after a new PDF, nothing after', () => {
    expect(freshness({ first_seen: '2026-12-10T10:00:00', updated_at: '2026-12-10T10:00:00' }, NOW)).toBe('nueva');
    expect(freshness({ first_seen: '2026-11-01T10:00:00', updated_at: '2026-12-12T10:00:00' }, NOW)).toBe('actualizada');
    expect(freshness({ first_seen: '2026-11-01T10:00:00', updated_at: '2026-11-20T10:00:00' }, NOW)).toBeNull();
    expect(freshness({ first_seen: null, updated_at: null }, NOW)).toBeNull();
  });
});

describe('sort orders', () => {
  const barato = g({ key: 'barato', title: '«Tanque» de 5,000 L', price: 99, videos: [vid('2026-10-01 14:00', 'Publicado')] });
  const nuevo = g({ key: 'nuevo-ayer', title: 'Abono de lombriz', first_seen: '2026-12-12T10:00:00', videos: [vid('2026-12-20 14:00')] });
  const borrador = g({ ...luz, price: 199 }); // proposed price of a draft: not buyable yet
  const all = [gallinero, cerdos, borrador, destete, sinFecha, barato, nuevo];
  const keys = (o: Parameters<typeof sortGuias>[2]) => sortGuias(all, NOW, o).map((x) => x.key);

  it('default is the recommended order', () => {
    expect(keys(undefined)).toEqual(keys('recomendado'));
  });
  it('recién agregadas: newest first_seen first, then newest reel among the backfilled ones', () => {
    expect(keys('recientes')).toEqual(['nuevo-ayer', 'kit-solar-rancho', 'becerro-destete', 'cerdos-traspatio', 'gallinero', 'barato', 'nueva']);
  });
  it('fecha del video both ways, undated reels last either way', () => {
    expect(keys('video_nuevo')).toEqual(['nuevo-ayer', 'kit-solar-rancho', 'becerro-destete', 'cerdos-traspatio', 'gallinero', 'barato', 'nueva']);
    expect(keys('video_viejo')).toEqual(['barato', 'gallinero', 'cerdos-traspatio', 'becerro-destete', 'kit-solar-rancho', 'nuevo-ayer', 'nueva']);
  });
  it('nombre A–Z ignores accents, case and a leading quote', () => {
    expect(keys('nombre')).toEqual(['nueva', 'nuevo-ayer', 'cerdos-traspatio', 'gallinero', 'kit-solar-rancho', 'barato', 'becerro-destete']);
  });
  it('precio both ways, a draft last either way even with a proposed price, ties in recommended order', () => {
    expect(keys('precio_asc')).toEqual(['barato', 'becerro-destete', 'nuevo-ayer', 'nueva', 'cerdos-traspatio', 'gallinero', 'kit-solar-rancho']);
    expect(keys('precio_desc')).toEqual(['becerro-destete', 'nuevo-ayer', 'nueva', 'cerdos-traspatio', 'gallinero', 'barato', 'kit-solar-rancho']);
  });
  it('does not change the list it was given', () => {
    const copy = [...all];
    sortGuias(all, NOW, 'nombre');
    expect(all).toEqual(copy);
  });
});
