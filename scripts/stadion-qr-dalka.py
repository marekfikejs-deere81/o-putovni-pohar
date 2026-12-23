"""QR snímek pro stadionovou obrazovku čitelný na dálku přes ledovou plochu → web/stadion-qr.png.
Kreslí se přímo v bodech LED panelu 960×576 (uloženo 2× zvětšené), 1 políčko kódu = 20 LED bodů = 12 cm, celý kód 3 × 3 m.
- adresa má „https://“ malými (kvůli Androidu) a doménu velkými písmeny (na velikosti nezáleží) → stačí 25×25 políček místo 41×41
- běžná polarita (tmavá políčka na světlém podkladu), bez loga v kódu, tlumená světle modrá místo bílé"""
import os, segno
from PIL import Image, ImageDraw, ImageFont

R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/'
W, H, CELL, PAD = 960, 576, 20, 38      # PAD = světlý okraj kolem kódu v LED bodech; 500 + 2×38 = celá výška
LIGHT = '#a4d2ff'
F = lambda s: ImageFont.truetype(R + 'worker/fonts/DejaVuSans-Bold.ttf', s)
qr = segno.make_qr([('https://', None), ('WWW.VLASIMSKYPOHAR.CZ', None)], error='m', version=2, boost_error=False)
MAT = [list(r) for r in qr.matrix]
S = 2


def slide():
    im = Image.new('RGB', (W * S, H * S), 'black'); d = ImageDraw.Draw(im)
    n = len(MAT); size = n * CELL + 2 * PAD; x0 = y0 = (H - size) // 2
    box = lambda x, y, w, h: [x * S, y * S, (x + w) * S - 1, (y + h) * S - 1]
    d.rectangle(box(x0, y0, size, size), fill=LIGHT)
    for r in range(n):
        for c in range(n):
            if MAT[r][c]:
                d.rectangle(box(x0 + PAD + c * CELL, y0 + PAD + r * CELL, CELL, CELL), fill='black')
    L, RR = x0 + size + 20, W - 16; cx, mw = (L + RR) / 2, RR - L

    def t(s, y, size, col):
        while F(size * S).getlength(s) > mw * S: size -= 1
        d.text((cx * S, y * S), s, font=F(size * S), fill=col, anchor='mm')

    lw = 128
    for path, dx in (('loga/stadion/VLA-velke.png', -1), ('loga/turnaj/turnaj-led.png', 1)):
        lg = Image.open(R + path).convert('RGBA'); lg.thumbnail((lw * S, 150 * S), Image.LANCZOS)
        im.paste(lg, (int((cx + dx * 85) * S - lg.width / 2), int(100 * S - lg.height / 2)), lg)
    t('Naskenuj', 232, 66, '#dbe6f3'); t('a sleduj', 302, 66, '#63c7ff')
    t('výsledky živě', 368, 36, '#dbe6f3')
    d.rectangle(box(L, 410, mw, 3), fill='#e0233f')
    t('nebo otevři', 446, 26, '#a9bbce'); t('vlasimskypohar.cz', 486, 40, '#6bff91')
    t('Z dálky přibliž 2–3×', 536, 26, '#ffcf62')
    return im


if __name__ == '__main__':
    print('políček', len(MAT), 'EC', qr.error, 'verze', qr.version)
    slide().save(R + 'web/stadion-qr.png')
