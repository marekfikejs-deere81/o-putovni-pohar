#!/usr/bin/env python3
"""Leták A5 s QR kódem na www.vlasimskypohar.cz (A5 a 2× A5 na A4).
Jen pro náhled návrhu. V Adminu se leták generuje Workerem (worker/src/printforms.js → generateFlyer)."""
import os, sys, io
import segno
from PIL import Image
from reportlab.lib.pagesizes import A5
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor, white, black, Color
from reportlab.lib.utils import ImageReader

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'dist', 'letak')
os.makedirs(OUT, exist_ok=True)
pdfmetrics.registerFont(TTFont('D', os.path.join(ROOT, 'dist/fonts/DejaVuSans.ttf')))
pdfmetrics.registerFont(TTFont('DB', os.path.join(ROOT, 'dist/fonts/DejaVuSans-Bold.ttf')))

URL = 'https://www.vlasimskypohar.cz'
SHOW = 'www.vlasimskypohar.cz'
NAVY, BLUE, ICE, ORANGE, RED = HexColor('#0b2a55'), HexColor('#1f5fbf'), HexColor('#e8f1fb'), HexColor('#e8590c'), HexColor('#c8102e')
W, H = A5
EVENT = 'Vánoční turnaj 2. tříd O putovní pohár'
WHEN = 'pondělí 28. 12. 2026 · Zimní stadion Vlašim'
ITEMS = [
    ('Výsledky živě', 'skóre zápasů hned po každém poločase'),
    ('Tabulky a pořadí', 'křížové tabulky skupin A a B'),
    ('Rozpis zápasů', 'časy, plochy a utkání o umístění'),
    ('Obědy týmů', 'časová okna v restauraci'),
    ('Pro rodiče', 'živé přenosy, tipy v okolí, fotogalerie'),
]

# logo pro tisk (průhledné PNG s bílým obrysem)
import numpy as np
_logo = Image.open(os.path.join(ROOT, 'loga/rytiri-vlasim-tisk.png')).convert('RGBA')
LOGO = ImageReader(_logo)
LOGO_AR = _logo.width / _logo.height
_ALPHA = np.array(_logo)[:, :, 3] > 20

# Verze 6 (41×41 modulů), korekce H (30 %). Logo 36 % šířky kódu zakryje ~14 % modulů;
# test dekodéry (OpenCV + ZXing, rozmazání, nízké rozlišení) selhává až od ~42 % – rezerva.
qr = segno.make(URL, error='h', version=6)
MATRIX = [list(r) for r in qr.matrix]
LOGO_FRAC = 0.36


def draw_qr(c, x, y, size, dark=black, light=white, logo_frac=LOGO_FRAC, radius=True, quiet=3):
    """QR kód (vektorově) s logem uprostřed; moduly pod logem (+ půl modulu okolo) se vynechají."""
    n = len(MATRIX)
    cell = size / (n + 2 * quiet)
    c.setFillColor(light)
    c.roundRect(x, y, size, size, size * 0.04 if radius else 0, stroke=0, fill=1)
    lw = size * logo_frac
    lh = lw / LOGO_AR
    lx, ly = x + (size - lw) / 2, y + (size - lh) / 2   # levý dolní roh loga
    ah, aw = _ALPHA.shape
    sx, sy = aw / lw, ah / lh
    m = cell * 0.5
    c.setFillColor(dark)
    for r, row in enumerate(MATRIX):
        for k, v in enumerate(row):
            if not v:
                continue
            x0 = x + (k + quiet) * cell
            y1 = y + size - (r + quiet) * cell  # horní hrana modulu
            # oblast modulu rozšířená o půl modulu, v souřadnicích obrázku loga (y dolů)
            ix0, ix1 = int((x0 - m - lx) * sx), int((x0 + cell + m - lx) * sx)
            iy0, iy1 = int((ly + lh - (y1 + m)) * sy), int((ly + lh - (y1 - cell - m)) * sy)
            ix0, iy0 = max(ix0, 0), max(iy0, 0)
            ix1, iy1 = min(ix1, aw), min(iy1, ah)
            if ix1 > ix0 and iy1 > iy0 and _ALPHA[iy0:iy1, ix0:ix1].any():
                continue
            c.rect(x0, y1 - cell, cell * 1.02, cell * 1.02, stroke=0, fill=1)
    c.drawImage(LOGO, lx, ly, lw, lh, mask='auto')


def center(c, s, x, y, font, size, color):
    c.setFont(font, size); c.setFillColor(color); c.drawCentredString(x, y, s)


def fit(s, font, size, maxw):
    while pdfmetrics.stringWidth(s, font, size) > maxw and size > 5:
        size -= 0.2
    return size


# ---------------- Návrh 1: Čistý (bílý, modré pruhy) ----------------
def design1(c):
    c.setFillColor(white); c.rect(0, 0, W, H, stroke=0, fill=1)
    c.setFillColor(NAVY); c.rect(0, H - 34 * mm, W, 34 * mm, stroke=0, fill=1)
    center(c, 'Celý turnaj v mobilu', W / 2, H - 16 * mm, 'DB', 22, white)
    center(c, EVENT, W / 2, H - 23.5 * mm, 'D', 9.5, HexColor('#c9d8ee'))
    center(c, WHEN, W / 2, H - 28.5 * mm, 'D', 8.5, HexColor('#c9d8ee'))
    q = 82 * mm
    qy = H - 34 * mm - 8 * mm - q
    draw_qr(c, (W - q) / 2, qy, q, dark=NAVY)
    center(c, 'Naskenujte fotoaparátem telefonu', W / 2, qy - 6 * mm, 'D', 9, HexColor('#6b7280'))
    center(c, SHOW, W / 2, qy - 14.5 * mm, 'DB', fit(SHOW, 'DB', 20, W - 20 * mm), BLUE)
    # položky
    y = qy - 28 * mm
    c.setStrokeColor(HexColor('#d5dde8')); c.setLineWidth(0.6); c.line(14 * mm, y + 5 * mm, W - 14 * mm, y + 5 * mm)
    for t, d in ITEMS:
        c.setFillColor(BLUE); c.circle(18 * mm, y + 1.2 * mm, 2.2 * mm, stroke=0, fill=1)
        c.setFillColor(white); c.setFont('DB', 7.5); c.drawCentredString(18 * mm, y + 0.1 * mm, '✓')
        c.setFillColor(NAVY); c.setFont('DB', 10); c.drawString(23 * mm, y, t)
        c.setFillColor(HexColor('#4b5563')); c.setFont('D', 8.5)
        c.drawString(23 * mm + pdfmetrics.stringWidth(t, 'DB', 10) + 2 * mm, y, '– ' + d)
        y -= 9 * mm
    c.setFillColor(NAVY); c.rect(0, 0, W, 9 * mm, stroke=0, fill=1)
    center(c, 'HC Rytíři Vlašim · přejeme hodně štěstí všem týmům!', W / 2, 3.3 * mm, 'D', 8, white)


# ---------------- Návrh 2: Tmavý stadion ----------------
def design2(c):
    c.setFillColor(NAVY); c.rect(0, 0, W, H, stroke=0, fill=1)
    # diagonální „ledové“ pruhy
    c.saveState()
    for i, a in enumerate([0.07, 0.05, 0.035]):
        c.setFillColor(Color(1, 1, 1, alpha=a))
        p = c.beginPath(); o = i * 26 * mm
        p.moveTo(-20 * mm + o, 0); p.lineTo(10 * mm + o, 0); p.lineTo(W + 40 * mm + o, H); p.lineTo(W + 10 * mm + o, H); p.close()
        c.drawPath(p, stroke=0, fill=1)
    c.restoreState()
    center(c, 'VÝSLEDKY ŽIVĚ', W / 2, H - 20 * mm, 'DB', 26, white)
    center(c, 'tabulky · rozpis · obědy · info pro rodiče', W / 2, H - 27.5 * mm, 'D', 10, HexColor('#9fc2ee'))
    q = 80 * mm
    card = q + 10 * mm
    cy = H - 36 * mm - card
    c.setFillColor(white); c.roundRect((W - card) / 2, cy, card, card, 5 * mm, stroke=0, fill=1)
    draw_qr(c, (W - q) / 2, cy + 5 * mm, q, dark=NAVY, radius=False)
    # URL v oranžovém štítku přes spodní hranu karty
    fs = 15
    tw = pdfmetrics.stringWidth(SHOW, 'DB', fs) + 12 * mm
    c.setFillColor(ORANGE); c.roundRect((W - tw) / 2, cy - 5 * mm, tw, 10 * mm, 5 * mm, stroke=0, fill=1)
    center(c, SHOW, W / 2, cy - 1.6 * mm, 'DB', fs, white)
    y = cy - 18 * mm
    col_x = [14 * mm, W / 2 + 2 * mm]
    for i, (t, d) in enumerate(ITEMS):
        x = col_x[i % 2] if i < 4 else 14 * mm
        yy = y - (i // 2) * 14.5 * mm
        c.setFillColor(ORANGE); c.rect(x, yy - 6.2 * mm, 1.2 * mm, 8.5 * mm, stroke=0, fill=1)
        c.setFillColor(white); c.setFont('DB', 10); c.drawString(x + 3.5 * mm, yy, t)
        c.setFillColor(HexColor('#b9cde8')); c.setFont('D', 7.5)
        dd = d if i < 4 else d
        c.drawString(x + 3.5 * mm, yy - 4.3 * mm, dd)
    center(c, f'{EVENT} · 28. 12. 2026', W / 2, 7 * mm, 'D', 7.5, HexColor('#9fc2ee'))


# ---------------- Návrh 3: Vánoční ----------------
def flake(c, x, y, r, color, w=0.8):
    import math
    c.setStrokeColor(color); c.setLineWidth(w)
    for k in range(6):
        a = math.pi / 3 * k
        ex, ey = x + r * math.cos(a), y + r * math.sin(a)
        c.line(x, y, ex, ey)
        for s in (0.55,):
            bx, by = x + r * s * math.cos(a), y + r * s * math.sin(a)
            for d in (-0.6, 0.6):
                c.line(bx, by, bx + r * 0.3 * math.cos(a + d), by + r * 0.3 * math.sin(a + d))


def design3(c):
    c.setFillColor(ICE); c.rect(0, 0, W, H, stroke=0, fill=1)
    for (x, y, r) in [(16, 196, 7), (132, 190, 9), (22, 150, 4.5), (128, 22, 6), (18, 18, 5), (70, 203, 3.5)]:
        flake(c, x * mm, y * mm, r * mm, HexColor('#b8d0ea'), 0.9)
    c.setFillColor(RED); c.setFont('DB', 9)
    c.drawCentredString(W / 2, H - 14 * mm, 'VÁNOČNÍ TURNAJ · 28. 12. 2026')
    center(c, 'Naskenuj a sleduj', W / 2, H - 25 * mm, 'DB', 23, NAVY)
    center(c, 'turnaj O putovní pohár', W / 2, H - 33 * mm, 'DB', 15, BLUE)
    q = 78 * mm
    qx, qy = (W - q) / 2, H - 42 * mm - q
    draw_qr(c, qx, qy, q, dark=NAVY)
    # rohové značky skeneru
    c.setStrokeColor(RED); c.setLineWidth(2.2); g = 4 * mm; L = 10 * mm
    for (x0, y0, dx, dy) in [(qx - g, qy - g, 1, 1), (qx + q + g, qy - g, -1, 1), (qx - g, qy + q + g, 1, -1), (qx + q + g, qy + q + g, -1, -1)]:
        c.line(x0, y0, x0 + dx * L, y0); c.line(x0, y0, x0, y0 + dy * L)
    center(c, SHOW, W / 2, qy - 12 * mm, 'DB', fit(SHOW, 'DB', 19, W - 20 * mm), NAVY)
    # bílá karta s obsahem
    top = qy - 18 * mm
    ch = 53 * mm
    c.setFillColor(white); c.roundRect(10 * mm, top - ch, W - 20 * mm, ch, 4 * mm, stroke=0, fill=1)
    c.setFillColor(RED); c.setFont('DB', 9); c.drawString(15 * mm, top - 7 * mm, 'Na webu najdete:')
    y = top - 14 * mm
    for t, d in ITEMS:
        c.setFillColor(RED); c.setFont('DB', 9); c.drawString(15 * mm, y, '❄')
        c.setFillColor(NAVY); c.setFont('DB', 9.5); c.drawString(20 * mm, y, t)
        c.setFillColor(HexColor('#4b5563')); c.setFont('D', 8)
        c.drawString(20 * mm + pdfmetrics.stringWidth(t, 'DB', 9.5) + 2 * mm, y, d)
        y -= 7.4 * mm
    center(c, 'HC Rytíři Vlašim · Zimní stadion Vlašim', W / 2, 6 * mm, 'D', 7.5, NAVY)


for i, fn in [(3, design3)]:
    path = os.path.join(OUT, 'letak_A5_qr.pdf')
    c = canvas.Canvas(path, pagesize=A5)
    c.setTitle('Leták A5 – www.vlasimskypohar.cz')
    fn(c); c.showPage(); c.save()
    print(path)

# ---------------- 2 letáky na A4 na šířku s naznačením střihu ----------------
from reportlab.lib.pagesizes import A4, landscape
LW, LH = landscape(A4)
path2 = os.path.join(OUT, 'letak_2xA5_na_A4.pdf')
c = canvas.Canvas(path2, pagesize=landscape(A4))
c.setTitle('Leták A5 – 2× na A4')
margin = 5 * mm                      # okraj, který tiskárna obvykle nepotiskne
sc = (LH - 2 * margin) / H           # ~95 %
fw, fh = W * sc, H * sc
gap = (LW - 2 * fw) / 4
xs = [gap, LW / 2 + gap]
for x0 in xs:
    c.saveState(); c.translate(x0, margin); c.scale(sc, sc)
    p = c.beginPath(); p.rect(0, 0, W, H); c.clipPath(p, stroke=0, fill=0)
    design3(c); c.restoreState()
    # rohové značky ořezu
    c.setStrokeColor(HexColor('#9aa3b2')); c.setLineWidth(0.4); L = 3 * mm
    for (cx, cy, dx, dy) in [(x0, margin, -1, -1), (x0 + fw, margin, 1, -1), (x0, margin + fh, -1, 1), (x0 + fw, margin + fh, 1, 1)]:
        c.line(cx + dx * 1 * mm, cy, cx + dx * (1 * mm + L), cy)
        c.line(cx, cy + dy * 1 * mm, cx, cy + dy * (1 * mm + L))
# střih uprostřed
c.setStrokeColor(HexColor('#9aa3b2')); c.setLineWidth(0.5); c.setDash(3, 2.5)
c.line(LW / 2, 0, LW / 2, LH)
c.setDash()
c.setFillColor(white); c.rect(LW / 2 - 2.6 * mm, LH - 13 * mm, 5.2 * mm, 7 * mm, stroke=0, fill=1)
c.setFont('D', 12); c.setFillColor(HexColor('#6b7280'))
c.saveState(); c.translate(LW / 2 + 2.1 * mm, LH - 12 * mm); c.rotate(-90); c.drawString(0, 0, '✂'); c.restoreState()
c.showPage(); c.save()
print(path2)
