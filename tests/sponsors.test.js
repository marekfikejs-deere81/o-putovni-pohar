import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { migrate, seed } from '../db/apply.mjs';
import { model } from '../worker/src/results.js';
import { addSponsor, updateSponsor, moveSponsor, setSponsorStadiumLogo, deleteSponsor, loadSponsorLogo, replaceSponsorLogo } from '../worker/src/sponsors.js';

const png = new Uint8Array(readFileSync(new URL('../loga/web/VLA.png', import.meta.url)));
async function setup() {
  const db = new PGlite();
  const exec = (sql, params) => (params ? db.query(sql, params) : db.exec(sql).then((r) => r.at(-1) || { rows: [] }));
  await migrate(exec, () => {}); await seed(exec, () => {});
  return async (sql, params = []) => (await db.query(sql, params)).rows;
}

test('Sponzoři: přidání, úprava, pořadí, verze pro obrazovku, odebrání', async () => {
  const q = await setup();
  // migrace 019 vloží 10 sponzorů turnaje i s verzí pro LED
  const seeded = (await model(q)).sponsors;
  assert.equal(seeded.length, 13);
  assert.equal(seeded[0].name, 'Město Vlašim');
  assert.ok(seeded.every((x) => x.led && /k=stadion/.test(x.stadiumLogo)));
  assert.equal(seeded.filter((x) => x.url).length, 11);
  assert.equal(seeded[0].url, 'https://www.mesto-vlasim.cz/');
  await q('DELETE FROM sponsor');
  assert.deepEqual((await model(q)).sponsors, []);
  const a = await addSponsor(q, png, 'Firma A', 'www.firma-a.cz', 'admin:t');
  const b = await addSponsor(q, png, 'Firma B', '', 'admin:t');
  let M = await model(q);
  assert.deepEqual(M.sponsors.map((x) => [x.name, x.url, x.led]), [['Firma A', 'https://www.firma-a.cz', false], ['Firma B', '', false]]);
  await moveSponsor(q, b.id, -1, 'admin:t');
  await updateSponsor(q, a.id, { name: 'Firma A2', url: 'https://a2.cz' }, 'admin:t');
  await setSponsorStadiumLogo(q, a.id, png, 'admin:t');
  M = await model(q);
  assert.deepEqual(M.sponsors.map((x) => x.name), ['Firma B', 'Firma A2']);
  assert.equal(M.sponsors[1].led, true);
  assert.match(M.sponsors[1].stadiumLogo, /k=stadion/);
  const f = await loadSponsorLogo(q, a.id, true);
  assert.equal(f.mime, 'image/png'); assert.equal(f.bytes.length, png.length);
  await assert.rejects(() => addSponsor(q, new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>'.padEnd(80)), 'X', '', 'a'), /PNG, JPG nebo WebP/);
  await assert.rejects(() => addSponsor(q, png, '', '', 'a'), /název/);
  await assert.rejects(() => updateSponsor(q, a.id, { name: 'X', url: 'nesmysl bez tečky' }, 'a'), /Odkaz/);
  await replaceSponsorLogo(q, b.id, png, 'admin:t');
  await deleteSponsor(q, b.id, 'admin:t');
  assert.equal((await model(q)).sponsors.length, 1);
  const st = (await model(q)).tournament.stadium.slides;
  assert.equal(st.sponsors, 10);
});
