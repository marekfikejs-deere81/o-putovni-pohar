"""QR slide pro stadionovou obrazovku 1600×960 (LED – bez bílých ploch). Starší návrhy; ostrý snímek dělá stadion-qr-dalka.py."""
import json, math, segno
from PIL import Image, ImageDraw, ImageFont, ImageFilter

R = '/home/claude/o-putovni-pohar/'
OUT = '/tmp/qrslide/'
import os; os.makedirs(OUT, exist_ok=True)
W, H = 1600, 960
B = lambda s: ImageFont.truetype(R + 'dist/fonts/DejaVuSans-Bold.ttf', s)
N = lambda s: ImageFont.truetype(R + 'dist/fonts/DejaVuSans.ttf', s)
URL, SHOW = 'https://www.vlasimskypohar.cz', 'www.vlasimskypohar.cz'
MASK = json.load(open(R + 'worker/src/letak-qr-mask.json'))
LOGO = Image.open(R + 'loga/rytiri-vlasim-tisk.png').convert('RGBA')
CYAN, GREEN, GOLD, NAVY = '#63c7ff', '#6bff91', '#f1bd52', '#0b2a55'
qr = segno.make(URL, error='h', version=6)
MAT = [list(r) for r in qr.matrix]


def qr_img(size, dark=NAVY, light='white'):
    n = len(MAT); q = MASK['quiet']; cell = size / (n + 2 * q)
    im = Image.new('RGBA', (size, size), light); d = ImageDraw.Draw(im)
    for r in range(n):
        for k in range(n):
            if MAT[r][k] and MASK['skip'][r][k] == '0':
                d.rectangle([round((k + q) * cell), round((r + q) * cell), round((k + q + 1) * cell) - 1, round((r + q + 1) * cell) - 1], fill=dark)
    lw = int(size * MASK['logoFrac']); lh = int(lw / MASK['logoAspect'])
    lg = LOGO.resize((lw, lh), Image.LANCZOS)
    im.alpha_composite(lg, ((size - lw) // 2, (size - lh) // 2))
    return im


def rounded(im, r):
    m = Image.new('L', im.size, 0); ImageDraw.Draw(m).rounded_rectangle([0, 0, im.width - 1, im.height - 1], r, fill=255)
    out = Image.new('RGBA', im.size, (0, 0, 0, 0)); out.paste(im, (0, 0), m); return out


def text(d, xy, s, font, fill='white', anchor='la'):
    d.text(xy, s, font=font, fill=fill, anchor=anchor)


def fitfont(s, maxw, size, bold=True):
    while (B if bold else N)(size).getlength(s) > maxw and size > 10: size -= 1
    return (B if bold else N)(size)


def flake(d, x, y, r, col, w=3):
    for k in range(6):
        a = math.pi / 3 * k; ex, ey = x + r * math.cos(a), y + r * math.sin(a)
        d.line([(x, y), (ex, ey)], fill=col, width=w)
        bx, by = x + r * .55 * math.cos(a), y + r * .55 * math.sin(a)
        for dd in (-.6, .6): d.line([(bx, by), (bx + r * .3 * math.cos(a + dd), by + r * .3 * math.sin(a + dd))], fill=col, width=w)


ITEMS = ['Výsledky zápasů živě', 'Křížové tabulky a pořadí', 'Rozpis a utkání o umístění', 'Program a info pro rodiče']
SOFT = '#dbe6f3'   # místo čisté bílé – na LED méně oslňuje
GREY = '#8fa3ba'


def bullets(d, x, y, color, maxw, mark='■', size=40, step=66):
    for it in ITEMS:
        text(d, (x, y), mark, B(int(size * .8)), color); text(d, (x + 48, y), it, fitfont(it, maxw - 48, size), SOFT); y += step


# A) Inverzní QR (azurové moduly na černé), text vpravo
def vA():
    im = Image.new('RGB', (W, H), 'black'); d = ImageDraw.Draw(im)
    q = 860; im.paste(qr_img(q, dark=CYAN, light='black').convert('RGB'), (40, (H - q) // 2))
    x = 960
    text(d, (x, 110), 'VLAŠIMSKÝ POHÁR', B(52), CYAN); d.rectangle([x, 182, W - 50, 186], fill=CYAN)
    text(d, (x, 225), 'Výsledky', B(92), SOFT); text(d, (x, 325), 'v mobilu', B(92), GREEN)
    bullets(d, x, 480, GOLD, W - 50 - x)
    text(d, (x, 780), 'Naskenuj QR kód nebo otevři', N(32), GREY)
    text(d, (x, 822), SHOW, fitfont(SHOW, W - 50 - x, 50), CYAN)
    return im


# B) Inverzní QR v zelené (barva časomíry), nadpis nahoře, adresa dole
def vB():
    im = Image.new('RGB', (W, H), 'black'); d = ImageDraw.Draw(im)
    text(d, (W // 2, 66), 'Online výsledky a program turnaje', B(58), SOFT, 'mm')
    d.rectangle([0, 116, W, 120], fill=CYAN)
    q = 720; cx = (W - q) // 2; im.paste(qr_img(q, dark=GREEN, light='black').convert('RGB'), (cx, 135))
    PAIRS = [('Výsledky', 'zápasů živě'), ('Křížové tabulky', 'a pořadí'), ('Rozpis a utkání', 'o umístění'), ('Program a info', 'pro rodiče')]
    bw = cx - 70
    fs = min(fitfont(l, bw - 40, 50).size for p in PAIRS for l in p)
    for i, (l1, l2) in enumerate(PAIRS):
        bx = 40 if i < 2 else cx + q + 30; y = 300 + (i % 2) * 220
        d.rectangle([bx, y, bx + 8, y + 120], fill=GOLD)
        text(d, (bx + 28, y + 6), l1, B(fs), SOFT); text(d, (bx + 28, y + 66), l2, B(fs), GREY)
    d.rectangle([0, 868, W, 872], fill=GOLD)
    text(d, (W // 2, 916), SHOW, B(64), GREEN, 'mm')
    return im


# C) Klasická polarita, ale tlumený modrošedý podklad místo bílé (nejlepší kompatibilita čteček)
def vC():
    im = Image.new('RGB', (W, H), 'black'); d = ImageDraw.Draw(im)
    lg = LOGO.resize((250, int(250 * LOGO.height / LOGO.width)), Image.LANCZOS); im.paste(lg, (50, 50), lg)
    text(d, (330, 95), 'Portál', N(46), GREY); text(d, (330, 150), 'Vlašimský', B(64), SOFT); text(d, (330, 222), 'pohár', B(64), SOFT)
    bullets(d, 60, 400, GREEN, 700, mark='✓', size=42, step=78)
    text(d, (60, 760), 'Naskenuj mobilem', N(36), GREY); text(d, (60, 810), SHOW, fitfont(SHOW, 740, 52), GREEN)
    q = 760; qx = W - q - 50; qy = (H - q) // 2
    tile = qr_img(q, dark='#000000', light='#7d9bbf').convert('RGB')
    m = Image.new('L', (q, q), 0); ImageDraw.Draw(m).rounded_rectangle([0, 0, q - 1, q - 1], 24, fill=255)
    im.paste(tile, (qx, qy), m)
    return im


# D) Vánoční, inverzní QR (světle modré moduly), červené rohy
def vD():
    im = Image.new('RGB', (W, H), 'black'); d = ImageDraw.Draw(im)
    for x, y, r in [(780, 60, 25), (1010, 915, 26), (560, 915, 20)]:
        flake(d, x, y, r, '#1d3b63', 4)
    cup = Image.open(R + 'loga/turnaj/turnaj-led.png').convert('RGBA'); cup.thumbnail((175, 215), Image.LANCZOS)   # logo turnaje vpravo nahoře
    im.paste(cup, (W - 40 - cup.width, 18), cup)
    q = 760; qx = 90; qy = (H - q) // 2
    im.paste(qr_img(q, dark='#9fd3ff', light='black').convert('RGB'), (qx, qy))
    g, L = 14, 80
    for x0, y0, dx, dy in [(qx - g, qy - g, 1, 1), (qx + q + g, qy - g, -1, 1), (qx - g, qy + q + g, 1, -1), (qx + q + g, qy + q + g, -1, -1)]:
        d.line([(x0, y0), (x0 + dx * L, y0)], fill='#e0233f', width=10); d.line([(x0, y0), (x0, y0 + dy * L)], fill='#e0233f', width=10)
    x = qx + q + 90
    text(d, (x, 150), 'VÁNOČNÍ TURNAJ', B(40), '#ff5a6e')
    text(d, (x, 230), 'Naskenuj', B(96), SOFT); text(d, (x, 335), 'a sleduj', B(96), CYAN)
    bullets(d, x, 480, '#ff5a6e', W - 50 - x, mark='❄', size=38, step=64)
    text(d, (x, 780), 'Portál Vlašimský pohár', N(34), GREY)
    text(d, (x, 826), SHOW, fitfont(SHOW, W - 50 - x, 50), GREEN)
    return im


import glob
for f in glob.glob(OUT + '*.jpg'): os.remove(f)
# web/stadion-qr.png teď generuje scripts/stadion-qr-dalka.py (kód čitelný na dálku); tady jen starší varianty do /tmp
for i, fn in enumerate([vA, vB, vC, vD], 1):
    fn().save(OUT + f'stadion_qr_LED_varianta_{i}.jpg', quality=92)
print('ok')
