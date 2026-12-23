// Prezentace pro vyhlášení (PPTX) na stadionovou obrazovku 960×576: od 10. do 1. místa, 1 slide = nadpis + logo týmu.
// Pořadí se bere jen z dohraných utkání o umístění: vítěz = místo N, poražený = N + 1.
import { loadLib, loadLogo } from './sponzori-pptx.js';
const PW = 960, PH = 576, PX = 1 / 96, NADPIS = 104, DOLE = 14, OKRAJ = 16;
const BARVY = { 1: 'FFCF62', 2: 'D3DCE6', 3: 'E39A5C' };

/** Konečné pořadí od posledního po první + seznam toho, co ještě chybí. */
export function finalOrder(M) {
  const order = [], missing = [];
  for (const m of M.matches.filter((x) => x.place).sort((a, b) => b.place - a.place)) {
    if (!m.winner || m.home == null || m.away == null) {
      missing.push(`o ${m.place}. místo` + (m.periods.length >= 2 && m.home != null ? ' (remíza – doplň vítěze nájezdů)' : ''));
      continue;
    }
    const [w, l] = m.winner === 'home' ? [m.home, m.away] : [m.away, m.home];
    order.push({ place: m.place + 1, team: l }, { place: m.place, team: w });
  }
  return { order, missing };
}

/** Velké logo na černou; nahrané v Adminu má přednost před připraveným. */
const logoPath = (t) => (t.logo.version > 0 ? t.logo.stadium
  : '/loga/vyhlaseni/' + t.logo.stadium.split('/').pop().replace('VLB', 'VLA'));

export async function awardsPptx(M, api = '', test = false) {
  const { order, missing } = test
    ? { order: M.teams.slice(0, 10).map((t, i) => ({ place: i + 1, team: t.id })).reverse(), missing: [] } : finalOrder(M);
  if (missing.length || !order.length) throw new Error('Prezentace půjde stáhnout, až budou známá všechna umístění.\nChybí výsledek utkání: ' + (missing.join(', ') || 'o umístění') + '.');
  const team = (id) => M.teams.find((t) => t.id === id);
  const [Pptx, logos] = await Promise.all([loadLib(), Promise.all(order.map(({ team: id }) => {
    const t = team(id), path = logoPath(t), own = path.startsWith('/loga/');
    return loadLogo(own ? '' : api, { name: t.name, logo: own ? path.slice(1) : path });
  }))]);
  const p = new Pptx();
  p.defineLayout({ name: 'LED', width: PW * PX, height: PH * PX }); p.layout = 'LED';
  p.title = 'Vyhlášení – O putovní pohár 2026'; p.author = 'HC Rytíři Vlašim'; p.company = 'HC Rytíři Vlašim';
  order.forEach(({ place, team: id }, i) => {
    const s = p.addSlide(), l = logos[i], vl = /Vlašim\s+([AB])\b/i.exec(team(id).name); s.background = { color: '000000' };
    // oba vlašimské týmy mají stejné logo, proto jen u nich písmeno
    s.addText(`${place}. MÍSTO` + (vl ? ` – VLAŠIM ${vl[1].toUpperCase()}` : ''), { x: 0, y: 6 * PX, w: PW * PX, h: (NADPIS - 10) * PX, align: 'center', valign: 'middle', margin: 0, fontFace: 'Arial', bold: true, fontSize: 58, color: BARVY[place] || 'BFE3FF' });
    const k = Math.min((PW - 2 * OKRAJ) / l.w, (PH - NADPIS - DOLE) / l.h), w = l.w * k, h = l.h * k;
    s.addImage({ data: l.data, x: (PW - w) / 2 * PX, y: (NADPIS + (PH - NADPIS - DOLE - h) / 2) * PX, w: w * PX, h: h * PX, altText: l.name });
    if (test) s.addText('ZKOUŠKA', { x: 12 * PX, y: (PH - 40) * PX, w: 1.8, h: 30 * PX, margin: 0, fontFace: 'Arial', bold: true, fontSize: 16, color: 'FF6B6B' });
  });
  return { blob: await p.write({ outputType: 'blob' }), slides: order.length };
}
