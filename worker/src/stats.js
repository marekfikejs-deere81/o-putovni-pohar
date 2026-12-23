// Návštěvnost webu – jen souhrnné počty (migrace 035). Bez cookies, bez IP adres a bez identifikátoru návštěvníka.
// Měření nesmí nikdy ohrozit výsledky: všechny chyby se spolknou a zápis běží až po odeslání odpovědi (waitUntil).

export const STAT_PAGES = { prehled: 'Přehled', program: 'Program', umisteni: 'Umístění', rodice: 'Pro rodiče', obedy: 'Obědy', propozice: 'Propozice', sponzori: 'Sponzoři', mapa: 'Mapa klubů' };
export const STAT_CLICKS = { prenos: 'Přenosy (czechicehockey.tv)', propozice: 'Propozice (PDF)' };
const POLL_PER_MIN = 11.3;   // otevřený web: dotaz + 5 s pauza ≈ 11–12 dotazů za minutu

/** Hrubé zařazení podle hlavičky User-Agent; hlavička sama se nikam neukládá. null = robot. */
export function classifyUA(ua) {
  const s = String(ua || '');
  if (!s || /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|monitor|curl|wget|python|node|axios|lighthouse/i.test(s)) return null;
  const system = /iPhone|iPod/.test(s) ? 'iPhone' : /iPad/.test(s) ? 'iPad' : /Android/.test(s) ? 'Android' : /Windows/.test(s) ? 'Windows'
    : /CrOS/.test(s) ? 'ChromeOS' : /Macintosh/.test(s) ? 'Mac nebo iPad' : /Linux/.test(s) ? 'Linux' : 'Jiný';
  const device = system === 'iPhone' || (system === 'Android' && /Mobile/.test(s)) ? 'Mobil' : system === 'iPad' || system === 'Android' ? 'Tablet'
    : system === 'Mac nebo iPad' ? 'Mac nebo iPad' : system === 'Jiný' ? 'Jiné' : 'Počítač';   // iPad se v Safari hlásí jako Mac
  const browser = /FBAN|FBAV|FB_IAB|Instagram/.test(s) ? 'Facebook / Instagram' : /SamsungBrowser/.test(s) ? 'Samsung Internet' : /EdgA?\/|EdgiOS/.test(s) ? 'Edge'
    : /OPR\/|OPT\//.test(s) ? 'Opera' : /Firefox|FxiOS/.test(s) ? 'Firefox' : /SeznamCz|Seznam/i.test(s) ? 'Seznam' : /Chrome|CriOS/.test(s) ? 'Chrome' : /Safari/.test(s) ? 'Safari' : 'Jiný';
  return { device, system, browser };
}

/** Zpráva z webu → seznam [druh, klíč], které se mají zvýšit o 1. Cokoli neznámého se zahodí. */
export function statEvents(body, ua) {
  if (!body || typeof body !== 'object') return [];
  const c = classifyUA(ua); if (!c) return [];
  const out = [];
  if (body.v === 1) out.push(['navsteva', 'web'], ['zarizeni', c.device], ['system', c.system], ['prohlizec', c.browser], ['zdroj', body.z === 'qr' ? 'QR kód z letáku' : 'Ostatní']);
  if (typeof body.p === 'string' && Object.hasOwn(STAT_PAGES, body.p)) out.push(['stranka', body.p]);
  if (typeof body.k === 'string' && Object.hasOwn(STAT_CLICKS, body.k)) out.push(['klik', body.k]);
  if (Number.isInteger(body.s) && body.s > 0 && body.s < 1e6) out.push(['sponzor', String(body.s)]);
  return out;
}

export async function recordStats(q, events) {
  if (!events.length) return;
  // ORDER BY = stálé pořadí zamykání řádků (souběžné zápisy se navzájem nezablokují)
  await q(`INSERT INTO stat_counter (day, hour, kind, key, n)
    SELECT (now() AT TIME ZONE 'Europe/Prague')::date, extract(hour FROM now() AT TIME ZONE 'Europe/Prague')::int, e->>0, e->>1, 1
    FROM jsonb_array_elements($1::jsonb) e
    WHERE e->>0 <> 'sponzor' OR EXISTS (SELECT 1 FROM sponsor s WHERE s.id::text = e->>1)
    ORDER BY e->>0, e->>1
    ON CONFLICT (day, hour, kind, key) DO UPDATE SET n = stat_counter.n + 1`, [JSON.stringify(events)]);
}

/** Dotazy na výsledky se sčítají v paměti a zapisují nejvýš jednou za 20 s – databázi to nezatíží. */
let live = { minute: 0, n: 0, flushed: 0 };
export function countPoll(now, write) {
  const minute = Math.floor(now / 60000);
  let done = null;
  if (live.n && (minute !== live.minute || now - live.flushed >= 20000)) { done = { minute: live.minute, n: live.n }; live.n = 0; live.flushed = now; }
  live.minute = minute; live.n++;
  if (done) write(done);
}
export const recordPolls = (q, { minute, n }) => q(`INSERT INTO stat_live (minute, n) VALUES (to_timestamp($1::bigint * 60), $2)
  ON CONFLICT (minute) DO UPDATE SET n = stat_live.n + EXCLUDED.n`, [minute, n]);

/** Souhrnné počty nejdéle 13 měsíců, minutové 60 dní. */
export async function cleanStats(q) {
  await q(`DELETE FROM stat_counter WHERE day < current_date - 395`);
  await q(`DELETE FROM stat_live WHERE minute < now() - interval '60 days'`);
}

/** Přehled pro Admin; day = 'YYYY-MM-DD', nebo null = za celou dobu. */
export async function statsReport(q, day) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(day || '') ? day : null;
  const days = await q(`SELECT to_char(day, 'YYYY-MM-DD') AS day, sum(n) FILTER (WHERE kind = 'navsteva')::int AS visits, sum(n) FILTER (WHERE kind = 'stranka')::int AS views
    FROM stat_counter GROUP BY day ORDER BY day`);
  const polls = await q(`SELECT to_char(minute AT TIME ZONE 'Europe/Prague', 'YYYY-MM-DD') AS day, max(n)::int AS peak, sum(n)::int AS total FROM stat_live GROUP BY 1`);
  const totals = await q(`SELECT kind, key, sum(n)::int AS n FROM stat_counter WHERE $1::date IS NULL OR day = $1::date GROUP BY kind, key ORDER BY n DESC, key`, [d]);
  const hours = await q(`SELECT hour::int AS hour, sum(n)::int AS n FROM stat_counter WHERE kind = 'navsteva' AND ($1::date IS NULL OR day = $1::date) GROUP BY hour ORDER BY hour`, [d]);
  const sponsors = await q(`SELECT id, name FROM sponsor`);
  const [now] = await q(`SELECT to_char(now() AT TIME ZONE 'Europe/Prague', 'YYYY-MM-DD') AS today,
    COALESCE((SELECT n FROM stat_live WHERE minute = date_trunc('minute', now()) - interval '1 minute'), 0)::int AS n`);
  const people = (n) => Math.round((n || 0) / POLL_PER_MIN) || (n > 3 ? 1 : 0);
  const byDay = new Map(polls.map((p) => [p.day, p]));
  for (const p of polls) if (!days.some((x) => x.day === p.day)) days.push({ day: p.day, visits: 0, views: 0 });
  days.sort((a, b) => a.day.localeCompare(b.day));
  const names = new Map(sponsors.map((s) => [String(s.id), s.name]));
  const label = (kind, key) => (kind === 'stranka' ? STAT_PAGES[key] : kind === 'klik' ? STAT_CLICKS[key] : kind === 'sponzor' ? names.get(key) || 'Odebraný sponzor' : null) || key;
  const groups = {};
  for (const t of totals) (groups[t.kind] ||= []).push({ label: label(t.kind, t.key), n: t.n });
  return {
    today: now.today, day: d, online: people(now.n),
    days: days.map((x) => ({ day: x.day, visits: x.visits || 0, views: x.views || 0, peak: people(byDay.get(x.day)?.peak), polls: byDay.get(x.day)?.total || 0 })),
    hours: Array.from({ length: 24 }, (_, h) => hours.find((x) => x.hour === h)?.n || 0), groups,
  };
}
