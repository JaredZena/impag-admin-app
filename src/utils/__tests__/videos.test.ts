import { describe, expect, it } from 'vitest';
import {
  firstPost,
  matchesVideoFilter,
  matchesVideoQuery,
  sortVideos,
  statusLabel,
  totals,
  videoGroup,
  videosCsv,
  type VideoRow,
} from '../videos';

const NOW = new Date(2026, 11, 22, 12, 0); // mar 22 dic 2026, mediodía

const v = (over: Partial<VideoRow>): VideoRow => ({
  n: 1,
  title: 'Video',
  folder: 'f',
  status: 'Programado',
  fb_at: null,
  ig_at: null,
  yt_at: null,
  yt_url: null,
  page_url: null,
  guide: null,
  guide_status: 'Sin guía',
  guide_key: null,
  views: null,
  follows: null,
  data_at: null,
  rentabilidad: null,
  notes: null,
  cover_url: null,
  ...over,
});

const codorniz = v({
  title: 'Huevitos de codorniz en casa',
  folder: 'codornices-casa',
  fb_at: '2027-01-16 14:00',
  ig_at: '2027-01-16 14:00',
  guide: { title: 'Codornices en casa', price: 149, buy_url: 'https://x/planos/codorniz-casa' },
  guide_status: 'A la venta',
});
const biodigestor = v({ title: 'Biodigestor: 5 respuestas', folder: 'biodigestor-respuesta', fb_at: '2026-12-25 14:00' });
const pavo = v({ title: 'Pavos de engorda', status: 'Publicado', fb_at: '2026-12-10 14:00', views: 50000, follows: 120 });
const cerdos = v({ title: 'Corral de cerdos', status: 'Programado', fb_at: '2026-12-20 16:30', views: 9000, follows: 300 });
const camaron = v({ title: 'Granja de camarón', status: 'En espera (mejorar animaciones)' });
const jitomate = v({ title: '¿Jitomate: lo siembras o lo compras?', status: 'Descartado', fb_at: '2026-12-01 14:00' });
const listo = v({ title: 'Alfalfa', status: 'Listo (sin fecha)' });
const ALL = [jitomate, camaron, cerdos, pavo, codorniz, biodigestor, listo];

describe('videoGroup', () => {
  it('reads the status and the post time', () => {
    expect(videoGroup(codorniz, NOW)).toBe('por_salir');
    expect(videoGroup(pavo, NOW)).toBe('publicado');
    // «Programado» whose time passed since the last sync is already out.
    expect(videoGroup(cerdos, NOW)).toBe('publicado');
    expect(statusLabel(cerdos, NOW)).toBe('Publicado');
    expect(videoGroup(camaron, NOW)).toBe('sin_publicar');
    expect(videoGroup(listo, NOW)).toBe('sin_publicar');
    // Dropped wins over an old date.
    expect(videoGroup(jitomate, NOW)).toBe('descartado');
    expect(videoGroup(v({ status: 'programado' }), NOW)).toBe('por_salir');
    expect(statusLabel(v({ status: 'programado' }), NOW)).toBe('Programado');
    expect(statusLabel(v({ status: null }), NOW)).toBe('Sin estado');
  });

  it('uses the earliest network time', () => {
    expect(firstPost(v({ fb_at: '2026-12-25 14:00', yt_at: '2026-12-24 09:00' }))).toEqual(new Date(2026, 11, 24, 9, 0));
    expect(firstPost(v({ fb_at: 'mañana' }))).toBeNull();
  });
});

describe('filters and search', () => {
  it('filters by group and guide on sale', () => {
    const f = (k: Parameters<typeof matchesVideoFilter>[1]) => ALL.filter((x) => matchesVideoFilter(x, k, NOW)).map((x) => x.title);
    expect(f('todos')).toHaveLength(ALL.length);
    expect(f('por_salir')).toEqual([codorniz.title, biodigestor.title]);
    expect(f('guia_venta')).toEqual([codorniz.title]);
    expect(f('descartado')).toEqual([jitomate.title]);
  });

  it('finds plurals, accents, case and synonyms', () => {
    const q = (s: string) => ALL.filter((x) => matchesVideoQuery(x, s)).map((x) => x.title);
    expect(q('codornices')).toEqual([codorniz.title]);
    expect(q('CAMARON')).toEqual([camaron.title]);
    expect(q('puercos')).toEqual([cerdos.title]);
    expect(q('  ')).toHaveLength(ALL.length);
    expect(q('zzz')).toEqual([]);
    expect(q('codornices-casa')).toEqual([codorniz.title]);
  });
});

describe('sortVideos', () => {
  it('recomendado: next out first, then newest out, then unpublished, then dropped', () => {
    expect(sortVideos(ALL, NOW).map((x) => x.title)).toEqual([
      biodigestor.title,
      codorniz.title,
      cerdos.title,
      pavo.title,
      listo.title,
      camaron.title,
      jitomate.title,
    ]);
  });

  it('by views and follows, missing values last', () => {
    expect(sortVideos(ALL, NOW, 'vistas').slice(0, 2).map((x) => x.title)).toEqual([pavo.title, cerdos.title]);
    expect(sortVideos(ALL, NOW, 'seguidores')[0].title).toBe(cerdos.title);
    expect(sortVideos(ALL, NOW, 'fecha_vieja')[0].title).toBe(jitomate.title);
    expect(sortVideos(ALL, NOW, 'nombre')[0].title).toBe(listo.title);
  });
});

describe('totals and CSV', () => {
  it('adds views and follows, skipping missing', () => {
    expect(totals(ALL)).toEqual({ videos: 7, views: 59000, follows: 420 });
    expect(totals([])).toEqual({ videos: 0, views: 0, follows: 0 });
  });

  it('writes a CSV Excel opens: BOM, quotes, CRLF', () => {
    const csv = videosCsv([v({ title: 'Dice "hola", y ya', notes: 'línea 1\nlínea 2', views: 10 })], NOW);
    expect(csv.startsWith('\uFEFFVideo,Estado,')).toBe(true);
    expect(csv).toContain('"Dice ""hola"", y ya",Programado');
    expect(csv).toContain('"línea 1\nlínea 2"');
    expect(csv.split('\r\n')).toHaveLength(3);
  });
});
