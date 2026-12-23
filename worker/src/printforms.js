// Tiskové formuláře pro ruční zápis (Admin → Ruční zápis). Generují se vždy z aktuálních dat
// (týmy, skupiny, rozpis), takže po změně názvu týmu nebo rozpisu je PDF hned aktuální.
//  1 = obě křížové tabulky na A4 na výšku (desky na led)
//  2 = křížová tabulka A, A4 na šířku (stěna)
//  3 = křížová tabulka B, A4 na šířku (stěna)
//  4 = utkání o umístění, A4 na výšku (stěna)
//  vse = všechny 4 listy v jednom PDF
import { PDFDocument, rgb, pushGraphicsState, popGraphicsState, concatTransformationMatrix } from 'pdf-lib';
import qrcode from 'qrcode-generator';
import QRMASK from './letak-qr-mask.json' with { type: 'json' };
import fontkit from '@pdf-lib/fontkit';
import { toHHMM } from '../../shared/schedule.js';
import { lunchGaps } from '../../shared/lunch-gaps.js';

const mm = 72 / 25.4;
const A4P = [595.28, 841.89];
const A4L = [841.89, 595.28];
const hex = (h) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
const NAVY = hex('#0b2a55'), BLUE = hex('#1f5fbf'), GREY = hex('#6b7280'), LINE = hex('#9aa3b2');
const ORANGE = hex('#c2410c'), WHITE = rgb(1, 1, 1), BLACK = rgb(0, 0, 0);
const DIAG = hex('#d5dbe5'), ZEBRA = hex('#f7f9fc'), GRID = hex('#8b97a8'), FRAME = hex('#5b6b82');
const TITLE = 'Vánoční turnaj 2. tříd O putovní pohár · HC Rytíři Vlašim · 28. 12. 2026';

export const PRINT_FORMS = {
  1: { file: '1_krizove_tabulky_A+B_A4.pdf', title: 'Křížové tabulky A + B (A4 na výšku, desky)' },
  2: { file: '2_krizova_tabulka_A_A4_sirka.pdf', title: 'Křížová tabulka A (A4 na šířku, stěna)' },
  3: { file: '3_krizova_tabulka_B_A4_sirka.pdf', title: 'Křížová tabulka B (A4 na šířku, stěna)' },
  4: { file: '4_utkani_o_umisteni_A4.pdf', title: 'Utkání o umístění (A4 na výšku, stěna)' },
  vse: { file: 'rucni_zapis_vse.pdf', title: 'Všechny 4 listy v jednom PDF' },
  obedy: { file: 'obedova_okna_s_objednavkami_A4.pdf', title: 'Obědová okna s objednávkami (A4)' },
};

/** Rozdělí název na dva řádky, pokud tým nemá line1/line2. */
function lines(t) {
  if (t.lines?.[0]) return [t.lines[0], t.lines[1] || ''];
  const w = t.name.split(' ');
  const h = Math.ceil(w.length / 2);
  return [w.slice(0, h).join(' '), w.slice(h).join(' ')];
}

class Pg {
  constructor(page, f, fb) { this.p = page; this.f = f; this.fb = fb; }
  font(b) { return b ? this.fb : this.f; }
  w(s, size, b) { return this.font(b).widthOfTextAtSize(String(s), size); }
  text(s, x, y, size, { b = false, color = BLACK } = {}) { if (s) this.p.drawText(String(s), { x, y, size, font: this.font(b), color }); }
  center(s, x, y, size, o = {}) { this.text(s, x - this.w(s, size, o.b) / 2, y, size, o); }
  right(s, x, y, size, o = {}) { this.text(s, x - this.w(s, size, o.b), y, size, o); }
  line(x1, y1, x2, y2, color, t = 0.6) { this.p.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: t, color }); }
  fill(x, y, w, h, color) { this.p.drawRectangle({ x, y, width: w, height: h, color }); }
  box(x, y, w, h, color, t = 0.8) { this.p.drawRectangle({ x, y, width: w, height: h, borderColor: color, borderWidth: t }); }
  fit(s, size, b, max) { let z = size; while (z > 4 && this.w(s, z, b) > max) z -= 0.2; return z; }
}

/** Loga HC Rytíři Vlašim a turnaje (PNG bajty) → vložené obrázky; chybějící se tiše vynechá. */
// JPEG (bez dekódování) – PNG s průhledností je pro limit CPU Workeru příliš drahé.
export async function embedBrand(pdf, b = {}, ice = false) {
  const one = async (bytes) => {
    try { if (!bytes) return null; return bytes[0] === 0xff && bytes[1] === 0xd8 ? await pdf.embedJpg(bytes) : await pdf.embedPng(bytes); } catch { return null; }
  };
  return ice ? { hc: await one(b.hcIce || b.hc), cup: await one(b.cupIce || b.cup) } : { hc: await one(b.hc), cup: await one(b.cup) };
}
function drawLogo(pg, img, x, y, h) {
  if (!img) return;
  const s = Math.min(h / img.width, h / img.height);
  const w = img.width * s, hh = img.height * s;
  pg.p.drawImage(img, { x: x + (h - w) / 2, y: y + (h - hh) / 2, width: w, height: hh });
}

function scoreLine(pg, x, y, w, label, fs) {
  const L = fs * 1.25, bw = fs * 1.55, tail = fs * 0.65;
  pg.text(label, x, y, fs * 0.8, { color: GREY });
  const rem = w - L - bw - tail - fs * 0.4;
  const colon = fs * 0.9, sw = (rem - colon) / 2, lx = x + L;
  pg.line(lx, y - 1, lx + sw, y - 1, LINE);
  pg.center(':', lx + sw + colon / 2, y, fs, { b: true });
  pg.line(lx + sw + colon, y - 1, lx + rem, y - 1, LINE);
  const bx = lx + rem + fs * 0.4;
  pg.box(bx, y - fs * 0.4, bw, fs * 1.35, BLUE, 0.8);
  pg.text('b', bx + bw + 2, y, fs * 0.7, { color: BLUE });
}

function crossTable(pg, D, g, x, top, width, rowH, fs, headH) {
  const T = D.groups[g];
  const teamW = width * 0.15, rest = width - teamW;
  const totW = [rest * 0.095, rest * 0.058, rest * 0.058];
  const cellW = (rest - totW.reduce((a, b) => a + b, 0)) / T.length;
  pg.text(`Skupina ${g}`, x, top - fs * 1.4, fs * 1.5, { b: true, color: NAVY });
  pg.right('Skóre i body zapisujte z pohledu týmu v řádku · body za poločas: výhra 2 · remíza 1 · prohra 0', x + width, top - fs * 1.4, fs * 0.75, { color: GREY });
  const y0 = top - fs * 2.2;
  pg.fill(x, y0 - headH, width, headH, NAVY);
  pg.text('Tým', x + 4, y0 - headH / 2 - fs * 0.3, fs * 0.85, { b: true, color: WHITE });
  let cx = x + teamW;
  for (const t of T) {
    const [l1, l2] = lines(t);
    const z = Math.min(fs * 0.78, pg.fit(l1, fs * 0.78, true, cellW - 6), pg.fit(l2, fs * 0.78, true, cellW - 6));
    pg.center(l1, cx + cellW / 2, y0 - headH / 2 + fs * 0.15, z, { b: true, color: WHITE });
    pg.center(l2, cx + cellW / 2, y0 - headH / 2 - fs * 0.85, z, { b: true, color: WHITE });
    cx += cellW;
  }
  [['Skóre', 'celkem'], ['Body', 'celkem'], ['Pořadí']].forEach((parts, k) => {
    const w = totW[k];
    pg.fill(cx, y0 - headH, w, headH, k === 2 ? ORANGE : BLUE);
    const hf = Math.min(...parts.map((p) => pg.fit(p, fs * 0.75, true, w - 4)));
    parts.forEach((p, i) => pg.center(p, cx + w / 2, y0 - headH / 2 + (parts.length / 2 - i - 0.8) * fs * 0.9, hf, { b: true, color: WHITE }));
    cx += w;
  });
  let y = y0 - headH;
  T.forEach((t, i) => {
    const yb = y - rowH;
    if (i % 2) pg.fill(x, yb, width, rowH, ZEBRA);
    const lh = Math.min(rowH * 0.55, teamW * 0.3);
    drawLogo(pg, D.logos.get(t.id), x + 3, yb + (rowH - lh) / 2, lh);
    const tx = x + lh + 7;
    const ls = lines(t);
    const nf = Math.min(...ls.map((l) => pg.fit(l, fs * 0.95, true, teamW - lh - 10)));
    pg.text(ls[0], tx, yb + rowH / 2 + fs * 0.15, nf, { b: true });
    pg.text(ls[1], tx, yb + rowH / 2 - fs * 0.95, nf, { b: true });
    pg.text(`${g}${t.slot}`, tx, yb + 3, fs * 0.65, { color: GREY });
    let cx2 = x + teamW;
    for (const o of T) {
      if (o.id === t.id) {
        pg.fill(cx2, yb, cellW, rowH, DIAG);
        pg.line(cx2, yb, cx2 + cellW, yb + rowH, hex('#b8c0cc'));
      } else {
        const w = D.when.get([t.id, o.id].sort((a, b) => a - b).join('-'));
        if (w) pg.text(`${w.start} · plocha ${w.rink}`, cx2 + 3, yb + rowH - fs * 0.8, fs * 0.62, { color: GREY });
        const gap = (rowH - fs * 1.1) / 2.6;
        scoreLine(pg, cx2 + 4, yb + rowH - fs * 1.1 - gap * 0.95, cellW - 8, '1.', fs);
        scoreLine(pg, cx2 + 4, yb + rowH - fs * 1.1 - gap * 1.95, cellW - 8, '2.', fs);
      }
      cx2 += cellW;
    }
    const w0 = totW[0], my = yb + rowH * 0.42;
    pg.line(cx2 + w0 * 0.1, my, cx2 + w0 * 0.43, my, LINE);
    pg.center(':', cx2 + w0 / 2, my + 1, fs * 1.1, { b: true });
    pg.line(cx2 + w0 * 0.57, my, cx2 + w0 * 0.9, my, LINE);
    cx2 += w0;
    totW.slice(1).forEach((w, k) => {
      const s = Math.min(w * 0.72, rowH * 0.62);
      pg.box(cx2 + (w - s) / 2, yb + (rowH - s) / 2, s, s, k === 0 ? BLUE : ORANGE, 1.2);
      cx2 += w;
    });
    y = yb;
  });
  pg.box(x, y, width, y0 - y, FRAME, 0.8);
  let yy = y0 - headH;
  for (let i = 0; i < T.length; i++) { pg.line(x, yy, x + width, yy, GRID, 0.5); yy -= rowH; }
  const xs = [];
  for (let k = 0; k <= T.length; k++) xs.push(x + teamW + cellW * k);
  let acc = xs[xs.length - 1];
  for (const w of totW.slice(0, -1)) { acc += w; xs.push(acc); }
  for (const xv of xs) pg.line(xv, y, xv, y0 - headH, GRID, 0.5);
  pg.line(xs[T.length], y, xs[T.length], y0, NAVY, 1.4);
  return y;
}

/** Symetrická hlavička: vlevo HC Rytíři Vlašim, uprostřed nadpis, vpravo logo turnaje O putovní pohár. */
function header(pg, D, W, H, title, sub) {
  const L = 14 * mm, room = W - 2 * (12 * mm + L + 4 * mm);
  drawLogo(pg, D.brand?.hc || D.homeLogo, 12 * mm, H - 23 * mm, L);
  drawLogo(pg, D.brand?.cup, W - 12 * mm - L, H - 23 * mm, L);
  pg.center(title, W / 2, H - 15 * mm, pg.fit(title, 15, true, room), { b: true, color: NAVY });
  const st = sub || TITLE;
  pg.center(st, W / 2, H - 20.5 * mm, pg.fit(st, 8.5, false, room), { color: GREY });
}
function footer(pg, D, W, note) {
  pg.text(note, 12 * mm, 7 * mm, 7, { color: GREY });
  pg.right(`vytvořeno ${D.stamp} · verze ${D.revision} · www.vlasimskypohar.cz`, W - 12 * mm, 7 * mm, 7, { color: GREY });
}
const NOTE = '1., 2. = poločas · rámeček = body. Pořadí: body → vzájemný zápas → rozdíl branek → vstřelené → obdržené → los (3+ týmy: minitabulka).';

function pageBoth(pdf, D) {
  const [W, H] = A4P;
  const pg = new Pg(pdf.addPage(A4P), D.f, D.fb);
  header(pg, D, W, H, 'Křížové tabulky – zápis na ledě', `${TITLE} · podpis/odsouhlasení trenérů obou týmů`);
  const x = 10 * mm, width = W - 20 * mm;
  let y = crossTable(pg, D, 'A', x, H - 25 * mm, width, 21 * mm, 8.2, 10 * mm);
  y = crossTable(pg, D, 'B', x, y - 7 * mm, width, 21 * mm, 8.2, 10 * mm);
  pg.text(NOTE, x, y - 4 * mm, 7.5, { color: GREY });
  footer(pg, D, W, 'Desky – zapsat po odsouhlasení trenéry obou týmů, pak přepsat do aplikace a na stěnu.');
}

function pageGroup(pdf, D, g) {
  const [W, H] = A4L;
  const pg = new Pg(pdf.addPage(A4L), D.f, D.fb);
  header(pg, D, W, H, `Křížová tabulka – skupina ${g}`);
  const y = crossTable(pg, D, g, 10 * mm, H - 26 * mm, W - 20 * mm, 29 * mm, 10.5, 13 * mm);
  pg.text(NOTE, 10 * mm, y - 4 * mm, 7.5, { color: GREY });
  footer(pg, D, W, `Skupina ${g} · průběžný zápis na stěnu`);
}

function pagePlacement(pdf, D) {
  const [W, H] = A4P;
  const pg = new Pg(pdf.addPage(A4P), D.f, D.fb);
  header(pg, D, W, H, 'Utkání o umístění');
  const x = 10 * mm, width = W - 20 * mm;
  const n = D.placements.length || 1;
  const boxH = Math.min(47 * mm, (H - 27 * mm - 16 * mm) / n - 5 * mm);
  let y = H - 27 * mm;
  for (const m of D.placements) {
    const final = m.place === 1;
    const accent = final ? ORANGE : NAVY;
    pg.box(x, y - boxH, width, boxH, accent, final ? 1.6 : 0.9);
    pg.fill(x, y - 8 * mm, width, 8 * mm, accent);
    pg.text(final ? 'FINÁLE – o 1. místo' : `o ${m.place}. místo`, x + 4 * mm, y - 5.6 * mm, 11, { b: true, color: WHITE });
    pg.right(`${m.from}–${m.to} · plocha ${m.rink}`, x + width - 4 * mm, y - 5.6 * mm, 9, { color: WHITE });
    const ty = y - 17 * mm, tw = 70 * mm;
    [m.homeSeed, m.awaySeed].forEach((seed, k) => {
      const tx = x + 4 * mm + k * (tw + 16 * mm);
      const lab = seed && /^\d[AB]$/.test(seed) ? `${seed[0]}. ze skupiny ${seed[1]}` : (seed || '');
      pg.text(lab, tx, ty + 4.5 * mm, 8, { color: GREY });
      pg.line(tx, ty - 1, tx + tw, ty - 1, BLACK, 0.7);
    });
    pg.center('×', x + 4 * mm + tw + 8 * mm, ty, 14, { b: true, color: accent });
    const vx = x + 4 * mm + 2 * tw + 22 * mm;
    pg.text('Vítěz', vx, ty + 4.5 * mm, 8, { color: GREY });
    pg.line(vx, ty - 1, x + width - 4 * mm, ty - 1, accent, 1.2);
    const ry = y - 30 * mm, cw = (width - 8 * mm) / 4;
    [['1. poločas', true], ['2. poločas', true], ['Celkem', true], ['Nájezdy (při shodě bodů)', false]].forEach(([lab, pts], k) => {
      const c0 = x + 4 * mm + k * cw;
      const tot = lab === 'Celkem';
      pg.text(lab, c0, ry + 4 * mm, 8, { b: tot, color: tot ? accent : NAVY });
      pg.line(c0, ry - 1, c0 + 11 * mm, ry - 1, LINE);
      pg.center(':', c0 + 13 * mm, ry, 11, { b: true });
      pg.line(c0 + 15 * mm, ry - 1, c0 + 26 * mm, ry - 1, LINE);
      pg.text('skóre', c0, ry - 4.5 * mm, 6.5, { color: GREY });
      if (pts) {
        const py = ry - 11 * mm;
        pg.box(c0, py - 1.5 * mm, 9 * mm, 6 * mm, BLUE);
        pg.center(':', c0 + 13 * mm, py, 11, { b: true });
        pg.box(c0 + 17 * mm, py - 1.5 * mm, 9 * mm, 6 * mm, BLUE);
        pg.text('body', c0 + 28 * mm, py, 6.5, { color: BLUE });
      }
    });
    y -= boxH + 5 * mm;
  }
  pg.text('Body za poločas: výhra 2 · remíza 1 · prohra 0. Při shodě bodů rozhodují samostatné nájezdy (3 hráči, pak náhlá smrt).', x, y + 1 * mm, 7.5, { color: GREY });
  footer(pg, D, W, 'Stěna – vedle rozpisu skupin. Týmy dopsat po skončení skupin.');
}

function pageLunch(pdf, D, m) {
  const [W, H] = A4P;
  const pg = new Pg(pdf.addPage(A4P), D.f, D.fb);
  header(pg, D, W, H, 'Obědová okna', `${TITLE} · restaurace na zimním stadionu`);
  const x = 12 * mm, width = W - 24 * mm;
  let y = H - 30 * mm;
  pg.text(`Stav objednávek k ${D.stamp}`, x, y, 9, { b: true, color: NAVY });
  const menu = m.tournament?.lunch?.menu;
  if (menu) pg.right(`Menu: ${menu}`.slice(0, 90), x + width, y, 8.5, { color: GREY });
  y -= 6 * mm;
  const teamById = new Map(m.teams.map((t) => [t.id, t]));
  const orderOf = new Map();
  for (const o of m.orders || []) for (const id of o.teams) orderOf.set(id, o);
  const cols = [26 * mm, width - 26 * mm - 66 * mm - 36 * mm, 22 * mm, 22 * mm, 22 * mm, 36 * mm];
  const OX = cols.slice(0, 5).reduce((a, b) => a + b, 0);
  const headH = 12 * mm, rowH = 15 * mm;
  pg.fill(x, y - headH, width, headH, NAVY);
  const heads = [['Čas oběda'], ['Tým'], ['Konec', 'předchozího', 'zápasu'], ['Další', 'zápas'], ['Odstup', 'oběd → zápas'], ['Hráči +', 'Trenéři']];
  let cx = x;
  heads.forEach((h, i) => {
    const hf = i >= 2 ? 7.5 : 9.5;
    h.forEach((ln, k) => { const yy = y - headH / 2 - 3 - (k - (h.length - 1) / 2) * (hf + 1.5); if (i >= 2) pg.center(ln, cx + cols[i] / 2, yy, hf, { b: true, color: WHITE }); else pg.text(ln, cx + 3 * mm, yy, hf, { b: true, color: WHITE }); });
    cx += cols[i];
  });
  y -= headH;
  let sumP = 0, sumS = 0, missing = 0;
  const nameSize = Math.min(11, ...m.lunches.flatMap((l) => l.teams).map((id) => pg.fit(teamById.get(id)?.name || '—', 11, true, cols[1] - rowH - 3 * mm)));
  const counted = new Set();
  m.lunches.forEach((l, wi) => {
    const ids = l.teams;
    const top = y;
    // spojit sousední týmy se společnou objednávkou (např. Vlašim A + B)
    const runs = [];
    ids.forEach((id) => { const o = orderOf.get(id); const last = runs[runs.length - 1]; if (last && o && last.o === o) last.ids.push(id); else runs.push({ o, ids: [id] }); });
    if (wi % 2) pg.fill(x, y - rowH * ids.length, width, rowH * ids.length, ZEBRA);
    for (const r of runs) {
      const h = rowH * r.ids.length;
      r.ids.forEach((id, k) => {
        const t = teamById.get(id);
        const yb = y - rowH * (k + 1);
        drawLogo(pg, D.logos.get(id), x + cols[0] + 2 * mm, yb + 2 * mm, rowH - 4 * mm);
        const nm = t?.name || '—';
        pg.text(nm, x + cols[0] + rowH, yb + rowH / 2 - 3.5, nameSize, { b: true });
        if (k) pg.line(x + cols[0], yb + rowH, x + OX, yb + rowH, GRID, 0.4);
        const gp = lunchGaps(m, [id], l);
        let gx = x + cols[0] + cols[1];
        [gp.prevEnd === null ? '–' : toHHMM(gp.prevEnd), gp.nextStart === null ? '–' : toHHMM(gp.nextStart), gp.after === null ? '–' : `${gp.after} min`].forEach((v, j) => {
          pg.center(v, gx + cols[2 + j] / 2, yb + rowH / 2 - 3.5, 10.5, { b: j === 2, color: j === 2 ? NAVY : BLACK });
          gx += cols[2 + j];
        });
      });
      const ox = x + OX, mid = y - h / 2;
      if (r.o?.ordered) {
        pg.center(`${r.o.players} + ${r.o.staff}`, ox + cols[5] / 2, mid - (r.ids.length > 1 ? 1 : 4.5), 14, { b: true, color: NAVY });
        if (r.ids.length > 1) pg.center('společná objednávka', ox + cols[5] / 2, mid - 11, 6.5, { color: GREY });
        if (!counted.has(r.o.key)) { counted.add(r.o.key); sumP += r.o.players; sumS += r.o.staff; }
      } else {
        missing += 1;
        pg.line(ox + 5 * mm, mid - 4, ox + 15 * mm, mid - 4, LINE);
        pg.center('+', ox + cols[5] / 2, mid - 3, 12, { b: true });
        pg.line(ox + cols[5] - 15 * mm, mid - 4, ox + cols[5] - 5 * mm, mid - 4, LINE);
        pg.center('neobjednáno', ox + cols[5] / 2, mid - 12, 6.5, { color: ORANGE });
      }
      y -= h;
    }
    const cm = top - (top - y) / 2;
    pg.center(toHHMM(l.from), x + cols[0] / 2, cm + 3, 13, { b: true, color: NAVY });
    pg.center(`– ${toHHMM(l.to)}`, x + cols[0] / 2, cm - 11, 11, { b: true, color: NAVY });
    pg.line(x, y, x + width, y, FRAME, 0.8);
  });
  const tableTop = H - 36 * mm;
  pg.box(x, y, width, tableTop - y, FRAME, 0.8);
  cx = x;
  for (const w of cols.slice(0, -1)) { cx += w; pg.line(cx, y, cx, tableTop - headH, GRID, 0.5); }
  y -= 9 * mm;
  pg.text(`Celkem objednáno: ${sumP} hráčů + ${sumS} trenérů = ${sumP + sumS} porcí`, x, y, 12, { b: true, color: NAVY });
  if (missing) { y -= 5.5 * mm; pg.text(`Bez objednávky: ${missing} ${missing === 1 ? 'řádek' : 'řádky'} – počty lze dopsat ručně.`, x, y, 8.5, { color: ORANGE }); }
  y -= 6 * mm;
  pg.text('Odstup = čas od konce oběda do dalšího zápasu. Hráči + Trenéři = objednané obědy pro hráče a pro trenéry / realizační tým. Jídlo bude servírované po příchodu týmů.', x, y, 8, { color: GREY });
  footer(pg, D, W, 'Obědová okna – do šaten.');
}

const logoCache = new Map(); // url -> bytes (v rámci jedné instance Workeru)

/**
 * @param m veřejný model (buildPublicModel)
 * @param fonts { regular, bold } – bajty TTF
 * @param loadImage async (url) => Uint8Array | null
 */
export async function generatePrintForm(m, which, fonts, loadImage, generatedAt = new Date()) {
  if (!PRINT_FORMS[which]) throw new Error('Neznámý formulář.');
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(`Ruční zápis – ${PRINT_FORMS[which].title}`);
  pdf.setAuthor('HC Rytíři Vlašim');
  const f = await pdf.embedFont(fonts.regular, { subset: true });
  const fb = await pdf.embedFont(fonts.bold, { subset: true });

  const teamById = new Map(m.teams.map((t) => [t.id, t]));
  const groups = Object.fromEntries(['A', 'B'].map((g) => [g, (m.groups[g]?.order || []).map((id) => teamById.get(id)).filter(Boolean)]));
  const blockOf = new Map();
  for (const b of m.blocks) for (const id of b.games) blockOf.set(id, b);
  const when = new Map();
  const placements = [];
  for (const x of m.matches) {
    const b = blockOf.get(x.id);
    if (!b) continue;
    if (x.place === null) when.set([x.home, x.away].sort((a, c) => a - c).join('-'), { start: toHHMM(b.from), rink: x.rink });
    else placements.push({ ...x, from: toHHMM(b.from), to: toHHMM(b.to), sort: b.from });
  }
  placements.sort((a, b) => a.sort - b.sort || a.rink.localeCompare(b.rink));

  const need = String(which) === '4' ? [] : String(which) === 'obedy' ? m.lunches.flatMap((l) => l.teams).map((id) => teamById.get(id)).filter(Boolean) : [...groups.A, ...groups.B];
  const home = m.teams.find((t) => /Vlašim/i.test(t.name));
  const logos = new Map();
  const embed = async (t) => {
    const url = t?.logo?.web;
    if (!url) return null;
    try {
      let bytes = logoCache.get(url);
      if (bytes === undefined) { bytes = await loadImage(url); logoCache.set(url, bytes); }
      if (!bytes) return null;
      const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
      return isPng ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
    } catch { return null; }
  };
  await Promise.all(need.map(async (t) => logos.set(t.id, await embed(t))));
  const homeLogo = logos.get(home?.id) ?? await embed(home);
  const brand = { hc: await embed({ logo: { web: 'loga/pdf/hc.jpg' } }), cup: await embed({ logo: { web: 'loga/pdf/turnaj.jpg' } }) };

  const stamp = new Intl.DateTimeFormat('cs-CZ', { timeZone: 'Europe/Prague', dateStyle: 'short', timeStyle: 'short' }).format(generatedAt);
  const D = { f, fb, groups, when, placements, logos, homeLogo, brand, stamp, revision: m.revision };
  const k = String(which);
  if (k === '1' || k === 'vse') pageBoth(pdf, D);
  if (k === '2' || k === 'vse') pageGroup(pdf, D, 'A');
  if (k === '3' || k === 'vse') pageGroup(pdf, D, 'B');
  if (k === '4' || k === 'vse') pagePlacement(pdf, D);
  if (k === 'obedy') pageLunch(pdf, D, m);
  return pdf.save();
}

// ---------- Leták A5 s QR kódem (vždy podle aktuálního obsahu webu a data turnaje) ----------

export const FLYER_URL = 'https://www.vlasimskypohar.cz?z=qr';   // z=qr: návštěvnost pozná příchod z letáku; delší adresa by se do verze 4 nevešla
const FLYER_SHOW = 'www.vlasimskypohar.cz';
const A5 = [419.53, 595.28];
const ICE = hex('#e8f1fb'), FLAKE = hex('#b8d0ea'), XRED = hex('#c8102e'), TXT = hex('#4b5563'), NAVY2 = hex('#0b2a55'), BLUE2 = hex('#1f5fbf');
const WEEKDAYS = ['neděle', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota'];

/** Obsah letáku z aktuálního modelu – jen to, co web opravdu ukazuje. */
export function flyerContent(m) {
  const [y, mo, d] = String(m.tournament.day).split('-').map(Number);
  const date = `${d}. ${mo}. ${y}`;
  const weekday = WEEKDAYS[new Date(Date.UTC(y, mo - 1, d)).getUTCDay()];
  const groups = Object.keys(m.groups || {}).filter((g) => (m.groups[g]?.order || []).length).sort();
  const hasPlace = m.matches.some((x) => x.place !== null);
  const items = [];
  items.push(m.finalDone ? ['Výsledky', 'všechny zápasy a konečné pořadí'] : ['Výsledky živě', 'skóre zápasů hned po každém poločase']);
  if (groups.length) items.push(['Tabulky a pořadí', `křížové tabulky ${groups.length > 1 ? `skupin ${groups.slice(0, -1).join(', ')} a ${groups.at(-1)}` : `skupiny ${groups[0]}`}`]);
  items.push(['Rozpis zápasů', hasPlace ? 'časy, plochy a utkání o umístění' : 'časy a plochy zápasů']);
  if ((m.lunches || []).length) items.push(['Obědy týmů', 'časová okna v restauraci']);
  if (m.propozicePdf) items.push(['Propozice', 'pravidla turnaje ke stažení']);
  const parents = ['živé přenosy'];
  if ((m.tips || []).length) parents.push('tipy v okolí');
  parents.push(m.finalDone ? 'fotogalerie' : 'fotogalerie po turnaji');
  items.push(['Pro rodiče', parents.join(', ')]);
  if (m.reportReady) items.push(['Report turnaje', 'PDF se všemi výsledky']);
  return { date, weekday, title: m.tournament.name, items };
}

function flake(pg, x, y, r, color) {
  for (let k = 0; k < 6; k++) {
    const a = (Math.PI / 3) * k;
    pg.line(x, y, x + r * Math.cos(a), y + r * Math.sin(a), color, 0.9);
    const bx = x + r * 0.55 * Math.cos(a), by = y + r * 0.55 * Math.sin(a);
    for (const dd of [-0.6, 0.6]) pg.line(bx, by, bx + r * 0.3 * Math.cos(a + dd), by + r * 0.3 * Math.sin(a + dd), color, 0.9);
  }
}

function drawQr(pg, logo, x, y, size) {
  const q = qrcode(QRMASK.version, 'H');
  q.addData(FLYER_URL); q.make();
  const n = q.getModuleCount();
  if (n !== QRMASK.skip.length) throw new Error('QR maska nesedí na verzi kódu.');
  const quiet = QRMASK.quiet, cell = size / (n + 2 * quiet);
  pg.p.drawRectangle({ x, y, width: size, height: size, color: WHITE });
  for (let r = 0; r < n; r++) {
    for (let k = 0; k < n; k++) {
      if (!q.isDark(r, k) || QRMASK.skip[r][k] === '1') continue;
      pg.fill(x + (k + quiet) * cell, y + size - (r + quiet + 1) * cell, cell * 1.02, cell * 1.02, NAVY2);
    }
  }
  if (logo) {
    const lw = size * QRMASK.logoFrac, lh = lw / QRMASK.logoAspect;
    pg.p.drawImage(logo, { x: x + (size - lw) / 2, y: y + (size - lh) / 2, width: lw, height: lh });
  }
}

function drawFlyer(pg, logo, C, brand = {}) {
  const [W, H] = A5;
  pg.fill(0, 0, W, H, ICE);
  for (const [fx, fy, fr] of [[22, 150, 4.5], [128, 22, 6], [18, 18, 5], [126, 150, 4]]) flake(pg, fx * mm, fy * mm, fr * mm, FLAKE);
  // symetricky: vlevo HC Rytíři Vlašim, vpravo logo turnaje
  const LB = 25 * mm;
  drawLogo(pg, brand.hc, 7 * mm, H - 8 * mm - LB, LB);
  drawLogo(pg, brand.cup, W - 7 * mm - LB, H - 8 * mm - LB, LB);
  const room = W - 2 * (7 * mm + LB + 2 * mm);
  pg.center(`${C.weekday.toUpperCase()} · ${C.date}`, W / 2, H - 14 * mm, 9, { b: true, color: XRED });
  pg.center('Naskenuj a sleduj', W / 2, H - 25 * mm, pg.fit('Naskenuj a sleduj', 23, true, room), { b: true, color: NAVY2 });
  pg.center(C.title, W / 2, H - 36 * mm, pg.fit(C.title, 15, true, W - 20 * mm), { b: true, color: BLUE2 });
  const qs = 76 * mm, qx = (W - qs) / 2, qy = H - 44 * mm - qs;
  drawQr(pg, logo, qx, qy, qs);
  const g = 4 * mm, L = 10 * mm;
  for (const [x0, y0, dx, dy] of [[qx - g, qy - g, 1, 1], [qx + qs + g, qy - g, -1, 1], [qx - g, qy + qs + g, 1, -1], [qx + qs + g, qy + qs + g, -1, -1]]) {
    pg.line(x0, y0, x0 + dx * L, y0, XRED, 2.2); pg.line(x0, y0, x0, y0 + dy * L, XRED, 2.2);
  }
  pg.center(FLYER_SHOW, W / 2, qy - 12 * mm, pg.fit(FLYER_SHOW, 19, true, W - 20 * mm), { b: true, color: NAVY2 });
  const top = qy - 18 * mm;
  const step = C.items.length > 6 ? 6.4 * mm : 7.4 * mm;
  const ch = 14 * mm + step * C.items.length - 1 * mm;
  pg.p.drawRectangle({ x: 10 * mm, y: top - ch, width: W - 20 * mm, height: ch, color: WHITE });
  pg.text('Na webu najdete:', 15 * mm, top - 7 * mm, 9, { b: true, color: XRED });
  let yy = top - 14 * mm;
  for (const [t, d] of C.items) {
    pg.text('❄', 15 * mm, yy, 9, { b: true, color: XRED });
    pg.text(t, 20 * mm, yy, 9.5, { b: true, color: NAVY2 });
    const dx = 20 * mm + pg.w(t, 9.5, true) + 2 * mm;
    pg.text(d, dx, yy, pg.fit(d, 8, false, W - 15 * mm - dx), { color: TXT });
    yy -= step;
  }
  pg.center('HC Rytíři Vlašim · Zimní stadion Vlašim', W / 2, 6 * mm, 7.5, { color: NAVY2 });
}

/**
 * @param which 'a5' | '2xa4'
 * @param logoBytes PNG loga do QR (nebo null)
 */
export async function generateFlyer(m, which, fonts, logoBytes, brandBytes = {}) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(`Leták – ${FLYER_SHOW}`);
  pdf.setAuthor('HC Rytíři Vlašim');
  const f = await pdf.embedFont(fonts.regular, { subset: true });
  const fb = await pdf.embedFont(fonts.bold, { subset: true });
  let logo = null;
  try { if (logoBytes) logo = await pdf.embedPng(logoBytes); } catch { logo = null; }
  const brand = await embedBrand(pdf, brandBytes, true);
  const C = flyerContent(m);
  if (which === 'a5') {
    drawFlyer(new Pg(pdf.addPage(A5), f, fb), logo, C, brand);
  } else {
    const [LW, LH] = A4L;
    const page = pdf.addPage(A4L);
    const pg = new Pg(page, f, fb);
    const margin = 5 * mm, sc = (LH - 2 * margin) / A5[1];
    const fw = A5[0] * sc, fh = A5[1] * sc, gap = (LW - 2 * fw) / 4;
    for (const x0 of [gap, LW / 2 + gap]) {
      page.pushOperators(pushGraphicsState(), concatTransformationMatrix(sc, 0, 0, sc, x0, margin));
      drawFlyer(pg, logo, C, brand);
      page.pushOperators(popGraphicsState());
      const L = 3 * mm;
      for (const [cx, cy, dx, dy] of [[x0, margin, -1, -1], [x0 + fw, margin, 1, -1], [x0, margin + fh, -1, 1], [x0 + fw, margin + fh, 1, 1]]) {
        pg.line(cx + dx * 1 * mm, cy, cx + dx * (1 * mm + L), cy, LINE, 0.4);
        pg.line(cx, cy + dy * 1 * mm, cx, cy + dy * (1 * mm + L), LINE, 0.4);
      }
    }
    page.drawLine({ start: { x: LW / 2, y: 0 }, end: { x: LW / 2, y: LH }, thickness: 0.5, color: LINE, dashArray: [3, 2.5] });
    pg.fill(LW / 2 - 2.6 * mm, LH - 13 * mm, 5.2 * mm, 7 * mm, WHITE);
    page.drawText('✂', { x: LW / 2 + 2.1 * mm, y: LH - 12 * mm, size: 12, font: f, color: GREY, rotate: { type: 'degrees', angle: -90 } });
  }
  return pdf.save();
}

// ---------- PDF souhrn objednaných obědů (příloha e-mailu pro Martina Kakose) ----------
const czkPdf = (n) => `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} Kč`;
const MISS_BG = hex('#fde2e2'), MISS = hex('#b91c1c'), OKBG = hex('#e8f5ec'), OK = hex('#15803d');

/**
 * @param d výsledek summaryData() z mail.js
 * @param stage 'pre' | 'final' | 'now' (aktuální přehled stažený správcem)
 */
export async function generateLunchSummaryPdf(d, stage, fonts, generatedAt = new Date(), brandBytes = {}) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle('Souhrn objednaných obědů');
  pdf.setAuthor('HC Rytíři Vlašim');
  const f = await pdf.embedFont(fonts.regular, { subset: true });
  const fb = await pdf.embedFont(fonts.bold, { subset: true });
  const [W, H] = A4L;
  const pg = new Pg(pdf.addPage(A4L), f, fb);
  const stamp = new Intl.DateTimeFormat('cs-CZ', { timeZone: 'Europe/Prague', dateStyle: 'medium', timeStyle: 'short' }).format(generatedAt);
  const x = 12 * mm, width = W - 24 * mm;
  // Vše na jednu stranu A4: s časy obědů kompaktnější hlavička, boxy i řádky.
  const one = (d.schedule || []).length > 0;
  const K = one ? { lb: 16, t: 14, s: 19.5, i: 24.5, by: 41, bh: 12.5, rowH: 6.0, headH: 6.6, gapT: 5 } : { lb: 20, t: 16, s: 22.5, i: 28, by: 50, bh: 16, rowH: 9.2, headH: 8, gapT: 8 };
  const brand = await embedBrand(pdf, brandBytes), LB = K.lb * mm;   // symetricky: HC vlevo, logo turnaje vpravo
  drawLogo(pg, brand.hc, x, H - 7 * mm - LB, LB);
  drawLogo(pg, brand.cup, x + width - LB, H - 7 * mm - LB, LB);
  pg.center('Souhrn objednaných obědů', W / 2, H - K.t * mm, one ? 16 : 18, { b: true, color: NAVY });
  pg.center(stage === 'pre' ? 'Průběžný stav – objednávky jsou otevřené do 12. 12. 2026 včetně'
    : stage === 'now' ? 'Aktuální přehled objednávek – včetně objednávek a změn zadaných správcem'
    : 'Konečný stav po uzávěrce objednávek 12. 12. 2026',
    W / 2, H - K.s * mm, one ? 9.5 : 10, { b: true, color: stage === 'pre' ? ORANGE : stage === 'now' ? BLUE : OK });
  pg.center(`${d.t.name} · pondělí 28. 12. 2026 · Restaurace Na zimáku · stav k ${stamp}`, W / 2, H - K.i * mm, one ? 8.5 : 9, { color: GREY });

  // souhrnné boxy
  const by = H - K.by * mm, bh = K.bh * mm, gap = 4 * mm, bw = (width - 3 * gap) / 4;
  const boxes = [
    ['Objednalo', `${d.ordered} z ${d.teams.length}`, d.missing.length ? MISS : OK, d.missing.length ? `${d.missing.length} bez objednávky` : 'všechny týmy'],
    ['Porcí celkem', String(d.P + d.S), NAVY, `hráči ${d.P} + realizační tým ${d.S}`],
    ['Celková cena', czkPdf(d.total), NAVY, `hráči ${czkPdf(d.priceP)} + RT ${czkPdf(d.priceS)}`],
    ['Cena za porci', `${czkPdf(d.t.pp)} / ${czkPdf(d.t.ps)}`, NAVY, 'hráč / realizační tým'],
  ];
  boxes.forEach(([lab, val, col, sub], i) => {
    const bx = x + i * (bw + gap);
    pg.box(bx, by, bw, bh, col, 1.2);
    pg.text(lab, bx + 3 * mm, by + bh - 4 * mm, 7.5, { color: GREY });
    pg.text(val, bx + 3 * mm, by + (one ? 3.6 : 5.5) * mm, pg.fit(val, one ? 13 : 15, true, bw - 6 * mm), { b: true, color: col });
    pg.right(sub, bx + bw - 3 * mm, one ? by + bh - 4 * mm : by + 1.8 * mm, 6.8, { color: GREY });
  });

  // tabulka
  const cols = [62, 20, 26, 18, 26, 62].map((v) => v * mm);
  cols.push(width - cols.reduce((a, b) => a + b, 0));
  const heads = ['Tým', 'Hráči', 'Realizační tým', 'Porcí', 'Cena', 'E-mail objednatele', 'Poznámka'];
  let y = by - K.gapT * mm;
  const headH = K.headH * mm, rowH = K.rowH * mm;
  pg.fill(x, y - headH, width, headH, NAVY);
  let cx = x;
  heads.forEach((h, i) => { const c = i >= 1 && i <= 4; if (c) pg.center(h, cx + cols[i] / 2, y - headH / 2 - 3, 8.5, { b: true, color: WHITE }); else pg.text(h, cx + 2.5 * mm, y - headH / 2 - 3, 8.5, { b: true, color: WHITE }); cx += cols[i]; });
  y -= headH;
  const hlines = [];
  d.teams.forEach((r, i) => {
    const yb = y - rowH, mid = yb + rowH / 2 - 3;
    if (!r.ordered) pg.fill(x, yb, width, rowH, MISS_BG);
    else if (i % 2) pg.fill(x, yb, width, rowH, ZEBRA);
    let c0 = x;
    pg.text(r.label, c0 + 2.5 * mm, mid, pg.fit(r.label, 9.5, true, cols[0] - 5 * mm), { b: true, color: r.ordered ? BLACK : MISS });
    c0 += cols[0];
    if (!r.ordered) {
      const span = cols[1] + cols[2] + cols[3] + cols[4];
      pg.center('NEOBJEDNÁNO', c0 + span / 2, mid, 10, { b: true, color: MISS });
      pg.text(stage === 'pre' ? '← zaurgovat' : 'bez objednávky po uzávěrce', c0 + span + 2.5 * mm, mid, 8.5, { b: true, color: MISS });
    } else {
      [String(r.players), String(r.staff), String(r.portions), czkPdf(r.price)].forEach((v, j) => {
        pg.center(v, c0 + cols[1 + j] / 2, mid, j === 2 ? 10.5 : 10, { b: j >= 2, color: j === 2 ? NAVY : BLACK });
        c0 += cols[1 + j];
      });
      const em = r.email || '(bez e-mailu – zadal správce)';
      pg.text(em, c0 + 2.5 * mm, mid, pg.fit(em, 8.5, false, cols[5] - 5 * mm), { color: r.email ? TXT : GREY });
      c0 += cols[5];
      const note = r.note.length > 60 ? `${r.note.slice(0, 58)}…` : r.note;
      pg.text(note, c0 + 2.5 * mm, mid, pg.fit(note, 8, false, cols[6] - 5 * mm), { color: TXT });
    }
    hlines.push(yb);
    let vx = x;
    cols.slice(0, -1).forEach((w, j) => { vx += w; if (r.ordered || j === 0 || j >= 4) pg.line(vx, yb, vx, yb + rowH, GRID, 0.4); });
    y = yb;
  });
  for (const hy of hlines) pg.line(x, hy, x + width, hy, GRID, 0.4);
  // součet
  const th = (one ? 7.5 : 10) * mm, yb = y - th, mid = yb + th / 2 - 3.5;
  pg.fill(x, yb, width, th, NAVY);
  let c0 = x;
  pg.text('CELKEM ZA TURNAJ', c0 + 2.5 * mm, mid, 10, { b: true, color: WHITE }); c0 += cols[0];
  [String(d.P), String(d.S), String(d.P + d.S), czkPdf(d.total)].forEach((v, j) => { pg.center(v, c0 + cols[1 + j] / 2, mid, 11, { b: true, color: WHITE }); c0 += cols[1 + j]; });
  pg.text(`objednalo ${d.ordered} z ${d.teams.length} · hráči ${czkPdf(d.priceP)} + realizační tým ${czkPdf(d.priceS)}`, c0 + 2.5 * mm, mid, 8.5, { color: WHITE });
  const tableTop = by - K.gapT * mm;
  pg.box(x, yb, width, tableTop - yb, FRAME, 0.8);
  y = yb - (one ? 5 : 7) * mm;
  if (d.missing.length) {
    const txt = `Zatím neobjednali (${d.missing.length}): ${d.missing.map((r) => r.label).join(', ')}`;
    pg.fill(x, y - 2.5 * mm, width, (one ? 6.5 : 8) * mm, MISS_BG);
    pg.text(txt, x + 3 * mm, y, pg.fit(txt, one ? 9 : 10, true, width - 6 * mm), { b: true, color: MISS });
    y -= (one ? 6.5 : 9) * mm;
  }
  if (d.t.menu) { pg.text(`Menu: ${d.t.menu}`, x, y, one ? 8 : 8.5, { color: GREY }); y -= 4 * mm; }
  pg.text('HC Rytíři Vlašim · www.vlasimskypohar.cz', x, 6 * mm, 7, { color: GREY });
  pg.right(`Vytvořeno ${stamp}`, x + width, 6 * mm, 7, { color: GREY });
  if (one) {
    // časy obědů na stejné straně; kdyby se nevešly (víc oken), dostanou vlastní stranu
    const rows = d.schedule.reduce((a, w) => a + w.teams.length, 0);
    const rh = Math.min(5.6 * mm, (y - 2 * mm - 10 * mm - 12.5 * mm) / rows);
    if (rh >= 4.6 * mm) lunchTimesTable(pg, d, x, width, y - 2 * mm, rh);
    else { const p2 = new Pg(pdf.addPage(A4L), f, fb); p2.center('Časy obědů podle týmů', W / 2, H - 14 * mm, 16, { b: true, color: NAVY }); lunchTimesTable(p2, d, x, width, H - 22 * mm, 9 * mm); }
  }
  return pdf.save();
}

/** Časy obědů: týmy jdoucí spolu pod sebou, konec posledního zápasu před obědem, začátek dalšího po obědě. */
function lunchTimesTable(pg, d, x, width, top0, rowH) {
  pg.text('Časy obědů podle týmů', x, top0 - 4 * mm, 11, { b: true, color: NAVY });
  pg.right('týmy, které jdou spolu, jsou pod sebou', x + width, top0 - 4 * mm, 8, { color: GREY });
  const cols = [30 * mm, 60 * mm, 92 * mm, 91 * mm];
  const head = ['Oběd', 'Tým', 'Poslední zápas před obědem – konec', 'Další zápas po obědě – začátek'];
  const hh = 6.5 * mm;
  let y = top0 - 6 * mm;
  pg.fill(x, y - hh, width, hh, NAVY);
  let cx = x;
  head.forEach((t, i) => { pg.text(t, cx + 2.5 * mm, y - hh / 2 - 2.8, 8.5, { b: true, color: WHITE }); cx += cols[i]; });
  const top = y; y -= hh;
  const fs = rowH < 7 * mm ? 8.5 : 10;
  d.schedule.forEach((w, wi) => {
    const bh = rowH * w.teams.length;
    if (wi % 2) pg.fill(x, y - bh, width, bh, hex('#f4f7fb'));
    pg.text(w.time, x + 2.5 * mm, y - bh / 2 - 3.6, pg.fit(w.time, 11, true, cols[0] - 5 * mm), { b: true, color: NAVY });
    w.teams.forEach((t, i) => {
      const yb = y - rowH * (i + 1), m2 = yb + rowH / 2 - 3;
      let c = x + cols[0];
      pg.text(t.name, c + 2.5 * mm, m2, pg.fit(t.name, fs + 0.5, true, cols[1] - 5 * mm), { b: true, color: BLACK });
      c += cols[1];
      const cell = (g, label, gapTxt) => {
        if (!g) { pg.text('—', c + 2.5 * mm, m2, fs, { color: GREY }); return; }
        pg.text(label, c + 2.5 * mm, m2, fs + 0.5, { b: true, color: NAVY });
        const lw = pg.fit(label, fs + 0.5, true, 100 * mm) && 0;
        const sub = [g.opp ? `· ${g.opp}` : '', g.rink, gapTxt].filter(Boolean).join(' · ');
        pg.text(sub, c + 2.5 * mm + 13.5 * mm + lw, m2, pg.fit(sub, fs - 1, false, cols[2] - 18.5 * mm), { color: TXT });
      };
      cell(t.before, t.before?.end, t.before ? `${t.before.gap} min před obědem` : '');
      c += cols[2];
      cell(t.after, t.after?.start, t.after ? `${t.after.gap} min po obědě` : '');
      if (i) pg.line(x + cols[0], yb + rowH, x + width, yb + rowH, GRID, 0.3);
    });
    y -= bh;
    pg.line(x, y, x + width, y, FRAME, 0.6);
  });
  let vx = x;
  cols.slice(0, -1).forEach((w) => { vx += w; pg.line(vx, y, vx, top - hh, GRID, 0.3); });
  pg.box(x, y, width, top - y, FRAME, 0.8);
}
