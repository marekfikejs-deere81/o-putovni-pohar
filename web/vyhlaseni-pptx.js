// Prezentace pro vyhlášení (PPTX) na stadionovou obrazovku 960×576: úvod, od 10. do 1. místa (1 slide = nadpis + logo týmu), poděkování.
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
  const [Pptx, hc, cup, logos] = await Promise.all([loadLib(), loadLogo('', { name: 'HC Rytíři Vlašim', logo: 'loga/vyhlaseni/VLA.png' }),
    loadLogo('', { name: 'Turnaj 2. tříd O putovní pohár', logo: 'loga/turnaj/turnaj-led.png' }), Promise.all(order.map(({ team: id }) => {
    const t = team(id), path = logoPath(t), own = path.startsWith('/loga/');
    return loadLogo(own ? '' : api, { name: t.name, logo: own ? path.slice(1) : path });
  }))]);
  const p = new Pptx();
  p.defineLayout({ name: 'LED', width: PW * PX, height: PH * PX }); p.layout = 'LED';
  p.title = 'Vyhlášení – O putovní pohár 2026'; p.author = 'HC Rytíři Vlašim'; p.company = 'HC Rytíři Vlašim';
  const slide = () => {
    const s = p.addSlide(); s.background = { color: '000000' };
    if (test) s.addText('ZKOUŠKA', { x: 12 * PX, y: (PH - 40) * PX, w: 1.8, h: 30 * PX, margin: 0, fontFace: 'Arial', bold: true, fontSize: 16, color: 'FF6B6B' });
    return s;
  };
  // logo co největší do pole x, y, w, h (v bodech LED), vystředěné
  const put = (s, l, x, y, w, h) => {
    const k = Math.min(w / l.w, h / l.h), a = l.w * k, b = l.h * k;
    s.addImage({ data: l.data, x: (x + (w - a) / 2) * PX, y: (y + (h - b) / 2) * PX, w: a * PX, h: b * PX, altText: l.name });
  };
  const text = (s, runs, x, w, align) => s.addText(runs.map(([t, size, color, before = 0]) => ({ text: t, options: { fontSize: size, color, bold: true, breakLine: true, paraSpaceBefore: before } })),
    { x: x * PX, y: 16 * PX, w: w * PX, h: (PH - 32) * PX, align, valign: 'middle', margin: 0, fontFace: 'Arial' });
  // úvodní slide – svítí před vyhlášením 10. místa
  const first = slide();
  put(first, hc, 16, 60, 270, PH - 120); put(first, cup, PW - 286, 60, 270, PH - 120);
  text(first, [['VYHLÁŠENÍ', 40, 'FFCF62'], ['VÝSLEDKŮ', 40, 'FFCF62'], ['turnaje 2. tříd', 30, 'BFE3FF', 14], ['O PUTOVNÍ POHÁR', 28, 'FFFFFF', 4], ['28. 12. 2026', 30, 'BFE3FF', 18], ['Vlašim', 30, 'BFE3FF', 2]], 290, 380, 'center');
  order.forEach(({ place, team: id }, i) => {
    const s = slide(), l = logos[i], vl = /Vlašim\s+([AB])\b/i.exec(team(id).name);
    // oba vlašimské týmy mají stejné logo, proto jen u nich písmeno
    s.addText(`${place}. MÍSTO` + (vl ? ` – VLAŠIM ${vl[1].toUpperCase()}` : ''), { x: 0, y: 6 * PX, w: PW * PX, h: (NADPIS - 10) * PX, align: 'center', valign: 'middle', margin: 0, fontFace: 'Arial', bold: true, fontSize: 58, color: BARVY[place] || 'BFE3FF' });
    put(s, l, OKRAJ, NADPIS, PW - 2 * OKRAJ, PH - NADPIS - DOLE);
  });
  // závěrečný slide – poděkování
  const last = slide();
  put(last, hc, 20, 20, 290, 258); put(last, cup, 20, 298, 290, 258);
  text(last, [['DĚKUJEME!', 54, 'FFCF62'], ['Vřelé poděkování patří všem hráčům a\u00a0trenérům za\u00a0účast na\u00a0našem turnaji.', 34, 'FFFFFF', 14], ['Děkujeme také rodičům a\u00a0sponzorům za\u00a0podporu.', 34, 'BFE3FF', 18]], 340, 600, 'left');
  return { blob: await p.write({ outputType: 'blob' }), slides: order.length + 2 };
}
