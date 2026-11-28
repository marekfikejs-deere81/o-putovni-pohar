import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { PDFDocument } from 'pdf-lib';
import { migrate, seed } from '../db/apply.mjs';
import { model, updateTeam } from '../worker/src/results.js';
import { generatePrintForm, PRINT_FORMS } from '../worker/src/printforms.js';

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
