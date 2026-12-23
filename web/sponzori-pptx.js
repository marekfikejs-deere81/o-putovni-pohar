// Prezentace sponzorů (PPTX) pro stadionovou obrazovku 960×576 (5:3): černý podklad, na každém slidu jedno logo přes celou plochu.
// Skládá se při kliknutí z aktuálních sponzorů v Adminu (pořadí i loga pro LED).
// Loga ze SPOLECNE jdou dohromady na jeden slide (na místě prvního z nich) a hned za ním každé zvlášť v tomto pořadí.
const SPOLECNE = [/^Město Vlašim/i, /^KD Blaník/i, /^Domeček/i];
// Za slide tohoto sponzora přijde ještě jeden: jeho logo + HC Rytíři Vlašim + logo turnaje.
const S_TURNAJEM = /^Bauer/i, KLUB = 'loga/vyhlaseni/VLA.png', TURNAJ = 'loga/turnaj/turnaj-led.png';
const PW = 960, PH = 576, OKRAJ = 16, MEZERA = 34, PX = 1 / 96;   // LED body → palce (slide 10 × 6")

let lib = null;
export function loadLib() {
  lib ||= new Promise((ok, err) => {
    if (window.PptxGenJS) return ok(window.PptxGenJS);
    const s = document.createElement('script'); s.src = 'vendor/pptxgen.bundle.js';
    s.onload = () => ok(window.PptxGenJS); s.onerror = () => { lib = null; s.remove(); err(new Error('Nepodařilo se načíst knihovnu pro PPTX. Zkus to znovu.')); };
    document.head.appendChild(s);
  });
  return lib;
}

/** Logo → PNG data + rozměry, oříznuté o průhledné okraje (aby vyplnilo co největší plochu). */
export async function loadLogo(api, s) {
  const fail = () => new Error(`Logo „${s.name}“ se nepodařilo načíst. Zkontroluj připojení a zkus to znovu.`);
  const path = s.stadiumLogo || s.logo;
  // vlastní parametr: obrázek z <img> může být v mezipaměti bez CORS hlaviček
  const r = await fetch(api + path + (path.includes('?') ? '&' : '?') + 'pptx=1').catch(() => null);
  if (!r?.ok) throw fail();
  const url = URL.createObjectURL(await r.blob());
  try {
    const im = await new Promise((ok, err) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => err(fail()); i.src = url; });
    const w0 = im.naturalWidth || 900, h0 = im.naturalHeight || 450, c = document.createElement('canvas'); c.width = w0; c.height = h0;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, w0, h0);
    const d = g.getImageData(0, 0, w0, h0).data; let x0 = w0, y0 = h0, x1 = -1, y1 = -1;
    for (let y = 0, i = 3; y < h0; y++) for (let x = 0; x < w0; x++, i += 4) {
      if (d[i] < 24 || d[i - 1] + d[i - 2] + d[i - 3] < 36) continue;   // průhledné nebo černé = podklad
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    if (x1 < 0) { x0 = 0; y0 = 0; x1 = w0 - 1; y1 = h0 - 1; }
    const w = x1 - x0 + 1, h = y1 - y0 + 1, o = document.createElement('canvas'); o.width = w; o.height = h;
    o.getContext('2d').drawImage(c, x0, y0, w, h, 0, 0, w, h);
    return { name: s.name, w, h, data: o.toDataURL('image/png') };
  } finally { URL.revokeObjectURL(url); }
}

/** Jedno logo: největší možná velikost uprostřed. */
export function fitOne(l) {
  const k = Math.min((PW - 2 * OKRAJ) / l.w, (PH - 2 * OKRAJ) / l.h), w = l.w * k, h = l.h * k;
  return [{ ...l, x: (PW - w) / 2, y: (PH - h) / 2, w, h }];
}
/** Víc log: široká pod sebou vlevo (stejná šířka), nejvyšší vpravo přes celou výšku sloupce. */
export function fitGroup(list) {
  if (list.length === 1) return fitOne(list[0]);
  const tall = [...list].sort((a, b) => a.w / a.h - b.w / b.h)[0], wide = list.filter((l) => l !== tall);
  const q = wide.reduce((a, l) => a + l.h / l.w, 0), gaps = MEZERA * (wide.length - 1), r = tall.w / tall.h;
  // výška H = W·q + gaps; W + mezera + H·r = šířka plochy
  let W = (PW - 2 * OKRAJ - MEZERA - gaps * r) / (1 + q * r);
  W = Math.min(W, (PH - 2 * OKRAJ - gaps) / q);
  const H = W * q + gaps, x = (PW - (W + MEZERA + H * r)) / 2; let y = (PH - H) / 2;
  const out = [{ ...tall, x: x + W + MEZERA, y, w: H * r, h: H }];
  for (const l of wide) { const h = W * l.h / l.w; out.push({ ...l, x, y, w: W, h }); y += h + MEZERA; }
  return out;
}

/** Logo sponzora nahoře přes celou šířku, pod ním vlevo klub a vpravo turnaj ve stejné výšce. */
export function fitTrio(top, left, right) {
  const k = Math.min((PW - 2 * OKRAJ) / top.w, (PH - 2 * OKRAJ) * 0.42 / top.h), tw = top.w * k, th = top.h * k;
  const y = OKRAJ + th + MEZERA, h = PH - OKRAJ - y, half = PW / 2;
  const put = (l, cx) => { const q = Math.min(h / l.h, (half - 2 * OKRAJ) / l.w); return { ...l, x: cx - l.w * q / 2, y: y + (h - l.h * q) / 2, w: l.w * q, h: l.h * q }; };
  return [{ ...top, x: (PW - tw) / 2, y: OKRAJ, w: tw, h: th }, put(left, PW * 0.28), put(right, PW * 0.72)];
}

export async function sponsorsPptx(sponsors, api = '') {
  if (!sponsors?.length) throw new Error('Zatím nejsou žádní sponzoři.');
  const [Pptx, logos] = await Promise.all([loadLib(), Promise.all(sponsors.map((s) => loadLogo(api, s)))]);
  const extra = logos.some((l) => S_TURNAJEM.test(l.name))
    ? await Promise.all([['HC Rytíři Vlašim', KLUB], ['O putovní pohár', TURNAJ]].map(([name, logo]) => loadLogo('', { name, logo }))) : null;
  const isGroup = (l) => SPOLECNE.some((re) => re.test(l.name)), group = logos.filter(isGroup), slides = [];
  for (const l of logos) {
    if (!isGroup(l)) { slides.push(fitOne(l)); if (extra && S_TURNAJEM.test(l.name)) slides.push(fitTrio(l, ...extra)); continue; }
    if (l !== group[0]) continue;
    slides.push(fitGroup(group));
    if (group.length > 1) for (const re of SPOLECNE) slides.push(...group.filter((x) => re.test(x.name)).map(fitOne));
  }
  const p = new Pptx();
  p.defineLayout({ name: 'LED', width: PW * PX, height: PH * PX }); p.layout = 'LED';
  p.title = 'Sponzoři – O putovní pohár 2026'; p.author = 'HC Rytíři Vlašim'; p.company = 'HC Rytíři Vlašim';
  for (const items of slides) {
    const s = p.addSlide(); s.background = { color: '000000' };
    for (const i of items) s.addImage({ data: i.data, x: i.x * PX, y: i.y * PX, w: i.w * PX, h: i.h * PX, altText: i.name });
  }
  return { blob: await p.write({ outputType: 'blob' }), slides: slides.length };
}
