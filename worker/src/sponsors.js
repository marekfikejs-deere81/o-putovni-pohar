// Sponzoři: správa v Adminu (logo PNG/JPG/WebP, název, odkaz, pořadí). Logo veřejně z /api/sponsor-logo/:id?v=verze.
import { ApiError } from './errors.js';
import { withTx, TOURNAMENT_ID } from './orders.js';

export const MAX_LOGO = 3 * 1024 * 1024;
const toB64 = (bytes) => { let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(bin); };

/** Typ obrázku podle obsahu (ne podle hlavičky). SVG záměrně ne – kvůli bezpečnosti. */
export function sniffImage(b) {
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 12 && String.fromCharCode(...b.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...b.subarray(8, 12)) === 'WEBP') return 'image/webp';
  return null;
}
function cleanText(name, url) {
  const n = String(name ?? '').normalize('NFC').replace(/[\u0000-\u001f]/g, '').trim();
  if (!n) throw new ApiError(422, 'Vyplň název sponzora.');
  if (n.length > 120) throw new ApiError(422, 'Název je delší než 120 znaků.');
  let u = String(url ?? '').trim();
  if (u && !/^https?:\/\//i.test(u)) u = `https://${u}`;
  if (u && (u.length > 300 || !/^https?:\/\/[^\s<>"']+\.[^\s<>"']+$/i.test(u))) throw new ApiError(422, 'Odkaz na web není platný (např. www.firma.cz).');
  return { name: n, url: u };
}
function checkLogo(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 50) throw new ApiError(422, 'Vyber obrázek loga.');
  if (bytes.length > MAX_LOGO) throw new ApiError(413, 'Logo je větší než 3 MB.');
  const mime = sniffImage(bytes);
  if (!mime) throw new ApiError(422, 'Logo musí být PNG, JPG nebo WebP (ideálně PNG s průhledným pozadím).');
  return mime;
}
const bump = (q) => q(`UPDATE tournament SET revision = revision + 1 WHERE id = $1`, [TOURNAMENT_ID]);
const audit = (q, actor, action, before, after) => q(`INSERT INTO audit_log (actor, action, before, after) VALUES ($1, $2, $3, $4)`,
  [actor, action, before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null]);

export async function addSponsor(q, bytes, name, url, actor) {
  const t = cleanText(name, url);
  const mime = checkLogo(bytes);
  return withTx(q, async () => {
    const [r] = await q(
      `INSERT INTO sponsor (name, url, logo, logo_mime, sort, updated_by)
       VALUES ($1, $2, decode($3, 'base64'), $4, COALESCE((SELECT max(sort) + 1 FROM sponsor), 1), $5) RETURNING id`,
      [t.name, t.url, toB64(bytes), mime, actor],
    );
    await audit(q, actor, 'sponsor.add', null, { id: r.id, ...t });
    await bump(q);
    return { id: r.id };
  });
}

export async function updateSponsor(q, id, body, actor) {
  const t = cleanText(body?.name, body?.url);
  return withTx(q, async () => {
    const [b] = await q(`SELECT name, url FROM sponsor WHERE id = $1 FOR UPDATE`, [id]);
    if (!b) throw new ApiError(404, 'Sponzor nenalezen.');
    await q(`UPDATE sponsor SET name = $2, url = $3, updated_at = now(), updated_by = $4 WHERE id = $1`, [id, t.name, t.url, actor]);
    await audit(q, actor, 'sponsor.update', b, t);
    await bump(q);
    return { ok: true };
  });
}

export async function replaceSponsorLogo(q, id, bytes, actor) {
  const mime = checkLogo(bytes);
  return withTx(q, async () => {
    const r = await q(`UPDATE sponsor SET logo = decode($2, 'base64'), logo_mime = $3, version = version + 1, updated_at = now(), updated_by = $4
                       WHERE id = $1 RETURNING name`, [id, toB64(bytes), mime, actor]);
    if (!r.length) throw new ApiError(404, 'Sponzor nenalezen.');
    await audit(q, actor, 'sponsor.logo', null, { id, name: r[0].name, size: bytes.length });
    await bump(q);
    return { ok: true };
  });
}

/** Verze loga pro stadionovou LED obrazovku (PNG připravené v Adminu); prázdné tělo = odebrat. */
export async function setSponsorStadiumLogo(q, id, bytes, actor) {
  let b64 = null;
  if (bytes?.length) {
    if (sniffImage(bytes) !== 'image/png') throw new ApiError(422, 'Verze pro obrazovku musí být PNG.');
    if (bytes.length > MAX_LOGO) throw new ApiError(413, 'Logo je větší než 3 MB.');
    b64 = toB64(bytes);
  }
  return withTx(q, async () => {
    const r = await q(`UPDATE sponsor SET logo_stadium = CASE WHEN $2::text IS NULL THEN NULL ELSE decode($2, 'base64') END,
                         version = version + 1, updated_at = now(), updated_by = $3 WHERE id = $1 RETURNING name`, [id, b64, actor]);
    if (!r.length) throw new ApiError(404, 'Sponzor nenalezen.');
    await audit(q, actor, 'sponsor.stadium_logo', null, { id, name: r[0].name, size: bytes?.length || 0 });
    await bump(q);
    return { ok: true };
  });
}

export async function deleteSponsor(q, id, actor) {
  return withTx(q, async () => {
    const r = await q(`DELETE FROM sponsor WHERE id = $1 RETURNING name, url`, [id]);
    if (!r.length) throw new ApiError(404, 'Sponzor nenalezen.');
    await audit(q, actor, 'sponsor.delete', { id, ...r[0] }, null);
    await bump(q);
    return { ok: true };
  });
}

export async function moveSponsor(q, id, dir, actor) {
  return withTx(q, async () => {
    const rows = await q(`SELECT id FROM sponsor ORDER BY sort, id FOR UPDATE`);
    const i = rows.findIndex((r) => r.id === id);
    if (i < 0) throw new ApiError(404, 'Sponzor nenalezen.');
    const j = i + (dir < 0 ? -1 : 1);
    if (j < 0 || j >= rows.length) return { ok: true };
    [rows[i], rows[j]] = [rows[j], rows[i]];
    for (let k = 0; k < rows.length; k++) await q(`UPDATE sponsor SET sort = $2 WHERE id = $1`, [rows[k].id, k + 1]);
    await audit(q, actor, 'sponsor.move', null, { id, dir });
    await bump(q);
    return { ok: true };
  });
}

export async function loadSponsorLogo(q, id, stadium = false) {
  const [r] = await q(`SELECT CASE WHEN $2 AND logo_stadium IS NOT NULL THEN 'image/png' ELSE logo_mime END AS mime,
                         encode(CASE WHEN $2 AND logo_stadium IS NOT NULL THEN logo_stadium ELSE logo END, 'base64') AS b64
                       FROM sponsor WHERE id = $1`, [id, stadium]);
  if (!r) return null;
  return { mime: r.mime, bytes: Uint8Array.from(atob(r.b64), (c) => c.charCodeAt(0)) };
}
