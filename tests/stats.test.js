import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { migrate, seed } from '../db/apply.mjs';
import { classifyUA, statEvents, recordStats, countPoll, recordPolls, cleanStats, statsReport } from '../worker/src/stats.js';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const EDGE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0';

test('Zařazení zařízení podle prohlížeče', () => {
  assert.deepEqual(classifyUA(IPHONE), { device: 'Mobil', system: 'iPhone', browser: 'Safari' });
  assert.deepEqual(classifyUA(ANDROID), { device: 'Mobil', system: 'Android', browser: 'Chrome' });
  assert.deepEqual(classifyUA(ANDROID.replace(' Mobile', '')), { device: 'Tablet', system: 'Android', browser: 'Chrome' });
  assert.deepEqual(classifyUA(EDGE), { device: 'Počítač', system: 'Windows', browser: 'Edge' });
  assert.equal(classifyUA('facebookexternalhit/1.1'), null);
  assert.equal(classifyUA(''), null);
});

test('Neznámá nebo podvržená data se zahodí', () => {
  assert.deepEqual(statEvents({ p: 'neexistuje', k: 'constructor', s: 'x' }, IPHONE), []);
  assert.deepEqual(statEvents(null, IPHONE), []);
  assert.deepEqual(statEvents({ p: 'program' }, 'Googlebot'), []);
  assert.equal(statEvents({ v: 1, p: 'prehled' }, IPHONE).length, 6);
});

test('Součty, přehled pro Admin a mazání; v databázi není nic o jednotlivci', async () => {
  const db = new PGlite();
  const exec = (s, p) => (p ? db.query(s, p) : db.exec(s).then((r) => r.at(-1) || { rows: [] }));
  await migrate(exec, () => {}); await seed(exec, () => {});
  const q = async (s, p = []) => (await db.query(s, p)).rows;
  const [sp] = await q(`SELECT id, name FROM sponsor ORDER BY sort LIMIT 1`);
  await recordStats(q, statEvents({ v: 1, p: 'prehled', z: 'qr' }, IPHONE));
  await recordStats(q, statEvents({ v: 1, p: 'program' }, ANDROID));
  await recordStats(q, statEvents({ p: 'program' }, ANDROID));
  await recordStats(q, statEvents({ s: Number(sp.id) }, IPHONE));
  await recordStats(q, statEvents({ s: 999999 }, IPHONE));   // neexistující sponzor
  await recordStats(q, statEvents({ k: 'prenos' }, EDGE));
  const m = Math.floor(Date.now() / 60000) - 1;
  await recordPolls(q, { minute: m, n: 100 }); await recordPolls(q, { minute: m, n: 13 });
  const r = await statsReport(q, null), sum = (k) => r.days.reduce((a, d) => a + d[k], 0);
  assert.equal(sum('visits'), 2); assert.equal(sum('views'), 3); assert.equal(Math.max(...r.days.map((d) => d.peak)), 10);
  assert.deepEqual(r.groups.stranka, [{ label: 'Program', n: 2 }, { label: 'Přehled', n: 1 }]);
  assert.deepEqual(r.groups.sponzor, [{ label: sp.name, n: 1 }]);
  assert.equal(r.hours.reduce((a, b) => a + b, 0), 2);
  assert.equal((await statsReport(q, '2020-01-01')).groups.stranka, undefined);
  assert.equal((await statsReport(q, "x'; DROP")).day, null);
  const cols = (await q(`SELECT column_name FROM information_schema.columns WHERE table_name IN ('stat_counter', 'stat_live') ORDER BY 1`)).map((x) => x.column_name);
  assert.deepEqual(cols, ['day', 'hour', 'key', 'kind', 'minute', 'n', 'n']);
  await q(`INSERT INTO stat_counter (day, hour, kind, key, n) VALUES (current_date - 400, 1, 'navsteva', 'web', 5)`);
  await cleanStats(q);
  assert.equal((await q(`SELECT count(*)::int AS c FROM stat_counter WHERE day < current_date - 395`))[0].c, 0);
});

test('Dotazy se zapisují nejvýš jednou za 20 s a při přechodu minuty se neztratí', () => {
  const w = [], t0 = 1_800_000_000_000;
  for (let i = 0; i <= 60; i++) countPoll(t0 + i * 1000, (x) => w.push(x));
  assert.equal(w.length <= 4, true);
  assert.equal(w.filter((x) => x.minute === t0 / 60000).reduce((a, x) => a + x.n, 0), 60);
});
