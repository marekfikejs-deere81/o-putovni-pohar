import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { PDFDocument } from 'pdf-lib';
import { migrate, seed } from '../db/apply.mjs';
import { model, updateTeam } from '../worker/src/results.js';
import { generatePrintForm, PRINT_FORMS, generateFlyer, flyerContent } from '../worker/src/printforms.js';

const fonts = {
  regular: readFileSync(new URL('../worker/fonts/DejaVuSans.ttf', import.meta.url)),
  bold: readFileSync(new URL('../worker/fonts/DejaVuSans-Bold.ttf', import.meta.url)),
};
const loadImage = async (url) => { const p = new URL(`../${url.replace(/^\//, '')}`, import.meta.url); return existsSync(p) ? readFileSync(p) : null; };

async function setup() {
  const db = new PGlite();
  const exec = (sql, params) => (params ? db.query(sql, params) : db.exec(sql).then((r) => r.at(-1) || { rows: [] }));
  await migrate(exec, () => {});
  await seed(exec, () => {});
  return async (sql, params = []) => (await db.query(sql, params)).rows;
}

test('Ruční zápis: všechny formuláře se vygenerují z aktuálních dat', async () => {
  const q = await setup();
  const M = await model(q);
  const pages = { 1: 1, 2: 1, 3: 1, 4: 1, vse: 4, obedy: 1 };
  for (const k of Object.keys(PRINT_FORMS)) {
    const bytes = await generatePrintForm(M, k, fonts, loadImage);
    const doc = await PDFDocument.load(bytes);
    assert.equal(doc.getPageCount(), pages[k], k);
    if (process.env.PRINT_OUT) writeFileSync(`${process.env.PRINT_OUT}/${PRINT_FORMS[k].file}`, bytes);
  }
  await assert.rejects(() => generatePrintForm(M, '9', fonts, loadImage));
});

test('Leták: obsah a datum podle aktuálních dat, A5 i 2× na A4', async () => {
  const q = await setup();
  let M = await model(q);
  const c = flyerContent(M);
  assert.equal(c.date, '28. 12. 2026');
  assert.equal(c.weekday, 'pondělí');
  assert.ok(!c.items.some(([t]) => t === 'Propozice'));
  M = { ...M, tournament: { ...M.tournament, day: '2026-12-27' }, propozicePdf: { name: 'p.pdf' }, tips: [{ id: 1 }], reportReady: true, finalDone: true };
  const c2 = flyerContent(M);
  assert.equal(c2.date, '27. 12. 2026'); assert.equal(c2.weekday, 'neděle');
  assert.ok(c2.items.some(([t]) => t === 'Propozice'));
  assert.ok(c2.items.some(([t, d]) => t === 'Pro rodiče' && d.includes('tipy v okolí')));
  assert.ok(c2.items.some(([t]) => t === 'Report turnaje'));
  const logo = readFileSync(new URL('../loga/rytiri-vlasim-qr.png', import.meta.url));
  const brand = { hc: readFileSync(new URL('../loga/pdf/hc.jpg', import.meta.url)), cup: readFileSync(new URL('../loga/pdf/turnaj.jpg', import.meta.url)) };
  for (const [fmt, pages] of [['a5', 1], ['2xa4', 1]]) {
    const bytes = await generateFlyer(M, fmt, fonts, logo, brand);
    const doc = await PDFDocument.load(bytes);
    assert.equal(doc.getPageCount(), pages);
    if (process.env.PRINT_OUT) writeFileSync(`${process.env.PRINT_OUT}/letak_${fmt}.pdf`, bytes);
  }
});

test('Stadion: délky snímků se uloží a jsou ve veřejném modelu', async () => {
  const { setStadiumSlides } = await import('../worker/src/results.js');
  const q = await setup();
  let M = await model(q);
  assert.deepEqual(M.tournament.stadium.slides, { qr: 10, crossA: 10, crossB: 10, rankA: 10, rankB: 10, sponsors: 10 });
  await setStadiumSlides(q, { qr: '20', crossA: 15, crossB: 15, rankA: 0, rankB: 8 }, 'admin:test');
  M = await model(q);
  assert.deepEqual(M.tournament.stadium.slides, { qr: 20, crossA: 15, crossB: 15, rankA: 0, rankB: 8, sponsors: 10 });
  await assert.rejects(() => setStadiumSlides(q, { qr: 0, crossA: 0, crossB: 0, rankA: 0, rankB: 0, sponsors: 0 }, 'x'));
  await assert.rejects(() => setStadiumSlides(q, { qr: -1, crossA: 'abc', crossB: 1, rankA: 1, rankB: 1 }, 'x'));
});
