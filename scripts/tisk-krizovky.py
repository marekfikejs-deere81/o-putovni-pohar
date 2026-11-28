#!/usr/bin/env python3
"""Tiskové formuláře pro ruční zápis: křížové tabulky A/B a utkání o umístění.
Použití: python3 scripts/tisk-krizovky.py [výstupní_složka]
Data bere z data/harmonogram.json a data/tymy.json."""
import json, os, sys
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor, white, black

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'dist', 'tisk')
os.makedirs(OUT, exist_ok=True)
pdfmetrics.registerFont(TTFont('D', os.path.join(ROOT, 'dist/fonts/DejaVuSans.ttf')))
pdfmetrics.registerFont(TTFont('DB', os.path.join(ROOT, 'dist/fonts/DejaVuSans-Bold.ttf')))

NAVY, BLUE, GREY, LINE, LIGHT = HexColor('#0b2a55'), HexColor('#1f5fbf'), HexColor('#6b7280'), HexColor('#9aa3b2'), HexColor('#eef2f7')
TITLE = 'Vánoční turnaj 2. tříd O putovní pohár · HC Rytíři Vlašim · 28. 12. 2026'

blocks = json.load(open(os.path.join(ROOT, 'data/harmonogram.json')))
teams = json.load(open(os.path.join(ROOT, 'data/tymy.json')))
by_code = {t['code']: t for t in teams}
groups = {g: sorted([t for t in teams if t['group'] == g], key=lambda t: t['slot']) for g in 'AB'}

# zápas dvojice -> (čas, plocha, pořadí zápasu týmu)
when = {}
for b in blocks:
    for m in b['games']:
        if m['place'] is None:
            when[frozenset((m['home'], m['away']))] = (b['start'], m['rink'])


def logo(c, code, x, y, h):
    p = os.path.join(ROOT, 'loga/web', code + '.png')
    if os.path.exists(p):
        c.drawImage(p, x, y, height=h, width=h, preserveAspectRatio=True, mask='auto', anchor='c')


def score_line(c, x, y, w, label, fs):
    """Řádek poločasu: '1. p.  ___ : ___  [  ] b' – vše v šířce w."""
    L, bw, tail = fs * 1.25, fs * 1.55, fs * 0.65
    c.setFont('D', fs * 0.8); c.setFillColor(GREY)
    c.drawString(x, y, label)
    rem = w - L - bw - tail - fs * 0.4
    colon = fs * 0.9
    sw = (rem - colon) / 2
    lx = x + L
    c.setStrokeColor(LINE); c.setLineWidth(0.6)
    c.line(lx, y - 1, lx + sw, y - 1)
    c.setFont('DB', fs); c.setFillColor(black)
    c.drawCentredString(lx + sw + colon / 2, y, ':')
    c.line(lx + sw + colon, y - 1, lx + rem, y - 1)
    bx = lx + rem + fs * 0.4
    c.setLineWidth(0.8); c.setStrokeColor(BLUE)
    c.rect(bx, y - fs * 0.4, bw, fs * 1.35, stroke=1, fill=0)
    c.setFont('D', fs * 0.7); c.setFillColor(BLUE)
    c.drawString(bx + bw + 2, y, 'b')


def cross_table(c, g, x, top, width, row_h, fs, header_h):
    T = groups[g]
    team_w = width * 0.15
    rest = width - team_w
    tot_w = [rest * 0.095, rest * 0.058, rest * 0.058]  # skóre, body, pořadí
    cell_w = (rest - sum(tot_w)) / len(T)
    # nadpis skupiny
    c.setFillColor(NAVY); c.setFont('DB', fs * 1.5)
    c.drawString(x, top - fs * 1.4, f'Skupina {g}')
    c.setFont('D', fs * 0.75); c.setFillColor(GREY)
    c.drawRightString(x + width, top - fs * 1.4,
                      'Skóre i body zapisujte z pohledu týmu v řádku · body za poločas: výhra 2 · remíza 1 · prohra 0')
    y0 = top - fs * 2.2
    # hlavička
    c.setFillColor(NAVY)
    c.rect(x, y0 - header_h, width, header_h, stroke=0, fill=1)
    c.setFillColor(white); c.setFont('DB', fs * 0.85)
    c.drawString(x + 4, y0 - header_h / 2 - fs * 0.3, 'Tým')
    cx = x + team_w
    for t in T:
        c.setFillColor(white); c.setFont('DB', fs * 0.78)
        l1, l2 = t['lines']
        c.drawCentredString(cx + cell_w / 2, y0 - header_h / 2 + fs * 0.15, l1)
        c.drawCentredString(cx + cell_w / 2, y0 - header_h / 2 - fs * 0.85, l2)
        cx += cell_w
    labels = ['Skóre\ncelkem', 'Body\ncelkem', 'Pořadí']
    for lab, w in zip(labels, tot_w):
        c.setFillColor(BLUE if lab != 'Pořadí' else HexColor('#c2410c'))
        c.rect(cx, y0 - header_h, w, header_h, stroke=0, fill=1)
        parts = lab.split('\n')
        hf = fs * 0.75
        while max(pdfmetrics.stringWidth(p, 'DB', hf) for p in parts) > w - 4:
            hf -= 0.2
        c.setFillColor(white); c.setFont('DB', hf)
        for i, p in enumerate(parts):
            c.drawCentredString(cx + w / 2, y0 - header_h / 2 + (len(parts) / 2 - i - 0.8) * fs * 0.9, p)
        cx += w
    # řádky
    y = y0 - header_h
    for i, t in enumerate(T):
        yb = y - row_h
        if i % 2:
            c.setFillColor(HexColor('#f7f9fc')); c.rect(x, yb, width, row_h, stroke=0, fill=1)
        lh = min(row_h * 0.55, team_w * 0.3)
        logo(c, t['code'], x + 3, yb + (row_h - lh) / 2, lh)
        tx = x + lh + 7
        nf = fs * 0.95
        while max(pdfmetrics.stringWidth(l, 'DB', nf) for l in t['lines']) > team_w - lh - 10:
            nf -= 0.2
        c.setFillColor(black); c.setFont('DB', nf)
        c.drawString(tx, yb + row_h / 2 + fs * 0.15, t['lines'][0])
        c.drawString(tx, yb + row_h / 2 - fs * 0.95, t['lines'][1])
        c.setFont('D', fs * 0.65); c.setFillColor(GREY)
        c.drawString(tx, yb + 3, f'{g}{t["slot"]}')
        cx = x + team_w
        for o in T:
            if o is t:
                c.setFillColor(HexColor('#d5dbe5')); c.rect(cx, yb, cell_w, row_h, stroke=0, fill=1)
                c.setStrokeColor(HexColor('#b8c0cc')); c.setLineWidth(0.6)
                c.line(cx, yb, cx + cell_w, yb + row_h)
            else:
                st, rk = when[frozenset((t['code'], o['code']))]
                c.setFont('D', fs * 0.62); c.setFillColor(GREY)
                c.drawString(cx + 3, yb + row_h - fs * 0.8, f'{st} · plocha {rk}')
                inner = cx + 4
                gap = (row_h - fs * 1.1) / 2.6
                score_line(c, inner, yb + row_h - fs * 1.1 - gap * 0.95, cell_w - 8, '1.', fs)
                score_line(c, inner, yb + row_h - fs * 1.1 - gap * 1.95, cell_w - 8, '2.', fs)
            cx += cell_w
        # celkem skóre
        w = tot_w[0]
        c.setStrokeColor(LINE); c.setLineWidth(0.6)
        my = yb + row_h * 0.42
        c.line(cx + w * 0.1, my, cx + w * 0.43, my)
        c.setFont('DB', fs * 1.1); c.setFillColor(black)
        c.drawCentredString(cx + w / 2, my + 1, ':')
        c.line(cx + w * 0.57, my, cx + w * 0.9, my)
        cx += w
        for k, w in enumerate(tot_w[1:]):
            s = min(w * 0.72, row_h * 0.62)
            c.setLineWidth(1.2); c.setStrokeColor(BLUE if k == 0 else HexColor('#c2410c'))
            c.roundRect(cx + (w - s) / 2, yb + (row_h - s) / 2, s, s, 3, stroke=1, fill=0)
            cx += w
        y = yb
    # mřížka
    c.setStrokeColor(HexColor('#5b6b82')); c.setLineWidth(0.8)
    c.rect(x, y, width, y0 - y, stroke=1, fill=0)
    c.setLineWidth(0.5); c.setStrokeColor(HexColor('#8b97a8'))
    yy = y0 - header_h
    for i in range(len(T)):
        c.line(x, yy, x + width, yy); yy -= row_h
    xs = [x + team_w + cell_w * k for k in range(len(T) + 1)]
    acc = xs[-1]
    for w in tot_w[:-1]:
        acc += w; xs.append(acc)
    for xv in xs:
        c.line(xv, y, xv, y0 - header_h)
    c.setLineWidth(1.4); c.setStrokeColor(NAVY)
    c.line(xs[len(T)], y, xs[len(T)], y0)
    return y


def footer(c, W, note):
    c.setFont('D', 7); c.setFillColor(GREY)
    c.drawString(12 * mm, 7 * mm, note)
    c.drawRightString(W - 12 * mm, 7 * mm, 'www.vlasimskypohar.cz')


def header(c, W, H, title, sub=None):
    c.setFillColor(NAVY); c.setFont('DB', 15)
    c.drawString(12 * mm, H - 15 * mm, title)
    c.setFont('D', 8.5); c.setFillColor(GREY)
    c.drawString(12 * mm, H - 20.5 * mm, sub or TITLE)
    logo(c, 'VLA', W - 26 * mm, H - 23 * mm, 14 * mm)


def mid_note(c, x, y, W):
    c.setFont('D', 7.5); c.setFillColor(GREY)
    c.drawString(x, y, '1., 2. = poločas · rámeček = body. Pořadí: body → vzájemný zápas → rozdíl branek → vstřelené → obdržené → los (3+ týmy: minitabulka).')


# 1) Obě skupiny na jedné A4 na výšku (desky na led)
W, H = A4
c = canvas.Canvas(os.path.join(OUT, '1_krizove_tabulky_A+B_A4.pdf'), pagesize=A4)
c.setTitle('Křížové tabulky A + B')
header(c, W, H, 'Křížové tabulky – zápis na ledě', TITLE + ' · podpis/odsouhlasení trenérů obou týmů')
x, width = 10 * mm, W - 20 * mm
y = cross_table(c, 'A', x, H - 25 * mm, width, 21 * mm, 8.2, 10 * mm)
y = cross_table(c, 'B', x, y - 7 * mm, width, 21 * mm, 8.2, 10 * mm)
mid_note(c, x, y - 4 * mm, W)
footer(c, W, 'Desky – zapsat po odsouhlasení trenéry obou týmů, pak přepsat do aplikace a na stěnu.')
c.showPage(); c.save()

# 2) a 3) Každá skupina samostatně na A4 na šířku (stěna)
LW, LH = landscape(A4)
for g in 'AB':
    c = canvas.Canvas(os.path.join(OUT, f'{2 if g == "A" else 3}_krizova_tabulka_{g}_A4_sirka.pdf'), pagesize=landscape(A4))
    c.setTitle(f'Křížová tabulka – skupina {g}')
    header(c, LW, LH, f'Křížová tabulka – skupina {g}')
    y = cross_table(c, g, 10 * mm, LH - 26 * mm, LW - 20 * mm, 29 * mm, 10.5, 13 * mm)
    mid_note(c, 10 * mm, y - 4 * mm, LW)
    footer(c, LW, f'Skupina {g} · průběžný zápis na stěnu')
    c.showPage(); c.save()

# 4) Utkání o umístění – A4 na výšku
place_games = []
for b in blocks:
    for m in b['games']:
        if m['place'] is not None:
            place_games.append((b, m))
c = canvas.Canvas(os.path.join(OUT, '4_utkani_o_umisteni_A4.pdf'), pagesize=A4)
c.setTitle('Utkání o umístění')
header(c, W, H, 'Utkání o umístění')
x, width = 10 * mm, W - 20 * mm
box_h = 47 * mm
y = H - 27 * mm
for b, m in place_games:
    final = m['place'] == 1
    accent = HexColor('#c2410c') if final else NAVY
    c.setStrokeColor(accent); c.setLineWidth(1.6 if final else 0.9)
    c.roundRect(x, y - box_h, width, box_h, 3, stroke=1, fill=0)
    c.setFillColor(accent); c.roundRect(x, y - 8 * mm, width, 8 * mm, 3, stroke=0, fill=1)
    c.rect(x, y - 8 * mm, width, 3 * mm, stroke=0, fill=1)
    c.setFillColor(white); c.setFont('DB', 11)
    name = 'FINÁLE – o 1. místo' if final else f'o {m["place"]}. místo'
    c.drawString(x + 4 * mm, y - 5.6 * mm, name)
    c.setFont('D', 9)
    c.drawRightString(x + width - 4 * mm, y - 5.6 * mm, f'{b["start"]}–{b["end"]} · plocha {m["rink"]}')
    # týmy
    ty = y - 17 * mm
    tw = 70 * mm
    for k, slot in enumerate((m['home'], m['away'])):
        tx = x + 4 * mm + k * (tw + 16 * mm)
        g, n = slot[1], slot[0]
        c.setFont('D', 8); c.setFillColor(GREY)
        c.drawString(tx, ty + 4.5 * mm, f'{n}. ze skupiny {g}')
        c.setStrokeColor(black); c.setLineWidth(0.7)
        c.line(tx, ty - 1, tx + tw, ty - 1)
    c.setFont('DB', 14); c.setFillColor(accent)
    c.drawCentredString(x + 4 * mm + tw + 8 * mm, ty, '×')
    # vítěz
    vx = x + 4 * mm + 2 * tw + 22 * mm
    c.setFont('D', 8); c.setFillColor(GREY)
    c.drawString(vx, ty + 4.5 * mm, 'Vítěz')
    c.setStrokeColor(accent); c.setLineWidth(1.2)
    c.line(vx, ty - 1, x + width - 4 * mm, ty - 1)
    # výsledky
    ry = y - 30 * mm
    cols = [('1. poločas', True), ('2. poločas', True), ('Celkem', True), ('Nájezdy (při shodě bodů)', False)]
    cw = (width - 8 * mm) / 4
    for k, (lab, pts) in enumerate(cols):
        cx0 = x + 4 * mm + k * cw
        c.setFont('DB' if lab == 'Celkem' else 'D', 8); c.setFillColor(NAVY if lab != 'Celkem' else accent)
        c.drawString(cx0, ry + 4 * mm, lab)
        c.setStrokeColor(LINE); c.setLineWidth(0.6)
        c.line(cx0, ry - 1, cx0 + 11 * mm, ry - 1)
        c.setFont('DB', 11); c.setFillColor(black); c.drawCentredString(cx0 + 13 * mm, ry, ':')
        c.line(cx0 + 15 * mm, ry - 1, cx0 + 26 * mm, ry - 1)
        c.setFont('D', 6.5); c.setFillColor(GREY)
        c.drawString(cx0, ry - 4.5 * mm, 'skóre')
        if pts:
            py = ry - 11 * mm
            c.setStrokeColor(BLUE); c.setLineWidth(0.8)
            c.rect(cx0, py - 1.5 * mm, 9 * mm, 6 * mm)
            c.setFont('DB', 11); c.setFillColor(black); c.drawCentredString(cx0 + 13 * mm, py, ':')
            c.rect(cx0 + 17 * mm, py - 1.5 * mm, 9 * mm, 6 * mm)
            c.setFont('D', 6.5); c.setFillColor(BLUE)
            c.drawString(cx0 + 28 * mm, py, 'body')
    y -= box_h + 5 * mm
c.setFont('D', 7.5); c.setFillColor(GREY)
c.drawString(x, y + 1 * mm, 'Body za poločas: výhra 2 · remíza 1 · prohra 0. Při shodě bodů rozhodují samostatné nájezdy (3 hráči, pak náhlá smrt).')
footer(c, W, 'Stěna – vedle rozpisu skupin. Týmy dopsat po skončení skupin.')
c.showPage(); c.save()
print('\n'.join(sorted(os.listdir(OUT))))
