import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { migrate, seed } from '../db/apply.mjs';

test('E-maily objednatelů: do 31. 3. 2027 beze změny, potom zmizí ze všech tabulek a nic se znovu neodešle', async () => {
  const db = new PGlite();
  const exec = (s, p) => (p ? db.query(s, p) : db.exec(s).then((r) => r.at(-1) || { rows: [] }));
  await db.exec('CREATE ROLE app_runtime LOGIN');
  await migrate(exec, () => {}); await seed(exec, () => {});
  const q = async (s, p = []) => (await db.query(s, p)).rows;
  const M = 'trener@example.cz';
  await q(`INSERT INTO lunch_order (key, players, staff, email, updated_by) VALUES ('BEN', 12, 3, $1, 'team:BEN')`, [M]);
  await q(`INSERT INTO lunch_order_history (key, version, players, staff, note, email, changed_by) VALUES ('BEN', 1, 12, 3, '', $1, 'team:BEN')`, [M]);
  await q(`INSERT INTO request_key (key, response) VALUES ('k', jsonb_build_object('email', $1::text))`, [M]);
  await q(`INSERT INTO mail_outbox (kind, dedupe_key, to_addr, subject, body_text, status) VALUES ('order_confirmation', 'a', $1, 'S', 'x ' || $1, 'sent'), ('lunch_summary', 'b', $1, 'S', $1, 'pending')`, [M]);
  await q(`INSERT INTO audit_log (actor, action, before, after) VALUES ('admin:x', 'lunch_order.save', NULL, jsonb_build_object('email', $1::text, 'players', 12)), ('oauth', 'gmail.paired', NULL, '{"email":"spravce@example.cz"}')`, [M]);
  const everywhere = async () => {
    let n = 0;
    for (const t of await q(`SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'public'`)) n += (await q(`SELECT count(*)::int AS c FROM ${t.t} x WHERE x::text LIKE '%${M}%'`))[0].c;
    return n;
  };
  await db.exec('SET ROLE app_runtime');   // přesně s právy Workeru
  assert.equal((await q('SELECT smazat_emaily_objednavek() AS n'))[0].n, 0);
  await db.exec('RESET ROLE');
  assert.equal(await everywhere(), 6);
  const [{ d }] = await q(`SELECT pg_get_functiondef('smazat_emaily_objednavek()'::regprocedure) AS d`);
  assert.match(d, /'2027-03-31'/);
  await db.exec(d.replace('2027-03-31', '2026-01-01'));
  await db.exec('SET ROLE app_runtime');
  assert.equal((await q('SELECT smazat_emaily_objednavek() AS n'))[0].n, 6);
  assert.equal((await q('SELECT smazat_emaily_objednavek() AS n'))[0].n, 0);
  await db.exec('RESET ROLE');
  assert.equal(await everywhere(), 0);
  assert.deepEqual(await q(`SELECT players, staff, email FROM lunch_order`), [{ players: 12, staff: 3, email: '' }]);
  assert.deepEqual(await q(`SELECT dedupe_key, status FROM mail_outbox ORDER BY 1`), [{ dedupe_key: 'a', status: 'sent' }, { dedupe_key: 'b', status: 'failed' }]);
  assert.equal((await q(`SELECT after->>'email' AS e FROM audit_log WHERE action = 'gmail.paired'`))[0].e, 'spravce@example.cz');
  assert.equal((await q(`SELECT count(*)::int AS c FROM audit_log WHERE action = 'emails.purged'`))[0].c, 1);
});
