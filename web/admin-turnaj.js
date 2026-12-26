// Admin – řízení turnaje: výsledky, pořadí, rozpis, týmy, tipy, historie.
// ctx: { call(method, path, body), esc, fmt, czk, flash(type, msg), rerender() }
import { toHHMM } from './shared/schedule.js';
import { STADIUM_SLIDES } from './shared/public-model.js';

const pts = (x, y) => (x > y ? 2 : x === y ? 1 : 0);
let M = null;
let openMatch = null;
let unlocked = null;   // zápas odemčený pro změnu už zapsaného výsledku (protest)
let changes = [];      // historie změn výsledků – jen pro Admin
let shiftPreview = null;
let orderDraft = null;

async function loadModel(ctx) {
  M = await ctx.call('GET', '/api/public');
  return M;
}
const team = (id) => M.teams.find((t) => t.id === id);
const seed = (s) => `${s[0]}. ze sk. ${s[1]}`;
const sideName = (m, s) => (m[s] != null ? team(m[s]).name : seed(m[s === 'home' ? 'homeSeed' : 'awaySeed']));
const logo = (id, esc) => (id != null ? `<img src="${esc(team(id).logo.web)}" alt="" style="width:26px;height:28px;object-fit:contain;vertical-align:middle">` : '');

// ---------- Výsledky ----------
export async function renderResults(app, ctx, head) {
  const { esc } = ctx;
  app.innerHTML = `${ctx.tabs()}<div class="card">Načítání…</div>`;
  try {
    await loadModel(ctx);
    changes = await ctx.call('GET', '/api/admin/result-changes').then((r) => r.rows || [], (e) => { if (e.silent) throw e; return []; });
  } catch (e) { if (!e.silent) app.innerHTML = `${ctx.head()}<div class="banner err">${esc(e.message)}</div>`; return; }
  const chip = (m) => {
    const n = m.periods.length;
    if (n === 2 && (!m.place || m.winner)) return '<span class="pill ok">dohráno</span>';
    if (n === 2) return '<span class="pill no" style="background:#fff7e0;color:#7a5a00">nájezdy</span>';
    if (n === 1) return '<span class="pill no" style="background:#e8f1fb;color:#124f83">1. poločas</span>';
    return '<span class="pill no">čeká</span>';
  };
  const changed = (m) => { const n = changes.filter((c) => c.match_id === m.id).length; return n ? ` <span class="pill no" style="background:#fdeee0;color:#8a3d00">změněno ${n}×</span>` : ''; };
  const score = (m) => m.periods.length ? m.periods.map(([x, y]) => `${x}:${y}`).join(', ') : '';
  // Rychlá sekce: právě probíhající blok v den turnaje, jinak první blok s nedohraným zápasem
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  const nowMin = `${p.year}-${p.month}-${p.day}` === '2026-12-28' ? Number(p.hour) * 60 + Number(p.minute) : -1;
  const gameBlocks = M.blocks.filter((b) => b.games.length);
  const quick = gameBlocks.find((b) => b.from <= nowMin && nowMin < b.to)
    || gameBlocks.find((b) => b.games.some((id) => { const m = M.matches.find((x) => x.id === id); return m.periods.length < 2 || (m.place && !m.winner); }));
  const quickHtml = quick ? `<section class="card" style="border:2px solid #40c38b"><h2 style="margin-bottom:4px">${quick.from <= nowMin && nowMin < quick.to ? 'Teď na ledě' : 'Na řadě'}</h2>
    <div class="muted">${toHHMM(quick.from)}–${toHHMM(quick.to)}</div>
    ${quick.games.map((id) => { const m = M.matches.find((x) => x.id === id); return `<div class="mrow" data-m="${m.id}" style="padding:10px 0;border-bottom:1px solid var(--line);cursor:pointer">
      <div style="display:flex;justify-content:space-between"><span class="muted">Plocha ${m.rink}${m.place ? ` · o ${m.place}. místo` : ''}</span><span>${chip(m)}${changed(m)}</span></div>
      <div><b>${esc(sideName(m, 'home'))}</b> × <b>${esc(sideName(m, 'away'))}</b> <span class="muted">${score(m)}</span></div></div>${openMatch === m.id ? editor(m, ctx) : ''}`; }).join('')}</section>` : '';
  const quickIds = new Set(quick ? quick.games : []);
  app.innerHTML = `${ctx.head()}${quickHtml}<section class="card"><h2>Všechny zápasy</h2>
    <div class="muted">Klepni na zápas. Každý poločas potvrď zvlášť – na web a stadion se dostane do 5 s. Branky včetně nájezdů za fauly.</div>
    ${M.blocks.filter((b) => b.games.length).map((b) => `<h3 style="margin:16px 0 6px">${toHHMM(b.from)}–${toHHMM(b.to)}</h3>
      ${b.games.map((id) => { const m = M.matches.find((x) => x.id === id); return `<div class="mrow" data-m="${m.id}" style="padding:10px 0;border-bottom:1px solid var(--line);cursor:pointer">
        <div style="display:flex;gap:8px;align-items:center;justify-content:space-between"><span class="muted">Plocha ${m.rink}${m.place ? ` · o ${m.place}. místo` : ''}</span><span>${chip(m)}${changed(m)}</span></div>
        <div><b>${esc(sideName(m, 'home'))}</b> × <b>${esc(sideName(m, 'away'))}</b> <span class="muted">${score(m)}</span></div></div>
        ${openMatch === m.id && !quickIds.has(m.id) ? editor(m, ctx) : ''}`; }).join('')}`).join('')}
    </section>`;
  app.querySelectorAll('.mrow').forEach((r) => r.onclick = () => { openMatch = openMatch === Number(r.dataset.m) ? null : Number(r.dataset.m); unlocked = null; renderResults(app, ctx, head); });
  wireEditor(app, ctx, head);
  if (openMatch !== null) app.querySelector(`[data-ed="${openMatch}"]`)?.scrollIntoView({ block: 'nearest' });
}

// Zápis výsledku pro historii: „2:1, 1:1 · nájezdy VLA“
function resultText(r) {
  if (!r.periods.length) return 'bez výsledku';
  return r.periods.map(([x, y]) => `${x}:${y}`).join(', ') + (r.shootout ? ` · nájezdy ${r.shootout === 'home' ? 'domácí' : 'hosté'}` : '');
}
function historyBox(m, esc) {
  const list = changes.filter((c) => c.match_id === m.id);
  if (!list.length) return '';
  const when = (iso) => new Date(iso).toLocaleString('cs-CZ', { timeZone: 'Europe/Prague', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
  const so = (r) => resultText(r).replace('nájezdy domácí', `nájezdy ${team(m.home).code}`).replace('nájezdy hosté', `nájezdy ${team(m.away).code}`);
  return `<div style="margin:10px 0;padding:10px;border:1px solid #f0c9a6;background:#fff8f1;border-radius:10px">
    <b>Změny výsledku (${list.length})</b> <span class="muted">– vidí jen Admin</span>
    <ol style="margin:6px 0 0 18px;padding:0">${list.map((c) => `<li style="margin:4px 0">${when(c.at)} · před změnou <b>${esc(so(c.before))}</b> → po změně <b>${esc(so(c.after))}</b><br><span class="muted">${esc(String(c.actor).replace(/^admin:/, ''))}</span></li>`).join('')}</ol></div>`;
}

function editor(m, ctx) {
  const { esc } = ctx;
  // Dohraný (nebo rozehraný) zápas je zamčený; změnu je potřeba odemknout dvojím potvrzením.
  const locked = m.periods.length > 0 && unlocked !== m.id;
  if (m.place && (m.home == null || m.away == null)) return `<div class="card" data-ed="${m.id}">Utkání o umístění ještě nemá nasazené týmy – čeká se na konečné pořadí skupin (nebo los / ruční pořadí).</div>`;
  const row = (no) => {
    const p = m.periods[no - 1];
    const can = no === 1 || m.periods.length >= 1;
    if (!can) return `<div class="muted" style="margin:8px 0">${no}. poločas – nejdřív potvrď 1. poločas</div>`;
    const isLast = m.periods.length === no;
    const ro = p && locked ? 'readonly' : '';
    return `<form class="per" data-no="${no}" style="margin:10px 0;padding:10px;border:1px solid var(--line);border-radius:10px">
      <div style="font-weight:700;margin-bottom:6px">${no}. poločas ${p ? `<span class="pill ok">potvrzeno ${p[0]}:${p[1]}</span>` : ''}</div>
      <div style="display:grid;grid-template-columns:1fr 70px 14px 70px 1fr;gap:6px;align-items:center">
        <span style="text-align:right">${logo(m.home, esc)} ${esc(team(m.home).code)}</span>
        <input name="home" inputmode="numeric" pattern="[0-9]*" value="${p ? p[0] : ''}" aria-label="${no}. poločas ${esc(team(m.home).name)}" ${ro} style="font-size:24px;text-align:center;font-weight:800${ro ? ';background:#eef1f4;color:#55697a' : ''}">
        <b style="text-align:center">:</b>
        <input name="away" inputmode="numeric" pattern="[0-9]*" value="${p ? p[1] : ''}" aria-label="${no}. poločas ${esc(team(m.away).name)}" ${ro} style="font-size:24px;text-align:center;font-weight:800${ro ? ';background:#eef1f4;color:#55697a' : ''}">
        <span>${esc(team(m.away).code)} ${logo(m.away, esc)}</span></div>
      ${ro ? '' : `<div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap"><button class="btn${p ? ' danger' : ''}" type="submit">${p ? 'Uložit změnu' : 'Potvrdit'} ${no}. poločas</button>
      ${p && isLast ? `<button class="btn secondary" type="button" data-del="${no}">Smazat ${no}. poločas</button>` : ''}</div>`}</form>`;
  };
  let so = '';
  if (m.place && m.periods.length === 2) {
    const s = m.periods.reduce((a, [x, y]) => a + pts(x, y) - pts(y, x), 0);
    if (s === 0) so = `<div style="margin:10px 0;padding:10px;background:#fff7e0;border-radius:10px"><b>Shoda bodů – rozhodly nájezdy.</b> Vítěz:
      ${m.shootout && locked ? `<b>${esc(team(m[m.shootout]).name)}</b>` : `<div style="display:flex;gap:8px;margin-top:6px">${['home', 'away'].map((w) => `<button class="btn ${m.shootout === w ? '' : 'secondary'}" data-so="${w}">${esc(team(m[w]).name)}</button>`).join('')}
      ${m.shootout ? '<button class="btn secondary" data-so="">Zrušit</button>' : ''}</div>`}</div>`;
  }
  const bar = !m.periods.length ? '' : locked
    ? '<div style="display:flex;justify-content:flex-end"><button class="btn secondary" type="button" data-unlock>Změnit zapsaný výsledek…</button></div>'
    : '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 10px;background:#fdeee0;border-radius:10px"><b style="color:#8a3d00">Režim změny výsledku</b><button class="btn secondary small" type="button" data-lock>Hotovo – zamknout</button></div>';
  return `<div class="card" data-ed="${m.id}" style="background:#f8fbff">${bar}${row(1)}${row(2)}${so}${historyBox(m, esc)}</div>`;
}

function wireEditor(app, ctx, head) {
  const ed = app.querySelector('[data-ed]');
  if (!ed) return;
  const m = M.matches.find((x) => x.id === Number(ed.dataset.ed));
  const name = `${team(m.home).name} × ${team(m.away).name}`;
  const twice = (a, b) => confirm(a) && confirm(b);
  ed.querySelector('[data-unlock]')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!twice(`Chceš změnit už zapsaný výsledek zápasu\n${name}?`, `Opravdu chceš výsledek změnit? (např. po uznaném protestu)\nKaždá změna se zaznamená i s původním výsledkem.`)) return;
    unlocked = m.id; renderResults(app, ctx, head);
  });
  ed.querySelector('[data-lock]')?.addEventListener('click', (e) => { e.stopPropagation(); unlocked = null; renderResults(app, ctx, head); });
  ed.querySelectorAll('form.per').forEach((f) => {
    f.onsubmit = async (e) => {
      e.preventDefault();
      const no = Number(f.dataset.no);
      const h = f.home.value.trim(), a = f.away.value.trim();
      if (!/^\d{1,2}$/.test(h) || !/^\d{1,2}$/.test(a)) { alert('Zadej počty branek (celá čísla).'); return; }
      const prev = m.periods[no - 1];
      if (prev) {
        if (prev[0] === Number(h) && prev[1] === Number(a)) { alert('Výsledek je stejný jako zapsaný – není co měnit.'); return; }
        if (!twice(`Uložit změnu ${no}. poločasu?\n${name}\npůvodně ${prev[0]}:${prev[1]} → nově ${h}:${a}`, `Opravdu ULOŽIT změnu výsledku?\n${no}. poločas: ${prev[0]}:${prev[1]} → ${h}:${a}\nZmění se tabulky, web i stadion.`)) return;
      } else if (!confirm(`Potvrdit ${no}. poločas:\n${team(m.home).name} ${h} : ${a} ${team(m.away).name}?`)) return;
      f.querySelector('button[type=submit]').disabled = true;
      try { await ctx.call('PUT', `/api/admin/matches/${m.id}/periods/${no}`, { home: Number(h), away: Number(a) }); ctx.flash('ok', prev ? `Změna ${no}. poločasu uložena a zaznamenána.` : `${no}. poločas uložen.`); }
      catch (err) { if (err.silent) return; ctx.flash('err', err.message); }
      renderResults(app, ctx, head);
    };
  });
  ed.querySelectorAll('[data-del]').forEach((b) => b.onclick = async (e) => {
    e.stopPropagation();
    const pr = m.periods[Number(b.dataset.del) - 1];
    if (!twice(`Smazat ${b.dataset.del}. poločas (${pr[0]}:${pr[1]})?\n${name}`, `Opravdu SMAZAT ${b.dataset.del}. poločas? Změna se zaznamená.`)) return;
    try { await ctx.call('DELETE', `/api/admin/matches/${m.id}/periods/${b.dataset.del}`); ctx.flash('ok', 'Poločas smazán a změna zaznamenána.'); }
    catch (err) { if (err.silent) return; ctx.flash('err', err.message); }
    renderResults(app, ctx, head);
  });
  ed.querySelectorAll('[data-so]').forEach((b) => b.onclick = async (e) => {
    e.stopPropagation();
    const w = b.dataset.so || null;
    if (m.shootout) {
      if (w === m.shootout) return;
      const what = w ? `nájezdy vyhrál ${team(m[w]).name}` : 'zrušit výsledek nájezdů';
      if (!twice(`Změnit nájezdy? Původně vyhrál ${team(m[m.shootout]).name}, nově: ${what}.`, `Opravdu ULOŽIT změnu nájezdů?`)) return;
    } else if (w && !confirm(`Nájezdy vyhrál ${team(m[w]).name}?`)) return;
    try { await ctx.call('PUT', `/api/admin/matches/${m.id}/shootout`, { winner: w }); ctx.flash('ok', 'Nájezdy uloženy.'); }
    catch (err) { if (err.silent) return; ctx.flash('err', err.message); }
    renderResults(app, ctx, head);
  });
}

// ---------- Pořadí: los a ruční pořadí ----------
export async function renderOrder(app, ctx, head) {
  const { esc } = ctx;
  app.innerHTML = `${ctx.tabs()}<div class="card">Načítání…</div>`;
  try { await loadModel(ctx); } catch (e) { if (!e.silent) app.innerHTML = `${ctx.head()}<div class="banner err">${esc(e.message)}</div>`; return; }
  const manual = M.groups.A.manual && M.groups.B.manual;
  if (!orderDraft) orderDraft = { A: M.groups.A.rows.map((r) => r.id), B: M.groups.B.rows.map((r) => r.id) };
  const lots = ['A', 'B'].flatMap((g) => M.groups[g].pendingLots.map((t) => ({ g, ...t })));
  app.innerHTML = `${ctx.head()}
    <section class="card"><h2>Los pořadatele</h2>
      ${lots.length ? lots.map((t, k) => `<form class="lot" data-g="${t.g}" data-k="${k}" style="margin:10px 0;padding:10px;border:1px solid var(--line);border-radius:10px">
        <b>Skupina ${t.g} · shoda na ${t.rank}. místě</b>
        ${t.ids.map((id) => `<div style="display:flex;align-items:center;gap:8px;margin:6px 0">${logo(id, esc)} <span style="flex:1;min-width:0">${esc(team(id).name)}</span>
          <select name="los-${id}" style="width:7.5em;flex:none">${t.ids.map((_, i) => `<option value="${i + 1}">${t.rank + i}. místo</option>`).join('')}</select></div>`).join('')}
        <button class="btn" type="submit">Uložit výsledek losu</button></form>`).join('')
        : `<p class="muted">${M.groups.A.finished && M.groups.B.finished ? 'Žádná nevyřešená shoda – los není potřeba.' : 'Los se zadává až po dohrání skupiny, pokud po všech kritériích zůstane shoda.'}</p>`}
    </section>
    <section class="card"><h2>Ruční pořadí</h2>
      <div class="muted">${manual ? '<b>Platí ruční pořadí.</b> ' : ''}Použij jen ve výjimečné situaci. Platí pro obě skupiny a hned se podle něj nasadí utkání o umístění. Rozehraná utkání o umístění nelze změnit.</div>
      ${['A', 'B'].map((g) => `<h3>Skupina ${g}</h3>${orderDraft[g].map((id, i) => `<div style="display:flex;align-items:center;gap:6px;padding:4px 0;border-bottom:1px solid var(--line)">
        <b style="width:2ch">${i + 1}.</b>${logo(id, esc)}<span style="flex:1">${esc(team(id).name)}</span>
        <button class="btn small secondary" data-mv="${g}:${i}:-1" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button class="btn small secondary" data-mv="${g}:${i}:1" ${i === orderDraft[g].length - 1 ? 'disabled' : ''}>↓</button></div>`).join('')}`).join('')}
      <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btn" id="saveOrder">Potvrdit ruční pořadí</button>
      ${manual ? '<button class="btn secondary" id="autoOrder">Vrátit automatické pořadí</button>' : ''}
      <button class="btn secondary" id="resetDraft">Načíst aktuální pořadí</button></div>
    </section>`;
  app.querySelectorAll('form.lot').forEach((f) => f.onsubmit = async (e) => {
    e.preventDefault();
    const t = lots[Number(f.dataset.k)];
    const lotsObj = Object.fromEntries(t.ids.map((id) => [id, Number(f.elements[`los-${id}`].value)])); // předpona nutná: elements['5'] by byl 6. prvek formuláře, ne tým 5
    if (new Set(Object.values(lotsObj)).size !== t.ids.length) { alert('Každý tým musí mít jiné místo.'); return; }
    if (!confirm('Uložit výsledek losu?')) return;
    try { await ctx.call('PUT', `/api/admin/lots/${t.g}`, { lots: lotsObj }); ctx.flash('ok', 'Los uložen.'); orderDraft = null; }
    catch (err) { if (err.silent) return; ctx.flash('err', err.message); }
    renderOrder(app, ctx, head);
  });
  app.querySelectorAll('[data-mv]').forEach((b) => b.onclick = () => {
    const [g, i, d] = b.dataset.mv.split(':'); const a = orderDraft[g]; const j = Number(i) + Number(d);
    [a[i], a[j]] = [a[j], a[i]]; renderOrder(app, ctx, head);
  });
  document.getElementById('resetDraft').onclick = () => { orderDraft = null; renderOrder(app, ctx, head); };
  document.getElementById('saveOrder').onclick = async () => {
    if (!confirm('Potvrdit ruční pořadí obou skupin? Utkání o umístění se nasadí podle něj.')) return;
    try { await ctx.call('PUT', '/api/admin/manual-order', { order: orderDraft }); ctx.flash('ok', 'Ruční pořadí platí.'); }
    catch (err) { if (err.silent) return; ctx.flash('err', err.message); }
    renderOrder(app, ctx, head);
  };
  document.getElementById('autoOrder')?.addEventListener('click', async () => {
    if (!confirm('Vrátit automatické pořadí podle pravidel?')) return;
    try { await ctx.call('PUT', '/api/admin/manual-order', { order: null }); ctx.flash('ok', 'Platí automatické pořadí.'); orderDraft = null; }
    catch (err) { if (err.silent) return; ctx.flash('err', err.message); }
    renderOrder(app, ctx, head);
  });
}

// ---------- Rozpis ----------
export async function renderSchedule(app, ctx, head) {
  const { esc } = ctx;
  app.innerHTML = `${ctx.tabs()}<div class="card">Načítání…</div>`;
  try { await loadModel(ctx); } catch (e) { if (!e.silent) app.innerHTML = `${ctx.head()}<div class="banner err">${esc(e.message)}</div>`; return; }
  const rng = (a, b) => `${toHHMM(a)}–${toHHMM(b)}`;
  app.innerHTML = `${ctx.head()}<section class="card"><h2>Úprava rozpisu</h2>
    <div class="muted">Posuň začátek budoucího bloku, nebo prodluž právě probíhající. Všechny další bloky a navázané obědy se posunou o stejný rozdíl. Proběhlé bloky a zahájené obědy zůstanou.</div>
    <form id="sf" style="margin-top:10px">
      <label>Blok</label><select name="blockId">${M.blocks.map((b) => `<option value="${b.id}">${rng(b.from, b.to)} · ${esc(b.games.length ? b.games.map((id) => { const m = M.matches.find((x) => x.id === id); return `${team(m.home)?.code ?? m.homeSeed}×${team(m.away)?.code ?? m.awaySeed}`; }).join(', ') : b.title)}</option>`).join('')}</select>
      <label>Druh změny</label><select name="mode"><option value="start">Posunout začátek (budoucí blok)</option><option value="extend">Prodloužit probíhající blok</option></select>
      <label>O kolik minut (záporné = dřív / zkrátit)</label><input name="minutes" inputmode="numeric" value="5">
      <button class="btn block" type="submit">Zobrazit dopad změny</button></form>
    ${shiftPreview ? `<div style="margin-top:14px"><h3>Náhled: ${shiftPreview.minutes > 0 ? '+' : ''}${shiftPreview.minutes} min</h3>
      <table><thead><tr><th>Blok</th><th>Původně</th><th>Nově</th></tr></thead><tbody>
      ${shiftPreview.blocks.map((b) => `<tr><td>${esc(b.games ? `${b.games} zápas(y)` : b.title)}</td><td>${rng(b.from[0], b.to[0])}</td><td><b>${rng(b.from[1], b.to[1])}</b></td></tr>`).join('')}</tbody></table>
      ${shiftPreview.lunches.length ? `<table><thead><tr><th>Oběd</th><th>Původně</th><th>Nově</th></tr></thead><tbody>${shiftPreview.lunches.map((l) => `<tr><td>${l.teams.map((t) => esc(team(t).code)).join(' + ')}</td><td>${rng(l.from[0], l.to[0])}</td><td><b>${l.freezeNow ? 'beze změny (už začal)' : rng(l.from[1], l.to[1])}</b></td></tr>`).join('')}</tbody></table>` : ''}
      <button class="btn" id="applyShift">Potvrdit posun</button> <button class="btn secondary" id="cancelShift">Zrušit</button></div>` : ''}
    </section>
    <section class="card"><h2>Stadionová obrazovka – odkazy</h2>
      <div class="muted">LED panel 960×576 bodů (5:3). Na počítači u obrazovky: Chrome/Edge, zvětšení 100 %, celá obrazovka (klik nebo F11), vypnutý spořič.</div>
      <a class="btn secondary" href="navod-stadion.pdf" target="_blank" rel="noopener" download="Stadionova_obrazovka_navod.pdf" style="display:inline-block;margin-top:8px">Návod ke zprovoznění (PDF)</a>
      <ul style="margin:8px 0 0;padding-left:18px"><li style="margin:6px 0"><a href="stadion.html" target="_blank" rel="noopener"><b>Ostrý provoz</b></a> <span class="muted" style="font-size:.85em">· ${esc(location.origin)}/stadion.html</span><div class="muted" style="font-size:.85em">LED ukazuje celou plochu počítače (zmenšenou). Obraz 5:3, na jiném poměru černé okraje.</div></li><li style="margin:6px 0"><a href="stadion-led.html" target="_blank" rel="noopener"><b>Ostrý provoz – výřez LED 960×576</b></a> <span class="muted" style="font-size:.85em">· ${esc(location.origin)}/stadion-led.html</span><div class="muted" style="font-size:.85em">LED bere jen výřez plochy vlevo nahoře. Přesně 960×576 bodů, přepočítá zvětšení Windows.</div></li><li style="margin:6px 0"><a href="stadion.html?kalibrace=1" target="_blank" rel="noopener"><b>Kalibrace</b></a> <span class="muted" style="font-size:.85em">· ${esc(location.origin)}/stadion.html?kalibrace=1</span><div class="muted" style="font-size:.85em">Rámeček musí být celý a kruh kulatý. Když je vidět jen část, použij výřez LED.</div></li><li style="margin:6px 0"><a href="stadion-led.html?kalibrace=1" target="_blank" rel="noopener"><b>Kalibrace – výřez LED</b></a> <span class="muted" style="font-size:.85em">· ${esc(location.origin)}/stadion-led.html?kalibrace=1</span></li><li style="margin:6px 0"><a href="stadion.html?test=1" target="_blank" rel="noopener"><b>Testovací rotace</b></a> <span class="muted" style="font-size:.85em">· ${esc(location.origin)}/stadion.html?test=1</span><div class="muted" style="font-size:.85em">Všechny snímky po 5 s s náhodnými výsledky (nic se neukládá). Ruční přepínání: šipky ← →, mezerník zastaví / pustí; pohybem myši se ukáže ovládací lišta.</div></li><li style="margin:6px 0"><a href="stadion-led.html?test=1" target="_blank" rel="noopener"><b>Testovací rotace – výřez LED</b></a> <span class="muted" style="font-size:.85em">· ${esc(location.origin)}/stadion-led.html?test=1</span></li><li style="margin:6px 0"><a href="stadion.html?rotace=1" target="_blank" rel="noopener"><b>Zkouška se skutečnými daty</b></a> <span class="muted" style="font-size:.85em">· ${esc(location.origin)}/stadion.html?rotace=1</span><div class="muted" style="font-size:.85em">Střídá zápasy a úpravu ledu dokola.</div></li></ul></section>
    <section class="card"><h2>Stadionová obrazovka – délka snímků</h2>
      <div class="muted">Při úpravě ledu a polední přestávce se snímky střídají v tomto pořadí. Délka v sekundách, 0 = snímek vynechat. Před začátkem turnaje svítí trvale QR kód, při zápase „Na ledě“. Změna se na obrazovce projeví do pár sekund.</div>
      <form id="stslides" style="margin-top:10px">
        ${STADIUM_SLIDES.map(([k, label]) => `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:4px 0"><label for="st-${k}" style="margin:0">${esc(label)}</label><span style="display:flex;align-items:center;gap:6px"><input id="st-${k}" name="${k}" inputmode="numeric" value="${esc(M.tournament.stadium?.slides?.[k] ?? 10)}" style="width:80px;text-align:right" required> s</span></div>`).join('')}
        <div class="muted" id="st-total"></div>
        <button class="btn" type="submit" style="margin-top:10px">Uložit délky snímků</button>
      </form></section>
    <section class="card"><div class="muted">Časový rozpis, obědová okna a formuláře k tisku jsou v záložce <a href="#" data-tab="stazeni">Ke stažení</a>.</div></section>`;
  const stForm = document.getElementById('stslides');
  const stTotal = () => { const v = STADIUM_SLIDES.map(([k]) => Number(stForm.elements[k].value) || 0); document.getElementById('st-total').textContent = `Jedno kolo rotace: ${v.reduce((a, b) => a + b, 0)} s.`; };
  stForm.oninput = stTotal; stTotal();
  stForm.onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(STADIUM_SLIDES.map(([k]) => [k, stForm.elements[k].value.trim()]));
    const btn = stForm.querySelector('button'); btn.disabled = true;
    try { await ctx.call('PUT', '/api/admin/stadium-slides', body); M = null; ctx.setFlash?.({ t: 'ok', m: 'Délky snímků uloženy.' }); btn.textContent = 'Uloženo ✓'; setTimeout(() => { btn.textContent = 'Uložit délky snímků'; }, 2500); }
    catch (err) { if (!err.silent) alert(err.message); }
    btn.disabled = false;
  };
  const f = document.getElementById('sf');
  if (shiftPreview) { f.blockId.value = String(shiftPreview.blockId); f.mode.value = shiftPreview.mode; f.minutes.value = String(shiftPreview.minutes); }
  f.onsubmit = async (e) => {
    e.preventDefault();
    const body = { blockId: Number(f.blockId.value), mode: f.mode.value, minutes: Number(f.minutes.value) };
    try { shiftPreview = { ...(await ctx.call('POST', '/api/admin/schedule/preview', body)), blockId: body.blockId }; }
    catch (err) { if (err.silent) return; ctx.flash('err', err.message); shiftPreview = null; }
    renderSchedule(app, ctx, head);
  };
  document.getElementById('cancelShift')?.addEventListener('click', () => { shiftPreview = null; renderSchedule(app, ctx, head); });
  document.getElementById('applyShift')?.addEventListener('click', async () => {
    try { await ctx.call('POST', '/api/admin/schedule/apply', { blockId: shiftPreview.blockId, mode: shiftPreview.mode, minutes: shiftPreview.minutes }); ctx.flash('ok', 'Rozpis posunut.'); }
    catch (err) { if (err.silent) return; ctx.flash('err', err.message); }
    shiftPreview = null; renderSchedule(app, ctx, head);
  });
}

// ---------- Týmy ----------
export async function renderTeams(app, ctx, head) {
  const { esc } = ctx;
  app.innerHTML = `${ctx.tabs()}<div class="card">Načítání…</div>`;
  try { await loadModel(ctx); } catch (e) { if (!e.silent) app.innerHTML = `${ctx.head()}<div class="banner err">${esc(e.message)}</div>`; return; }
  app.innerHTML = `${ctx.head()}<section class="card"><h2>Týmy</h2><div class="muted">Název je na dvou řádcích (jak se zobrazí v tabulkách). Zkratka a barva se použijí na stadionu.</div>
    ${M.teams.map((t) => `<form class="tf" data-id="${t.id}" style="margin:12px 0;padding:10px;border:1px solid var(--line);border-radius:10px">
      <div style="display:flex;align-items:center;gap:8px">${logo(t.id, esc)}<b>${esc(t.name)}</b><span class="muted">skupina ${t.group}</span></div>
      <div class="edit"><div><label>1. řádek</label><input name="line1" value="${esc(t.lines[0])}" maxlength="30"></div><div><label>2. řádek</label><input name="line2" value="${esc(t.lines[1])}" maxlength="30"></div>
      <div><label>Zkratka</label><input name="code" value="${esc(t.code)}" maxlength="4"></div><div><label>Barva</label><input name="color" type="color" value="${esc(t.color)}" style="height:44px;padding:2px"></div></div>
      <button class="btn small" type="submit" style="margin-top:8px">Uložit</button></form>`).join('')}</section>`;
  app.querySelectorAll('form.tf').forEach((f) => f.onsubmit = async (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(f));
    try { await ctx.call('PUT', `/api/admin/teams/${f.dataset.id}`, v); ctx.flash('ok', 'Tým uložen.'); }
    catch (err) { if (err.silent) return; ctx.flash('err', err.message); }
    renderTeams(app, ctx, head);
  });
}

// ---------- Propozice: PDF ke stažení ----------
export async function renderPropozice(app, ctx, head) {
  const { esc } = ctx;
  app.innerHTML = `${ctx.tabs()}<div class="card">Načítání…</div>`;
  try { await loadModel(ctx); } catch (e) { if (!e.silent) app.innerHTML = `${ctx.head()}<div class="banner err">${esc(e.message)}</div>`; return; }
  const f = M.propozicePdf;
  const kb = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1024))} kB`);
  app.innerHTML = `${ctx.head()}<section class="card"><h2>PDF propozic</h2>
    <p class="muted">Nahrané PDF se zobrazí na webu v záložce Propozice jako tlačítko ke stažení. Nové nahrání nahradí předchozí soubor. Maximálně 8 MB.</p>
    ${f ? `<p><span class="pill ok">nahráno</span> <b>${esc(f.name)}</b> · ${kb(f.size)} · verze ${f.version}<br>
      <a href="${ctx.api()}/api/propozice.pdf?v=${f.version}" target="_blank" rel="noopener">Otevřít PDF</a></p>` : '<p><span class="pill no">zatím nenahráno</span></p>'}
    <form id="pf"><div style="font-weight:600;margin:10px 0 6px">${f ? 'Nahrát novou verzi' : 'Vybrat PDF'}</div>
      <input id="pdf" name="pdf" type="file" accept=".pdf,application/pdf" class="fileinp">
      <label for="pdf" class="btn secondary block filebtn">Vybrat PDF ze Souborů</label>
      <div class="muted" id="pdfname" style="margin:6px 0 10px">není vybrán žádný soubor</div>
      <button class="btn block" type="submit">Nahrát PDF</button></form>
    ${f ? '<button class="btn secondary" id="pdel" style="margin-top:10px">Odebrat PDF z webu</button>' : ''}</section>`;
  document.getElementById('pdf').onchange = (e) => { const fl = e.target.files[0]; document.getElementById('pdfname').textContent = fl ? `${fl.name} · ${kb(fl.size)}` : 'není vybrán žádný soubor'; };
  document.getElementById('pf').onsubmit = async (e) => {
    e.preventDefault();
    const file = document.getElementById('pdf').files[0];
    if (!file) { ctx.flash('err', 'Nejdřív vyber PDF soubor.'); return renderPropozice(app, ctx, head); }
    if (file.size > 8 * 1024 * 1024) { ctx.flash('err', 'PDF je větší než 8 MB.'); return renderPropozice(app, ctx, head); }
    e.target.querySelector('button').disabled = true;
    try { await ctx.call('PUT', '/api/admin/propozice-pdf', file); ctx.flash('ok', 'PDF propozic nahráno.'); }
    catch (err) { if (err.silent) return; ctx.flash('err', err.message); }
    renderPropozice(app, ctx, head);
  };
  const del = document.getElementById('pdel');
  if (del) del.onclick = async () => {
    if (!confirm('Odebrat PDF propozic z webu?')) return;
    try { await ctx.call('DELETE', '/api/admin/propozice-pdf'); ctx.flash('ok', 'PDF odebráno.'); }
    catch (err) { if (err.silent) return; ctx.flash('err', err.message); }
    renderPropozice(app, ctx, head);
  };
}

// ---------- Tipy pro rodiče ----------
let tipEdit = null; // id upravovaného tipu
const tipForm = (esc, t = {}) => `<label>Název (např. restaurace)</label><input name="title" maxlength="90" required value="${esc(t.title || '')}">
      <label>Adresa</label><input name="address" maxlength="150" value="${esc(t.address || '')}">
      <label>Odkaz na mapy (Mapy.cz nebo Google Maps)</label><input name="url" type="url" placeholder="https://mapy.cz/…" value="${esc(t.url || '')}">
      <div class="muted">V mapách klepni na Sdílet → Kopírovat odkaz a vlož ho sem. Když pole necháš prázdné, odkaz na mapu se vytvoří z adresy.</div>
      <label>Webové stránky (nepovinné)</label><input name="web" type="url" placeholder="https://www.restaurace.cz" value="${esc(t.web || '')}">`;
export async function renderTips(app, ctx, head) {
  const { esc } = ctx;
  app.innerHTML = `${ctx.tabs()}<div class="card">Načítání…</div>`;
  try { await loadModel(ctx); } catch (e) { if (!e.silent) app.innerHTML = `${ctx.head()}<div class="banner err">${esc(e.message)}</div>`; return; }
  const n = M.tips.length;
  app.innerHTML = `${ctx.head()}<section class="card"><h2>Tipy pro rodiče</h2>
    <div class="muted">Pořadí tady = pořadí na webu. Šipkami posuneš tip nahoru nebo dolů.</div>
    ${n ? M.tips.map((t, i) => tipEdit === t.id
      ? `<form class="tipedit" data-id="${t.id}" style="padding:10px;margin:8px 0;border:1px solid var(--blue);border-radius:10px">${tipForm(esc, t)}
          <div style="display:flex;gap:8px;margin-top:10px"><button class="btn" type="submit">Uložit</button><button class="btn secondary" type="button" data-cancel>Zrušit</button></div></form>`
      : `<div style="display:flex;gap:8px;align-items:flex-start;padding:10px 0;border-bottom:1px solid var(--line)">
          <div style="display:flex;flex-direction:column;gap:4px">
            <button class="btn small secondary" data-mv="${t.id}" data-dir="-1" ${i === 0 ? 'disabled' : ''} aria-label="Posunout nahoru">↑</button>
            <button class="btn small secondary" data-mv="${t.id}" data-dir="1" ${i === n - 1 ? 'disabled' : ''} aria-label="Posunout dolů">↓</button></div>
          <div style="flex:1;min-width:0"><b>${i + 1}. ${esc(t.title)}</b><div class="muted">${esc(t.address)}</div>
            <div>${t.url ? `<a href="${esc(t.url)}" target="_blank" rel="noopener">Mapa</a>` : t.address ? '<span class="muted">mapa podle adresy</span>' : ''}${t.web ? ` · <a href="${esc(t.web)}" target="_blank" rel="noopener">Web</a>` : ''}</div>
            <div style="display:flex;gap:8px;margin-top:6px"><button class="btn small secondary" data-ed="${t.id}">Upravit</button><button class="btn small secondary" data-del="${t.id}">Odebrat</button></div></div></div>`).join('')
      : '<p class="muted">Zatím žádné tipy.</p>'}
    </section>
    <section class="card"><h2>Přidat tip</h2><form id="tf">${tipForm(esc)}
      <button class="btn block" type="submit">Přidat tip</button></form></section>`;
  const again = () => renderTips(app, ctx, head);
  const run = async (fn, ok) => { try { await fn(); if (ok) ctx.flash('ok', ok); } catch (err) { if (err.silent) return; ctx.flash('err', err.message); } again(); };
  document.getElementById('tf').onsubmit = (e) => { e.preventDefault(); run(() => ctx.call('POST', '/api/admin/tips', Object.fromEntries(new FormData(e.target))), 'Tip přidán.'); };
  app.querySelectorAll('[data-del]').forEach((b) => b.onclick = () => { if (confirm('Odebrat tip?')) run(() => ctx.call('DELETE', `/api/admin/tips/${b.dataset.del}`), 'Tip odebrán.'); });
  app.querySelectorAll('[data-mv]').forEach((b) => b.onclick = () => run(() => ctx.call('POST', `/api/admin/tips/${b.dataset.mv}/move`, { dir: Number(b.dataset.dir) })));
  app.querySelectorAll('[data-ed]').forEach((b) => b.onclick = () => { tipEdit = Number(b.dataset.ed); again(); });
  app.querySelectorAll('.tipedit').forEach((f) => {
    f.querySelector('[data-cancel]').onclick = () => { tipEdit = null; again(); };
    f.onsubmit = (e) => { e.preventDefault(); const body = Object.fromEntries(new FormData(f)); run(async () => { await ctx.call('PUT', `/api/admin/tips/${f.dataset.id}`, body); tipEdit = null; }, 'Tip upraven.'); };
  });
}

// ---------- Historie ----------
const ACTION = {
  'period.confirm': 'Potvrzen poločas', 'period.correct': 'Opraven poločas', 'period.delete': 'Smazán poločas', 'shootout.set': 'Nájezdy',
  'lot.set': 'Los', 'lot.clear': 'Los zrušen', 'manual_order.set': 'Ruční pořadí', 'schedule.shift': 'Posun rozpisu', 'team.update': 'Úprava týmu',
  'tip.add': 'Přidán tip', 'tip.update': 'Upraven tip', 'tip.move': 'Změna pořadí tipů', 'tip.delete': 'Odebrán tip', 'propozice_pdf.upload': 'Nahráno PDF propozic', 'propozice_pdf.delete': 'Odebráno PDF propozic', 'lunch.settings': 'Cena a menu obědu', 'stadium.slides': 'Délky snímků stadionu', 'sponsor.add': 'Přidán sponzor', 'sponsor.update': 'Upraven sponzor', 'sponsor.logo': 'Nové logo sponzora', 'sponsor.stadium_logo': 'Logo sponzora pro obrazovku', 'sponsor.move': 'Změna pořadí sponzorů', 'sponsor.delete': 'Odebrán sponzor', 'lunch_order.save': 'Objednávka obědů', 'team_access.generate': 'Nové odkazy týmů',
  'gmail.paired': 'Spárován Gmail', 'mail.retry': 'Znovu odeslat e-mail', 'mail.mark-sent': 'E-mail potvrzen ručně', 'admin_user.add': 'Přidán správce', 'emails.purged': 'Smazány e-maily z objednávek obědů',
};
export async function renderAudit(app, ctx, head) {
  const { esc, fmt } = ctx;
  app.innerHTML = `${ctx.tabs()}<div class="card">Načítání…</div>`;
  let rows;
  try { rows = (await ctx.call('GET', '/api/admin/audit')).rows; } catch (e) { if (!e.silent) app.innerHTML = `${ctx.head()}<div class="banner err">${esc(e.message)}</div>`; return; }
  const short = (o) => (o ? esc(JSON.stringify(o)).slice(0, 160) : '');
  app.innerHTML = `${ctx.head()}<section class="card"><h2>Historie změn</h2><div class="muted">Posledních 50 změn.</div>
    <div class="tablewrap"><table class="stack"><thead><tr><th>Kdy</th><th>Co</th><th>Kdo</th><th class="hide-m">Detail</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td class="muted">${fmt(r.at)}</td><td><b>${esc(ACTION[r.action] || r.action)}</b></td><td class="muted">${esc(String(r.actor).replace(/^admin:/, ''))}</td><td class="hide-m muted">${short(r.before)}${r.before && r.after ? ' → ' : ''}${short(r.after)}</td></tr>`).join('')}
    </tbody></table></div></section>`;
}

// ---------- Ke stažení: rozpis, obědová okna, ruční zápis ----------
const MANUAL_FORMS = [
  ['1', '1_krizove_tabulky_A+B_A4.pdf', 'Křížové tabulky A + B', 'A4 na výšku · do desek na led, zápis po odsouhlasení trenérů'],
  ['2', '2_krizova_tabulka_A_A4_sirka.pdf', 'Křížová tabulka – skupina A', 'A4 na šířku · na stěnu, průběžný zápis'],
  ['3', '3_krizova_tabulka_B_A4_sirka.pdf', 'Křížová tabulka – skupina B', 'A4 na šířku · na stěnu, průběžný zápis'],
  ['4', '4_utkani_o_umisteni_A4.pdf', 'Utkání o umístění', 'A4 na výšku · na stěnu, týmy se dopíší po skupinách'],
  ['vse', 'rucni_zapis_vse.pdf', 'Všechny 4 listy v jednom PDF', 'pro tisk najednou'],
];
export async function renderManual(app, ctx, head) {
  const { esc } = ctx;
  app.innerHTML = `${ctx.tabs()}<div class="card">Načítání…</div>`;
  try { await loadModel(ctx); } catch (e) { if (!e.silent) app.innerHTML = `${ctx.head()}<div class="banner err">${esc(e.message)}</div>`; return; }
  app.innerHTML = `${ctx.head()}<section class="card"><h2>Rozpis zápasů</h2>
    <div class="muted">Vytvoří aktuální rozpis (časy i dvojice podle aplikace) na stránku A4 – k tisku, na nástěnku nebo k rozeslání týmům.</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn" id="rz-jpg">Stáhnout JPEG</button><button class="btn" id="rz-pdf">Stáhnout PDF</button><button class="btn secondary" id="rz-show">Náhled</button></div>
    <div id="rz-prev" style="margin-top:10px"></div></section>
    <section class="card"><h2>Ruční zápis – formuláře k tisku</h2>
    <p class="muted">PDF se vytvoří vždy znovu při kliknutí z aktuálních dat turnaje (názvy a loga týmů, skupiny, časy a plochy zápasů). Po změně v záložkách Týmy nebo Rozpis stačí stáhnout znovu. Aktuální verze dat: <b>${M.revision}</b> – stejné číslo je v patičce vytištěného listu.</p>
    ${MANUAL_FORMS.map(([k, f, t, d]) => `<div style="display:flex;gap:10px;align-items:center;justify-content:space-between;padding:10px 0;border-top:1px solid var(--line);flex-wrap:wrap">
      <div><b>${esc(t)}</b><div class="muted">${esc(d)}</div></div>
      <button class="btn" data-print="${k}" data-file="${esc(f)}">Stáhnout PDF</button></div>`).join('')}
  </section>
    <section class="card"><h2>Obědová okna</h2>
    <div class="muted">Aktuální časy obědů, týmy a odstupy od zápasů – pro restauraci a trenéry.</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn" id="ob-jpg">Stáhnout JPEG</button><button class="btn" id="ob-pdf">Stáhnout PDF</button><button class="btn secondary" id="ob-show">Náhled</button></div>
    <div id="ob-prev" style="margin-top:10px"></div></section>
    <section class="card"><h2>A4 k tisku s objednávkami</h2>
      <div class="muted">Obědová okna s koncem předchozího zápasu, dalším zápasem, odstupem oběd → zápas a sloupcem Hráči + Trenéři (např. 12 + 3) podle objednávek v okamžiku stažení – k vyvěšení v šatnách.</div>
      <button class="btn" id="ob-print" style="margin-top:10px">Stáhnout A4 PDF s objednávkami</button></section>
    <section class="card"><h2>Leták s QR kódem</h2>
      <div class="muted">Leták na dveře kabin a do chodeb – QR kód s logem na www.vlasimskypohar.cz. Vytvoří se vždy znovu při kliknutí: datum turnaje, název a popis toho, co web právě obsahuje (např. propozice, tipy v okolí, po finále report). Při tisku zvolte skutečnou velikost (100 %).</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn" data-flyer="a5" data-file="letak_A5_qr.pdf">Leták A5 (PDF)</button><button class="btn" data-flyer="2xa4" data-file="letak_2xA5_na_A4.pdf">2× A5 na A4 se střihem (PDF)</button></div></section>
    <section class="card"><h2>Prezentace pro vyhlášení (PPTX)</h2>
      <div class="muted">PowerPoint na stadionovou obrazovku (5:3, 960×576, černý podklad): úvodní slide, potom od 10. do 1. místa vždy umístění a logo týmu, na konci poděkování. Skládá se při kliknutí z aktuálních výsledků, stáhnout jde až po dohrání všech utkání o umístění. Zkušební verze má vymyšlené pořadí a nápis ZKOUŠKA.</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn" data-vyhl="ostra">Stáhnout pro vyhlášení (PPTX)</button><button class="btn secondary" data-vyhl="test">Zkušební verze</button></div></section>
    <section class="card"><h2>Prezentace sponzorů (PPTX)</h2>
      <div class="muted">Na focení po turnaji: PowerPoint na stadionovou obrazovku (5:3, 960×576, černý podklad), na každém slidu jedno logo v maximální velikosti. Město Vlašim, KD Blaník a Domeček jsou nejdřív společně na jednom slidu, potom každý zvlášť. Za Bauerem je navíc slide Bauer + HC Rytíři Vlašim + logo turnaje. Skládá se při kliknutí z aktuálních sponzorů a jejich pořadí v záložce <a href="#" data-tab="sponzori">Sponzoři</a> (teď ${(M.sponsors || []).length}).</div>
      <button class="btn" id="sp-pptx" style="margin-top:10px"${(M.sponsors || []).length ? '' : ' disabled'}>Stáhnout prezentaci (PPTX)</button></section>
    <section class="card"><h2>Loga na dveře kabin (PDF)</h2>
      <div class="muted">9 stránek A4 na výšku, na každé logo jednoho týmu. Vlašim A a B mají společnou kabinu, proto jen jednou.</div>
      <div style="margin-top:12px"><b>S modrým pozadím</b> <span class="muted">– tiskni „přizpůsobit stránce“ nebo bez okrajů</span></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px"><a class="btn" href="loga-na-kabiny-pozadi.pdf" download="Loga_na_dvere_kabin_s_pozadim.pdf">Stáhnout PDF</a><a class="btn secondary" href="loga-na-kabiny-pozadi.pdf" target="_blank" rel="noopener">Náhled</a></div>
      <div style="margin-top:12px"><b>Na bílém</b> <span class="muted">– největší loga, menší spotřeba barvy, tiskni 100 %</span></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px"><a class="btn" href="loga-na-kabiny.pdf" download="Loga_na_dvere_kabin.pdf">Stáhnout PDF</a><a class="btn secondary" href="loga-na-kabiny.pdf" target="_blank" rel="noopener">Náhled</a></div></section>
    <section class="card"><h2>Cesta na hřiště a střelnici</h2>
      <div class="muted">Plánek A4 na šířku k vyvěšení u kabin: kudy z kabin na venkovní hřiště a hokejovou střelnici.</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><a class="btn" href="cesta-na-hriste.pdf" download="Cesta_na_hriste_Vlasim.pdf">Stáhnout PDF</a><a class="btn secondary" href="cesta-na-hriste.pdf" target="_blank" rel="noopener">Náhled</a></div></section>`;
  app.querySelectorAll('[data-vyhl]').forEach((b) => {
    b.onclick = async () => {
      const label = b.textContent, test = b.dataset.vyhl === 'test'; b.disabled = true; b.textContent = 'Vytvářím…';
      try {
        await loadModel(ctx);   // čerstvé výsledky
        const [{ awardsPptx }, { download }] = await Promise.all([import('./vyhlaseni-pptx.js'), import('./rozpis-export.js')]);
        const r = await awardsPptx(M, ctx.api(), test);
        download(r.blob, test ? 'ZKOUSKA_vyhlaseni.pptx' : 'Vyhlaseni_O_putovni_pohar_2026.pptx');
        b.textContent = `Staženo ✓ (slidů: ${r.slides})`; setTimeout(() => { b.textContent = label; }, 3500);
      } catch (err) { b.textContent = label; if (!err.silent) alert(err.message); }
      b.disabled = false;
    };
  });
  app.querySelector('#sp-pptx').onclick = async (e) => {
    const b = e.currentTarget, label = b.textContent; b.disabled = true; b.textContent = 'Vytvářím…';
    try {
      await loadModel(ctx);   // čerstvý seznam sponzorů
      const [{ sponsorsPptx }, { download }] = await Promise.all([import('./sponzori-pptx.js'), import('./rozpis-export.js')]);
      const r = await sponsorsPptx(M.sponsors, ctx.api());
      download(r.blob, 'Sponzori_O_putovni_pohar_2026.pptx');
      b.textContent = `Staženo ✓ (slidů: ${r.slides})`; setTimeout(() => { b.textContent = label; }, 3500);
    } catch (err) { b.textContent = label; if (!err.silent) alert(err.message); }
    b.disabled = false;
  };
  app.querySelectorAll('[data-flyer]').forEach((b) => {
    b.onclick = async () => {
      const label = b.textContent; b.disabled = true; b.textContent = 'Vytvářím…';
      try { await ctx.download(`/api/admin/letak?format=${b.dataset.flyer}`, b.dataset.file); b.textContent = 'Staženo ✓'; setTimeout(() => { b.textContent = label; }, 2500); }
      catch (err) { b.textContent = label; if (!err.silent) alert(err.message); }
      b.disabled = false;
    };
  });
  app.querySelectorAll('[data-print]').forEach((b) => {
    b.onclick = async () => {
      const label = b.textContent;
      b.disabled = true; b.textContent = 'Vytvářím…';
      try { await ctx.download(`/api/admin/rucni-zapis?list=${encodeURIComponent(b.dataset.print)}`, b.dataset.file); b.textContent = 'Staženo ✓'; setTimeout(() => { b.textContent = label; }, 2500); }
      catch (err) { b.textContent = label; if (!err.silent) alert(err.message); }
      b.disabled = false;
    };
  });
  const rz = async (kind, btn, what = 'rozpis') => {
    const label = btn.textContent; btn.disabled = true; btn.textContent = 'Vytvářím…';
    try {
      const { scheduleFiles, download } = await import('./rozpis-export.js');
      const f = await scheduleFiles(M, '', what);
      const name = what === 'obedy' ? 'obedy-casova-okna-o-putovni-pohar-2026' : 'rozpis-o-putovni-pohar-2026';
      if (kind === 'jpg') download(f.jpg, `${name}.jpg`);
      else if (kind === 'pdf') download(f.pdf, `${name}.pdf`);
      else { const img = new Image(); img.src = URL.createObjectURL(f.jpg); img.alt = 'Náhled'; img.style.cssText = 'width:100%;border:1px solid var(--line);border-radius:8px'; const p = document.getElementById(what === 'obedy' ? 'ob-prev' : 'rz-prev'); p.innerHTML = ''; p.append(img); }
    } catch (e) { alert('Rozpis se nepodařilo vytvořit: ' + e.message); }
    btn.disabled = false; btn.textContent = label;
  };
  document.getElementById('rz-jpg').onclick = (e) => rz('jpg', e.target);
  document.getElementById('rz-pdf').onclick = (e) => rz('pdf', e.target);
  document.getElementById('rz-show').onclick = (e) => rz('show', e.target);
  document.getElementById('ob-jpg').onclick = (e) => rz('jpg', e.target, 'obedy');
  document.getElementById('ob-pdf').onclick = (e) => rz('pdf', e.target, 'obedy');
  document.getElementById('ob-show').onclick = (e) => rz('show', e.target, 'obedy');
  document.getElementById('ob-print').onclick = async (e) => {
    const b = e.target, label = b.textContent; b.disabled = true; b.textContent = 'Vytvářím…';
    try { await ctx.download('/api/admin/rucni-zapis?list=obedy', 'obedova_okna_s_objednavkami_A4.pdf'); b.textContent = 'Staženo ✓'; setTimeout(() => { b.textContent = label; }, 2500); }
    catch (err) { b.textContent = label; if (!err.silent) alert(err.message); }
    b.disabled = false;
  };
}

// ---------- Sponzoři ----------
// Verze loga pro LED obrazovku: odstraní bílé pozadí (od okrajů) a ztlumí bílou/velmi světlé barvy.
function loadImg(src) {
  return new Promise((ok, bad) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => bad(new Error('Obrázek se nepodařilo načíst.')); i.src = src; });
}
export function ledCanvas(img, { removeBg = true, dim = true, lift = true } = {}) {
  const k = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h), p = d.data;
  if (removeBg) {
    const light = (i) => p[i + 3] < 30 || (Math.min(p[i], p[i + 1], p[i + 2]) >= 222 && Math.max(p[i], p[i + 1], p[i + 2]) - Math.min(p[i], p[i + 1], p[i + 2]) <= 28);
    const seen = new Uint8Array(w * h), stack = [];
    const push = (x, y) => { const n = y * w + x; if (!seen[n] && light(n * 4)) { seen[n] = 1; stack.push(n); } };
    for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
    for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
    while (stack.length) {
      const n = stack.pop(), x = n % w, y = (n - x) / w;
      p[n * 4 + 3] = 0;
      if (x > 0) push(x - 1, y); if (x < w - 1) push(x + 1, y); if (y > 0) push(x, y - 1); if (y < h - 1) push(x, y + 1);
    }
    // změkčení světlého lemu kolem odstraněného pozadí
    for (let n = 0; n < w * h; n++) {
      if (seen[n]) continue;
      const x = n % w, y = (n - x) / w;
      const edge = (x > 0 && seen[n - 1]) || (x < w - 1 && seen[n + 1]) || (y > 0 && seen[n - w]) || (y < h - 1 && seen[n + w]);
      if (edge) { const i = n * 4, m = Math.min(p[i], p[i + 1], p[i + 2]); if (m > 180) p[i + 3] = Math.round(p[i + 3] * (255 - m) / 75); }
    }
  }
  let vis = 0, bright = 0;
  for (let i = 0; i < p.length; i += 4) {
    if (p[i + 3] < 30) continue;
    if (lift) { const L = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]; if (L < 100) { const add = (100 - L) * 0.9; for (let j = 0; j < 3; j++) p[i + j] = Math.min(255, Math.round(p[i + j] + add)); } }
    if (dim) for (let j = 0; j < 3; j++) if (p[i + j] > 160) p[i + j] = Math.round(160 + (p[i + j] - 160) * 0.45);
    vis++; if (Math.min(p[i], p[i + 1], p[i + 2]) > 190) bright++;
  }
  g.putImageData(d, 0, 0);
  return { canvas: c, brightShare: vis ? bright / vis : 0, coverage: vis / (w * h) };
}
const canvasPng = (c) => new Promise((ok) => c.toBlob((b) => ok(b), 'image/png'));

export async function renderSponsors(app, ctx, head) {
  const { esc } = ctx;
  app.innerHTML = `${ctx.tabs()}<div class="card">Načítání…</div>`;
  try { await loadModel(ctx); } catch (e) { if (!e.silent) app.innerHTML = `${ctx.head()}<div class="banner err">${esc(e.message)}</div>`; return; }
  const list = M.sponsors || [];
  const api = ctx.api();
  const form = (sp) => `<form class="spform" data-id="${sp ? sp.id : ''}">
      <label>Název sponzora</label><input name="name" required maxlength="120" value="${esc(sp?.name || '')}">
      <label>Web (nepovinné)</label><input name="url" inputmode="url" placeholder="www.firma.cz" value="${esc(sp?.url || '')}">
      <label>${sp ? 'Nové logo (nepovinné)' : 'Logo'} – PNG, JPG nebo WebP, ideálně PNG s průhledným pozadím, max. 3 MB</label>
      <input name="logo" type="file" accept="image/png,image/jpeg,image/webp" class="fileinp" id="logo-${sp ? sp.id : 'new'}">
      <label for="logo-${sp ? sp.id : 'new'}" class="btn secondary block filebtn">Vybrat obrázek loga</label>
      <div class="muted" style="margin-top:8px"><b>Verze pro stadionovou LED obrazovku</b> – bílá na obrazovce oslňuje, proto se z loga automaticky odstraní bílé pozadí, ztlumí bílá a zesvětlí tmavé barvy. Výsledek vidíš v náhledu „Obrazovka“.</div>
      <label style="display:flex;gap:8px;align-items:center;font-weight:400"><input type="checkbox" name="bg" checked style="width:auto"> Odstranit bílé pozadí</label>
      <label style="display:flex;gap:8px;align-items:center;font-weight:400"><input type="checkbox" name="dim" checked style="width:auto"> Ztlumit bílou a světlé barvy</label>
      <label style="display:flex;gap:8px;align-items:center;font-weight:400"><input type="checkbox" name="lift" checked style="width:auto"> Zesvětlit tmavé barvy (aby byly vidět na černé)</label>
      <div class="sp-prev" style="display:flex;gap:8px;margin-top:8px"><div style="flex:1;background:#fff;border:1px solid var(--line);border-radius:8px;padding:8px;text-align:center"><div class="muted">Web</div><img class="pw" style="max-width:100%;max-height:110px" alt=""></div>
        <div style="flex:1;background:#000;border-radius:8px;padding:8px;text-align:center"><div class="muted" style="color:#9fb3c8">Obrazovka</div><canvas class="pl" style="max-width:100%;max-height:110px"></canvas></div></div>
      <div class="sp-warn muted" style="margin-top:4px"></div>
      <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn" type="submit">${sp ? 'Uložit' : 'Přidat sponzora'}</button>${sp ? '<button class="btn secondary" type="button" data-cancel>Zrušit</button>' : ''}</div>
    </form>`;
  app.innerHTML = `${ctx.head()}<section class="card"><h2>Sponzoři</h2>
    <p class="muted">Loga se zobrazí na webu v záložce Sponzoři (ta se objeví, jakmile přidáš prvního sponzora) a na stadionové obrazovce jako snímky „Děkujeme sponzorům“ (max. 4 loga na snímek, co největší) v rotaci při úpravě ledu a přestávce (délku nastavíš v záložce Rozpis).</p>
    ${list.length ? list.map((sp, i) => `<div class="sprow" data-id="${sp.id}" style="display:flex;gap:10px;align-items:center;padding:10px 0;border-top:1px solid var(--line);flex-wrap:wrap">
        <img src="${esc(api + sp.logo)}" alt="" style="width:84px;height:48px;object-fit:contain;background:#fff;border:1px solid var(--line);border-radius:6px">
        <img src="${esc(api + sp.stadiumLogo)}" alt="" style="width:84px;height:48px;object-fit:contain;background:#000;border-radius:6px">
        <div style="flex:1;min-width:140px"><b>${esc(sp.name)}</b>${sp.url ? `<div class="muted">${esc(sp.url)}</div>` : ''}${sp.led ? '' : '<div class="muted" style="color:#b45309">obrazovka: původní logo</div>'}</div>
        <div style="display:flex;gap:6px"><button class="btn secondary" data-mv="-1" ${i ? '' : 'disabled'} aria-label="Nahoru">↑</button><button class="btn secondary" data-mv="1" ${i < list.length - 1 ? '' : 'disabled'} aria-label="Dolů">↓</button>
          <button class="btn secondary" data-ed>Upravit</button><button class="btn secondary" data-del>Odebrat</button></div>
        <div class="sped" style="flex-basis:100%"></div></div>`).join('') : '<p><span class="pill no">zatím žádní sponzoři</span></p>'}
    </section>
    <section class="card"><h2>Přidat sponzora</h2>${form(null)}</section>`;

  const wire = (f, sp) => {
    let img = null;
    const pw = f.querySelector('.pw'), pl = f.querySelector('.pl'), warn = f.querySelector('.sp-warn');
    const redraw = () => {
      if (!img) return;
      const r = ledCanvas(img, { removeBg: f.elements.bg.checked, dim: f.elements.dim.checked, lift: f.elements.lift.checked });
      pl.width = r.canvas.width; pl.height = r.canvas.height; pl.getContext('2d').drawImage(r.canvas, 0, 0);
      warn.textContent = r.coverage > 0.85 && f.elements.bg.checked ? 'Pozadí loga se nepodařilo odstranit (není bílé nebo logo sahá až k okraji). Zkus logo s průhledným pozadím.'
        : r.brightShare > 0.35 ? 'Logo je i po úpravě hodně světlé – na obrazovce může oslňovat.' : '';
    };
    const setImg = async (src) => { try { img = await loadImg(src); pw.src = src; redraw(); } catch (e) { warn.textContent = e.message; } };
    if (sp) setImg(api + sp.logo + '&cors=1');
    f.elements.logo.onchange = () => { const file = f.elements.logo.files[0]; if (file) setImg(URL.createObjectURL(file)); };
    f.elements.bg.onchange = redraw; f.elements.dim.onchange = redraw; f.elements.lift.onchange = redraw;
    const cancel = f.querySelector('[data-cancel]'); if (cancel) cancel.onclick = () => renderSponsors(app, ctx, head);
    f.onsubmit = async (e) => {
      e.preventDefault();
      const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
      try {
        const file = f.elements.logo.files[0];
        if (!sp && !file) throw new Error('Vyber obrázek loga.');
        if (file && file.size > 3 * 1024 * 1024) throw new Error('Logo je větší než 3 MB.');
        let id = sp?.id;
        const enc = (v) => encodeURIComponent(v.trim());
        if (!sp) id = (await ctx.call('POST', '/api/admin/sponsors', file, { 'X-Name': enc(f.elements.name.value), 'X-Url': enc(f.elements.url.value) })).id;
        else {
          await ctx.call('PUT', `/api/admin/sponsors/${id}`, { name: f.elements.name.value, url: f.elements.url.value });
          if (file) await ctx.call('PUT', `/api/admin/sponsors/${id}/logo`, file);
        }
        if (img) {
          const r = ledCanvas(img, { removeBg: f.elements.bg.checked, dim: f.elements.dim.checked, lift: f.elements.lift.checked });
          const png = await canvasPng(r.canvas);
          await ctx.call('PUT', `/api/admin/sponsors/${id}/stadium-logo`, new Blob([png], { type: 'image/png' }));
        }
        M = null; ctx.flash('ok', sp ? 'Sponzor uložen.' : 'Sponzor přidán.');
      } catch (err) { if (err.silent) return; ctx.flash('err', err.message); }
      M = null; renderSponsors(app, ctx, head);
    };
  };
  wire(app.querySelector('.spform[data-id=""]'), null);
  app.querySelectorAll('.sprow').forEach((row) => {
    const sp = list.find((x) => String(x.id) === row.dataset.id);
    row.querySelector('[data-ed]').onclick = () => { const box = row.querySelector('.sped'); if (box.innerHTML) { box.innerHTML = ''; return; } box.innerHTML = form(sp); wire(box.querySelector('form'), sp); };
    row.querySelector('[data-del]').onclick = async () => {
      if (!confirm(`Odebrat sponzora „${sp.name}“ z webu i z obrazovky?`)) return;
      try { await ctx.call('DELETE', `/api/admin/sponsors/${sp.id}`); ctx.flash('ok', 'Sponzor odebrán.'); } catch (err) { if (err.silent) return; ctx.flash('err', err.message); }
      M = null; renderSponsors(app, ctx, head);
    };
    row.querySelectorAll('[data-mv]').forEach((b) => { b.onclick = async () => {
      try { await ctx.call('POST', `/api/admin/sponsors/${sp.id}/move`, { dir: Number(b.dataset.mv) }); } catch (err) { if (err.silent) return; ctx.flash('err', err.message); }
      M = null; renderSponsors(app, ctx, head);
    }; });
  });
}

// ---------- Návštěvnost ----------
let statDay = null;   // null = celkem
export async function renderStats(app, ctx, head) {
  const { esc } = ctx;
  app.innerHTML = `${ctx.tabs()}<div class="card">Načítání…</div>`;
  let R;
  try { R = await ctx.call('GET', `/api/admin/navstevnost${statDay ? `?den=${statDay}` : ''}`); }
  catch (e) { if (!e.silent) app.innerHTML = `${ctx.head()}<div class="banner err">${esc(e.message)}</div>`; return; }
  const nf = (n) => Number(n).toLocaleString('cs-CZ'), dm = (d) => { const [, m, x] = d.split('-'); return `${Number(x)}. ${Number(m)}.`; };
  const sum = (k) => R.days.reduce((a, d) => a + d[k], 0), sel = R.day ? R.days.find((d) => d.day === R.day) || { visits: 0, views: 0, peak: 0, polls: 0 } : null;
  const top = sel || { visits: sum('visits'), views: sum('views'), peak: Math.max(0, ...R.days.map((d) => d.peak)) };
  const today = R.days.find((d) => d.day === R.today) || { polls: 0 };
  const tile = (n, l) => `<div class="st-tile"><b>${nf(n)}</b><span>${l}</span></div>`;
  // vodorovné pruhy: hodnota na konci, délka podle největší položky
  const bars = (kind) => { const g = R.groups[kind] || [], max = Math.max(1, ...g.map((x) => x.n)), all = g.reduce((a, x) => a + x.n, 0);
    return g.length ? g.map((x) => `<div class="st-row" title="${esc(x.label)}: ${nf(x.n)} (${Math.round(x.n / all * 100)} %)"><span>${esc(x.label)}</span><i><u style="width:${Math.max(1, x.n / max * 100)}%"></u></i><b>${nf(x.n)}</b></div>`).join('') : '<p class="muted">Zatím bez dat.</p>'; };
  // sloupce: popisek jen u největšího, ostatní po najetí / klepnutí a v tabulce
  const cols = (list, every) => { const max = Math.max(1, ...list.map((x) => x.n)), pk = list.findIndex((x) => x.n === max);
    return `<div class="st-cols">${list.map((x, i) => `<div class="st-col${x.day ? ' pick' : ''}" ${x.day ? `data-day="${x.day}" role="button" tabindex="0"` : ''} title="${esc(x.tip)}"><em>${i === pk ? nf(x.n) : ''}</em><u style="height:${x.n / max * 100}%"></u><small>${i % every === 0 ? esc(x.l) : ''}</small></div>`).join('')}</div>`; };
  const last = R.days.slice(-21), card = (t, b, note = '') => `<section class="card"><h2>${t}</h2>${note ? `<div class="muted">${note}</div>` : ''}${b}</section>`;
  app.innerHTML = `${ctx.head()}<style>
    .st-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin-top:10px}.st-tile{background:var(--bg);border-radius:10px;padding:10px 12px}.st-tile b{display:block;font-size:26px;line-height:1.15}.st-tile span{color:var(--muted);font-size:13px}
    .st-row{display:grid;grid-template-columns:minmax(96px,36%) 1fr auto;gap:10px;align-items:center;padding:5px 0;font-size:14px}.st-row i{height:14px}.st-row u{display:block;height:100%;background:var(--blue);border-radius:0 4px 4px 0}.st-row b{min-width:34px;text-align:right;font-variant-numeric:tabular-nums}
    .st-cols{display:flex;align-items:stretch;gap:2px;height:170px;margin-top:12px}.st-col{flex:1;min-width:0;display:grid;grid-template-rows:18px 1fr 20px;justify-items:center;align-items:end}.st-col em{font:600 12px system-ui;color:var(--ink);white-space:nowrap}.st-col u{width:100%;max-width:24px;background:var(--blue);border-radius:4px 4px 0 0;align-self:end}.st-col small{font-size:11px;color:var(--muted);white-space:nowrap;border-top:1px solid var(--line);width:100%;text-align:center;padding-top:2px;height:20px}.st-col.pick{cursor:pointer}.st-col:hover u{background:var(--navy)}
    .st-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:12px}.st-grid .card{margin:0}</style>
    <section class="card"><h2>Návštěvnost</h2>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px 0"><select id="st-day" style="width:auto" aria-label="Období"><option value="">Celkem od začátku měření</option>${[...R.days].reverse().map((d) => `<option value="${d.day}"${d.day === R.day ? ' selected' : ''}>${dm(d.day)}${d.day === R.today ? ' (dnes)' : ''}</option>`).join('')}</select><button class="btn small secondary" id="st-re">Obnovit</button></div>
      <div class="st-tiles">${tile(top.visits, 'návštěv')}${tile(top.views, 'zobrazených stránek')}${tile(top.peak, 'nejvíc lidí najednou (odhad)')}${tile(R.online, 'má web otevřený teď (odhad)')}</div>
      <p class="muted" style="margin-bottom:0">Návštěva = otevření webu nebo návrat po víc než 30 minutách. Stejný člověk se při dalším otevření počítá znovu, web totiž návštěvníky nerozlišuje. Kdo má v prohlížeči zapnuté „nesledovat“, v počtech není.</p></section>
    ${last.length ? card('Návštěvy po dnech', cols(last.map((d) => ({ n: d.visits, l: dm(d.day), day: d.day, tip: `${dm(d.day)}: návštěv ${nf(d.visits)}, stránek ${nf(d.views)}, nejvíc najednou ${nf(d.peak)}` })), Math.ceil(last.length / 7)), 'Klepnutím na den se zobrazí jeho podrobnosti.') : ''}
    ${card(`Návštěvy po hodinách${R.day ? ` · ${dm(R.day)}` : ''}`, cols(R.hours.map((n, h) => ({ n, l: `${h}`, tip: `${h}:00–${h}:59: ${nf(n)}` })), 3))}
    <div class="st-grid">${card('Nejnavštěvovanější stránky', bars('stranka'))}${card('Zařízení', bars('zarizeni'), 'iPad se v Safari hlásí jako Mac, proto jsou spolu.')}${card('Systém', bars('system'))}${card('Prohlížeč', bars('prohlizec'))}${card('Kliknutí na sponzory', bars('sponzor'), 'Kolikrát se otevřel web sponzora ze záložky Sponzoři.')}${card('Další kliknutí', bars('klik'))}${card('Odkud přišli', bars('zdroj'), 'QR kód se pozná jen u letáků stažených po 23. 12. 2026.')}</div>
    <section class="card" style="margin-top:12px"><h2>Vytížení serveru</h2><div class="muted">Dotazů na výsledky dnes: <b>${nf(today.polls)}</b>. Každý otevřený web se ptá každých 5 sekund. V placeném tarifu Cloudflare je v ceně 10 milionů dotazů za měsíc, denní strop nemá.</div>
      <details style="margin-top:10px"><summary>Tabulka po dnech</summary><div class="tablewrap"><table><thead><tr><th>Den</th><th>Návštěvy</th><th>Stránky</th><th>Najednou</th><th>Dotazy</th></tr></thead><tbody>${[...R.days].reverse().map((d) => `<tr><td>${dm(d.day)}</td><td>${nf(d.visits)}</td><td>${nf(d.views)}</td><td>${nf(d.peak)}</td><td>${nf(d.polls)}</td></tr>`).join('')}</tbody></table></div></details></section>`;
  const go = (d) => { statDay = d || null; renderStats(app, ctx, head); };
  app.querySelector('#st-day').onchange = (e) => go(e.target.value);
  app.querySelector('#st-re').onclick = () => go(statDay);
  app.querySelectorAll('[data-day]').forEach((c) => { c.onclick = () => go(c.dataset.day); c.onkeydown = (e) => { if (e.key === 'Enter') go(c.dataset.day); }; });
}
