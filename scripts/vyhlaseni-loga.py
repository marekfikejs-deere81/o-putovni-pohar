"""Velká loga týmů na černou pro prezentaci k vyhlášení (loga/vyhlaseni/*.png).
Vstup: složka se zvětšenými předlohami (CEB_x4.png …) a původní PDF propozic (Benešov a Světlá jsou v něm vektorově).
Použití: python3 scripts/vyhlaseni-loga.py <slozka> <propozice.pdf>"""
import sys, io, numpy as np, pymupdf
from PIL import Image, ImageFilter
from scipy import ndimage as nd
src, pdf = sys.argv[1:3]
OUT = 'loga/vyhlaseni/'

def cut(im, obrys, spoj=0, prah=26):
    """Odstraní okolní bílou, nechá vnitřek a kolem znaku tenký bílý obrys (tmavé hrany by na černé zmizely)."""
    a = np.asarray(im.convert('RGB')).astype(int)
    ink = (255 - a.min(2)) > prah
    lab, n = nd.label(ink); sz = nd.sum(ink, lab, range(1, n + 1))
    ink = np.isin(lab, 1 + np.flatnonzero(sz > 60))
    p = obrys + spoj + 6
    a = np.pad(a, ((p, p), (p, p), (0, 0)), constant_values=255); ink = np.pad(ink, p)
    m = ink
    if spoj: m = nd.distance_transform_edt(~m) <= spoj; m = nd.binary_fill_holes(m); m = nd.distance_transform_edt(m) > spoj; m |= ink
    m = nd.binary_fill_holes(m)
    m = nd.binary_fill_holes(nd.distance_transform_edt(~m) <= obrys)
    al = Image.fromarray((m * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(1.6))
    o = Image.fromarray(a.astype('uint8')).convert('RGBA'); o.putalpha(al)
    return o.crop(al.getbbox())

def save(o, code):
    k = min(1100 / o.width, 900 / o.height, 1)
    o = o.resize((round(o.width * k), round(o.height * k)), Image.LANCZOS)
    o.save(OUT + code + '.png', optimize=True); print(code, o.size)

for code, ob, sp in (('CEB', 7, 0), ('MBL', 7, 0), ('KOB', 7, 0), ('SLA', 12, 30), ('PLZ', 9, 40)):
    save(cut(Image.open(f'{src}/{code}_x4.png'), ob, sp), code)
d = pymupdf.open(pdf); pg = d[9]
pg.delete_image(313)  # pozadí stránky
for code, r in (('BEN', (75, 358, 153, 434)), ('SVE', (255, 489.5, 340, 570))):
    px = pg.get_pixmap(dpi=1000, clip=pymupdf.Rect(*r)); save(cut(Image.open(io.BytesIO(px.tobytes('png'))), 10, 0), code)
a = np.asarray(Image.open('loga/rokycany-tisk.png').convert('RGBA')).copy(); rgb = a[..., :3].astype(int)
a[(rgb.max(2) - rgb.min(2) < 60) & (rgb.max(2) < 150), :3] = (201, 211, 224)  # černé části světle šedé jako na stadionu
o = Image.fromarray(a); save(o.crop(o.getchannel('A').point(lambda v: 255 * (v > 20)).getbbox()), 'ROK')
for code, f in (('VLA', 'loga/rytiri-vlasim-tisk.png'),):
    o = Image.open(f).convert('RGBA'); save(o.crop(o.getchannel('A').point(lambda v: 255 * (v > 20)).getbbox()), code)
