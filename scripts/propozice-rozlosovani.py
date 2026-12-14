#!/usr/bin/env python3
"""Úprava PDF propozic: logo Litvínova → HC Rokycany (str. 10) a rozlosování místo „BUDE UPŘESNĚNO“ (str. 11).
Data bere z data/harmonogram.json a data/tymy.json (aktuální rozpis v7).
Použití: python3 scripts/propozice-rozlosovani.py vstup.pdf vystup.pdf"""
import io, json, os, sys
import pymupdf
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC, OUT = sys.argv[1], sys.argv[2]
ANTON = '/usr/share/fonts/truetype/google-fonts/ofl/anton/Anton-Regular.ttf'
MB, MM = '/tmp/propfont/Montserrat-Bold.ttf', '/tmp/propfont/Montserrat-Medium.ttf'
NAVY = (0x18 / 255, 0x29 / 255, 0x42 / 255)
GREY = (0.35, 0.40, 0.48)
LIGHT = (0.93, 0.95, 0.98)

teams = {t['code']: t for t in json.load(open(os.path.join(ROOT, 'data/tymy.json')))}
blocks = json.load(open(os.path.join(ROOT, 'data/harmonogram.json')))
SHORT = {'VLA': 'Vlašim A', 'VLB': 'Vlašim B', 'BEN': 'Benešov', 'CEB': 'Č. Budějovice', 'MBL': 'Ml. Boleslav',
         'SVE': 'Světlá n. S.', 'SLA': 'Slavia Praha', 'KOB': 'Kobra Praha', 'PLZ': 'Plzeň', 'ROK': 'Rokycany'}
hm = lambda s: s.lstrip('0') if s[0] == '0' else s

doc = pymupdf.open(SRC)

# ---- str. 10: logo Litvínova (obrázek ve čtverci) → HC Rokycany, doplněno na čtverec s průhledným okrajem
p10 = doc[9]
lit = [i for i in p10.get_image_info(xrefs=True) if abs(i['bbox'][0] - 359.3) < 2 and abs(i['bbox'][1] - 615.6) < 2]
assert len(lit) == 1, 'logo Litvínova nenalezeno'
logo = Image.open(os.path.join(ROOT, 'loga/rokycany-tisk.png')).convert('RGBA')
side = max(logo.size); sq = Image.new('RGBA', (side, side), (255, 255, 255, 0))
sq.paste(logo, ((side - logo.width) // 2, (side - logo.height) // 2), logo)
sq = sq.resize((600, 600), Image.LANCZOS)
buf = io.BytesIO(); sq.save(buf, 'PNG')
p10.replace_image(lit[0]['xref'], stream=buf.getvalue())

# ---- str. 11: odstranit „BUDE UPŘESNĚNO“, doplnit skupiny a rozpis
p = doc[10]
for r in p.search_for('BUDE UPŘESNĚNO'):
    p.add_redact_annot(r)
p.apply_redactions(images=pymupdf.PDF_REDACT_IMAGE_NONE, graphics=pymupdf.PDF_REDACT_LINE_ART_NONE)
for name, path in [('anton', ANTON), ('mb', MB), ('mm', MM)]:
    p.insert_font(fontname=name, fontfile=path)
fA, fB, fM = pymupdf.Font(fontfile=ANTON), pymupdf.Font(fontfile=MB), pymupdf.Font(fontfile=MM)

def text(x, y, s, font, size, color=NAVY, align='l'):
    f = {'anton': fA, 'mb': fB, 'mm': fM}[font]
    w = f.text_length(s, size)
    if align == 'c': x -= w / 2
    elif align == 'r': x -= w
    p.insert_text((x, y), s, fontname=font, fontsize=size, color=color)

W = p.rect.width
# skupiny
groups = {g: sorted([t for t in teams.values() if t['group'] == g], key=lambda t: t['slot']) for g in 'AB'}
top = 250
colw, gap = 220, 24
xs = [W / 2 - gap / 2 - colw, W / 2 + gap / 2]
for (g, T), x in zip(groups.items(), xs):
    rect = pymupdf.Rect(x, top, x + colw, top + 26 + 5 * 22 + 8)
    p.draw_rect(rect, color=NAVY, fill=(1, 1, 1), width=1.6, radius=0.08)
    p.draw_rect(pymupdf.Rect(x, top, x + colw, top + 24), color=NAVY, fill=NAVY, width=0, radius=0.3)
    p.draw_rect(pymupdf.Rect(x, top + 12, x + colw, top + 24), color=NAVY, fill=NAVY, width=0)
    text(x + colw / 2, top + 18, f'SKUPINA {g}', 'anton', 15, (1, 1, 1), 'c')
    y = top + 30
    for t in T:
        lp = os.path.join(ROOT, t['web'])
        p.insert_image(pymupdf.Rect(x + 10, y, x + 28, y + 18), filename=lp, keep_proportion=True)
        text(x + 36, y + 13, t['name'], 'mb', 9.2)
        y += 22
top = top + 26 + 5 * 22 + 8 + 34

# rozpis zápasů
text(W / 2, top + 4, 'ROZPIS ZÁPASŮ', 'anton', 22, align='c')
top += 14
tx, tw = 70, W - 140
cols = [tx, tx + 70, tx + 70 + (tw - 70) / 2]
hdr = pymupdf.Rect(tx, top, tx + tw, top + 18)
p.draw_rect(hdr, color=NAVY, fill=NAVY, width=0)
text(cols[0] + 8, top + 12.5, 'ČAS', 'mb', 8.5, (1, 1, 1))
text(cols[1] + 8, top + 12.5, 'PLOCHA A', 'mb', 8.5, (1, 1, 1))
text(cols[2] + 8, top + 12.5, 'PLOCHA B', 'mb', 8.5, (1, 1, 1))
y = top + 18
row = 0
PLACE = {1: 'Finále', 3: 'o 3. místo', 5: 'o 5. místo', 7: 'o 7. místo', 9: 'o 9. místo'}
for b in blocks:
    t = f"{hm(b['start'])}–{hm(b['end'])}"
    if not b['games']:
        h = 12
        r = pymupdf.Rect(tx, y, tx + tw, y + h)
        p.draw_rect(r, color=None, fill=LIGHT, width=0)
        text(cols[0] + 8, y + 8.8, t, 'mm', 7.3, GREY)
        label = b['title'][0].lower() + b['title'][1:]
        if 'Vyhlášení' in b['title']: label = 'Vyhlášení výsledků a předání cen'
        text(cols[1] + 8, y + 8.8, label, 'mm', 7.3, GREY)
        y += h
        continue
    h = 16.5
    p.draw_rect(pymupdf.Rect(tx, y, tx + tw, y + h), color=None, fill=(0.975, 0.98, 0.99) if row % 2 else (1, 1, 1), width=0)
    row += 1
    text(cols[0] + 8, y + 11.8, t, 'mb', 8.6)
    for g in b['games']:
        cx = cols[1] if g['rink'] == 'A' else cols[2]
        if g['place'] is None:
            s = f"{SHORT[g['home']]} – {SHORT[g['away']]}"
            text(cx + 8, y + 11.8, s, 'mm', 8.6)
        else:
            text(cx + 8, y + 11.8, f"{PLACE[g['place']]}: {g['home']} – {g['away']}", 'mb' if g['place'] == 1 else 'mm', 8.6)
    y += h
p.draw_rect(pymupdf.Rect(tx, top, tx + tw, y), color=NAVY, width=1.2)
for cx in cols[1:]:
    p.draw_line((cx, top + 18), (cx, y), color=(0.8, 0.84, 0.9), width=0.5)
text(W / 2, y + 13, 'Časy se mohou v den turnaje mírně posunout – aktuální rozpis na www.vlasimskypohar.cz', 'mm', 7.5, GREY, 'c')
print('konec tabulky y =', round(y), '(paticka ~785)')
doc.save(OUT, garbage=3, deflate=True)
