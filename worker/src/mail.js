// Fronta pošty a souhrn obědů. Odesílač (`send`) se předává zvenku – ve Workeru Gmail, v testech náhrada.
import { MailError } from './gmail.js';
import { czk, ORGANIZER_CC } from '../../shared/orders.js';
import { withTx, TOURNAMENT_ID } from './orders.js';
import { model as liveModel } from './results.js';
import { lunchSchedule } from '../../shared/lunch-schedule.js';

export const SENDER = 'marek.fikejs@gmail.com';
export const SENDER_NAME = 'HC Rytíři Vlašim – O putovní pohár';
const BACKOFF_MIN = [1, 2, 5, 10, 30, 60];
const MAX_ATTEMPTS = 8;

/** V testovacím prostředí přesměruje všechny zprávy na testovací příjemce. */
export function applyMailMode(env, row) {
  if ((env.MAIL_MODE || 'test') === 'live') return { to: row.to_addr, cc: row.cc_addr, subject: row.subject, body: row.body_text };
  const test = (env.MAIL_TEST_RECIPIENTS || SENDER).trim();
  return {
    to: test, cc: null,
    subject: `[TEST] ${row.subject}`,
    body: `TESTOVACÍ PROSTŘEDÍ – ve skutečnosti by šlo na: ${row.to_addr}${row.cc_addr ? `, kopie ${row.cc_addr}` : ''}\n\n${row.body_text}`,
  };
}

/**
 * Zpracuje frontu: vybere splatné zprávy, označí je „sending“ (v transakci, SKIP LOCKED),
 * odešle a zapíše výsledek. Zprávy zaseknuté ve stavu „sending“ déle než 10 min přejdou do „unknown“.
 */
export async function processOutbox(q, env, send, { limit = 10, now = new Date(), attach = null } = {}) {
  const nowIso = now.toISOString();
  await q(`UPDATE mail_outbox SET status = 'unknown', last_error = 'Odesílání přerušeno – zkontroluj ve Gmailu (Odeslané).'
           WHERE status = 'sending' AND next_attempt_at < $1::timestamptz - interval '10 minutes'`, [nowIso]);
  const batch = await withTx(q, async () => {
    const rows = await q(
      `SELECT id, kind, dedupe_key, to_addr, cc_addr, subject, body_text, attempts FROM mail_outbox
       WHERE status = 'pending' AND next_attempt_at <= $1 ORDER BY id LIMIT $2 FOR UPDATE SKIP LOCKED`,
      [nowIso, limit],
    );
    if (rows.length) {
      await q(`UPDATE mail_outbox SET status = 'sending', attempts = attempts + 1, next_attempt_at = $2 WHERE id = ANY($1::bigint[])`,
        [rows.map((r) => r.id), nowIso]);
    }
    return rows;
  });
  const results = [];
  for (const row of batch) {
    const msg = applyMailMode(env, row);
    try {
      if (attach) { const att = await attach(row); if (att?.length) msg.attachments = att; }
      const id = await send({ from: SENDER, fromName: SENDER_NAME, ...msg });
      await q(`UPDATE mail_outbox SET status = 'sent', gmail_message_id = $2, sent_at = $3, last_error = NULL WHERE id = $1`, [row.id, id, nowIso]);
      results.push({ id: row.id, status: 'sent' });
    } catch (e) {
      const kind = e instanceof MailError ? e.kind : 'unknown';
      const attempts = row.attempts + 1;
      if ((kind === 'retry' || kind === 'auth') && attempts < MAX_ATTEMPTS) {
        const wait = BACKOFF_MIN[Math.min(attempts - 1, BACKOFF_MIN.length - 1)];
        await q(`UPDATE mail_outbox SET status = 'pending', last_error = $2, next_attempt_at = $3::timestamptz + make_interval(mins => $4) WHERE id = $1`,
          [row.id, String(e.message).slice(0, 500), nowIso, wait]);
        results.push({ id: row.id, status: 'pending' });
      } else {
        const status = kind === 'unknown' ? 'unknown' : 'failed';
        await q(`UPDATE mail_outbox SET status = $2, last_error = $3 WHERE id = $1`, [row.id, status, String(e.message).slice(0, 500)]);
        results.push({ id: row.id, status });
      }
      if (kind === 'auth') break; // bez platného spárování nemá smysl zkoušet další zprávy
    }
  }
  return results;
}

/** Data souhrnu obědů ze skutečné databáze (včetně neobjednaných) – pro text e-mailu i PDF přílohu. */
export async function summaryData(q) {
  const [t] = await q(`SELECT name, day::text AS day, lunch_price_player_czk AS pp, lunch_price_staff_czk AS ps, lunch_menu AS menu FROM tournament WHERE id = $1`, [TOURNAMENT_ID]);
  const rows = await q(
    `SELECT k.key, k.label, o.players, o.staff, o.note, o.email, o.updated_at
     FROM order_key k LEFT JOIN lunch_order o ON o.key = k.key
     ORDER BY CASE WHEN k.key = 'VLS' THEN 0 ELSE 1 END, k.label`,
  );
  const teams = rows.map((r) => ({
    key: r.key, label: r.label, ordered: r.players !== null,
    players: r.players, staff: r.staff, note: r.note || '', email: r.email || '',
    portions: r.players === null ? null : r.players + r.staff,
    price: r.players === null ? null : r.players * t.pp + r.staff * t.ps,
  }));
  const ordered = teams.filter((x) => x.ordered);
  const P = ordered.reduce((a, r) => a + r.players, 0);
  const S = ordered.reduce((a, r) => a + r.staff, 0);
  let schedule = [];
  try { schedule = lunchSchedule(await liveModel(q)); } catch { schedule = []; }   // časy obědů po týmech (bez nich souhrn projde)
  return { t, teams, ordered: ordered.length, missing: teams.filter((x) => !x.ordered), P, S, priceP: P * t.pp, priceS: S * t.ps, total: P * t.pp + S * t.ps, schedule };
}

/** Text souhrnu. stage: 'pre' = průběžný před uzávěrkou (10. 12.), 'final' = po uzávěrce (13. 12.). */
export async function buildSummary(q, stage = 'final') {
  const d = await summaryData(q);
  const { t } = d;
  const pre = stage === 'pre';
  const stamp = new Intl.DateTimeFormat('cs-CZ', { timeZone: 'Europe/Prague', dateStyle: 'medium', timeStyle: 'short' }).format(new Date());
  const lines = [
    'Dobrý den,',
    '',
    stage === 'now'
      ? `posíláme aktuální přehled objednaných obědů na ${t.name} (pondělí 28. 12. 2026) – stav k ${stamp}, včetně objednávek a změn zadaných správcem.`
      : pre
      ? `posíláme průběžný souhrn objednaných obědů na ${t.name} (pondělí 28. 12. 2026). Objednávky jsou otevřené do 12. 12. 2026 včetně.`
      : `posíláme souhrn objednaných obědů na ${t.name} (pondělí 28. 12. 2026) po uzávěrce 12. 12. 2026.`,
    `Menu: ${t.menu} · hráč ${czk(t.pp)}, realizační tým ${czk(t.ps)}.`,
    'Přehled je také v přiloženém PDF.',
    '',
    ...(d.missing.length
      ? [`!!! ZATÍM NEOBJEDNALI (${d.missing.length}) – ${pre ? 'prosíme zaurgovat' : 'po uzávěrce bez objednávky'}:`, ...d.missing.map((r) => `    ✗ ${r.label}`), '']
      : ['Objednaly všechny týmy.', '']),
    'Objednávky podle týmů:',
    ...d.teams.map((r) => r.ordered
      ? `• ${r.label}: hráči ${r.players}, realizační tým ${r.staff}, celkem ${r.portions} porcí (${czk(r.price)})${r.email ? ` · ${r.email}` : ''}${r.note ? ` · pozn.: ${r.note}` : ''}`
      : `• ${r.label}: NEOBJEDNÁNO`),
    '',
    `Objednalo: ${d.ordered} z ${d.teams.length}`,
    `Celkem hráči: ${d.P}, realizační tým: ${d.S}`,
    `CELKEM PORCÍ: ${d.P + d.S}`,
    `CELKOVÁ CENA: ${czk(d.total)} (hráči ${czk(d.priceP)} + realizační tým ${czk(d.priceS)})`,
    '',
    ...(d.schedule?.length ? ['Časy obědů (týmy, které jdou spolu):', ...d.schedule.flatMap((w) => [
      `${w.time}`,
      ...w.teams.map((x) => `    • ${x.name} – poslední zápas před obědem ${x.before ? `končí ${x.before.end}` : '—'}, další zápas ${x.after ? `v ${x.after.start}` : '—'}`),
    ]), ''] : []),
    'HC Rytíři Vlašim',
  ];
  const subject = stage === 'now'
    ? `Aktuální přehled obědů – ${t.name} – ${d.P + d.S} porcí`
    : pre
    ? `Průběžný souhrn obědů – ${t.name} – objednalo ${d.ordered} z ${d.teams.length}`
    : `Souhrn obědů – ${t.name} – ${d.P + d.S} porcí`;
  return { subject, body: lines.join('\n') };
}

/** Termíny souhrnů pro Martina Kakose (UTC). 10. 12. průběžný, 13. 12. po uzávěrce – obojí 8:00 Praha. */
export function summaryTimes(env) {
  const list = String(env.SUMMARY_TIMES || '2026-12-10T07:00:00Z,' + (env.SUMMARY_AT || '2026-12-13T07:00:00Z'))
    .split(',').map((x) => x.trim()).filter(Boolean).sort();
  return list.map((at, i) => ({ at, stage: i === list.length - 1 ? 'final' : 'pre' }));
}

/**
 * Zařadí souhrn do fronty, pokud nastal jeho čas a ještě nebyl zařazen. Jediný klíč na turnaj a termín,
 * takže po výpadku se zmeškaný souhrn odešle právě jednou – ale jen ten poslední splatný (zastaralý průběžný ne).
 */
export async function maybeQueueSummary(q, env, now = new Date()) {
  const due = summaryTimes(env).filter((x) => now >= new Date(x.at));
  if (!due.length) return false;
  const { at, stage } = due[due.length - 1];
  const key = `summary:${TOURNAMENT_ID}:${at}`;
  const [exists] = await q(`SELECT 1 FROM mail_outbox WHERE dedupe_key = $1`, [key]);
  if (exists) return false;
  const s = await buildSummary(q, stage);
  const ins = await q(
    `INSERT INTO mail_outbox (kind, dedupe_key, to_addr, subject, body_text) VALUES ('lunch_summary', $1, $2, $3, $4)
     ON CONFLICT (dedupe_key) DO NOTHING RETURNING id`,
    [key, ORGANIZER_CC, s.subject, s.body],
  );
  return ins.length > 0;
}

/** Správce ručně pošle Martinu Kakosovi aktuální přehled obědů (PDF se přiloží při odeslání). */
export async function queueSummaryNow(q, actor) {
  const s = await buildSummary(q, 'now');
  const key = `summary-now:${TOURNAMENT_ID}:${Date.now()}`;
  await q(`INSERT INTO mail_outbox (kind, dedupe_key, to_addr, subject, body_text) VALUES ('lunch_summary', $1, $2, $3, $4)`, [key, ORGANIZER_CC, s.subject, s.body]);
  await q(`INSERT INTO audit_log (actor, action, after) VALUES ($1, 'lunch_summary.send_now', $2)`, [actor, JSON.stringify({ to: ORGANIZER_CC, subject: s.subject })]);
  return { to: ORGANIZER_CC, subject: s.subject };
}

/** Má zpráva dostat PDF přílohu se souhrnem obědů? */
export const wantsSummaryPdf = (row) => row.kind === 'lunch_summary' || String(row.dedupe_key || '').startsWith('test:summary:');

/** Zkušební souhrn / zkušební e-mail na žádost správce (vždy jen pořadateli). */
export async function queueTest(q, kind, to) {
  const key = `test:${kind}:${Date.now()}`;
  const s = kind === 'summary' ? await buildSummary(q, new Date() < new Date('2026-12-13T00:00:00+01:00') ? 'pre' : 'final')
    : { subject: 'Zkušební e-mail – O putovní pohár', body: 'Tento e-mail ověřuje, že odesílání z webu turnaje funguje.\n\nHC Rytíři Vlašim' };
  await q(`INSERT INTO mail_outbox (kind, dedupe_key, to_addr, subject, body_text) VALUES ('test', $1, $2, $3, $4)`,
    [key, to, `[ZKOUŠKA] ${s.subject}`, s.body]);
}

/** Přehled pro Admin. */
export async function mailStatus(q) {
  const [acc] = await q(`SELECT account_email, updated_at FROM oauth_account WHERE provider = 'google'`);
  const rows = await q(`SELECT id, kind, to_addr, cc_addr, subject, status, attempts, last_error, gmail_message_id, created_at, sent_at, next_attempt_at
                        FROM mail_outbox ORDER BY id DESC LIMIT 60`);
  const [c] = await q(`SELECT count(*) FILTER (WHERE status = 'pending')::int AS pending, count(*) FILTER (WHERE status IN ('failed','unknown'))::int AS problems FROM mail_outbox`);
  return { gmail: acc ? { email: acc.account_email, updatedAt: acc.updated_at } : null, counts: c, messages: rows };
}

/** Ruční zásah správce u problémové zprávy. */
export async function adminMailAction(q, id, action, actor) {
  const [m] = await q(`SELECT id, status FROM mail_outbox WHERE id = $1`, [id]);
  if (!m) return { ok: false };
  if (action === 'retry' && ['failed', 'unknown'].includes(m.status)) {
    await q(`UPDATE mail_outbox SET status = 'pending', next_attempt_at = now(), last_error = NULL WHERE id = $1`, [id]);
  } else if (action === 'mark-sent' && m.status === 'unknown') {
    await q(`UPDATE mail_outbox SET status = 'sent', sent_at = now(), last_error = 'Potvrzeno ručně ve Gmailu' WHERE id = $1`, [id]);
  } else {
    return { ok: false };
  }
  await q(`INSERT INTO audit_log (actor, action, after) VALUES ($1, $2, $3)`, [actor, `mail.${action}`, JSON.stringify({ id })]);
  return { ok: true };
}
