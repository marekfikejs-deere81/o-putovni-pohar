"""PDF na dveře kabin (web/loga-na-kabiny.pdf): A4 na výšku, 1 stránka = logo jednoho týmu v maximální velikosti na bílé.
Vlašim A a B mají stejné logo, proto je pod ním písmeno.
Použití: python3 scripts/kabiny-loga.py <složka se zvětšenými předlohami *_x4.png> <propozice.pdf>"""
import io, json, sys
import numpy as np, pymupdf
from PIL import Image, ImageFilter
src, pdf = sys.argv[1:3]
W, H, OKRAJ = 595.28, 841.89, 8 / 25.4 * 72   # okraj 8 mm – vejde se do tiskové oblasti běžných tiskáren
CIL = 2100                                    # px na šířku papíru bez okrajů (≈ 275 dpi)

def trim(im):
    a = np.asarray(im.convert('RGB')).copy(); a[a.min(2) > 243] = 255
    ys, xs = np.where(a.min(2) < 235)
    return Image.fromarray(a[ys.min():ys.max() + 1, xs.min():xs.max() + 1])

def flat(path):
    im = Image.open(path).convert('RGBA'); w = Image.new('RGB', im.size, 'white'); w.paste(im, (0, 0), im); return w

d = pymupdf.open(pdf); pg = d[9]; pg.delete_image(313)
def vec(r): return Image.open(io.BytesIO(pg.get_pixmap(dpi=2000, clip=pymupdf.Rect(*r)).tobytes('png')))
def logo(c):
    if c in ('VLA', 'VLB'): return flat('loga/rytiri-vlasim-tisk.png')
    if c == 'ROK': return flat('loga/rokycany-tisk.png')
    if c == 'BEN': return vec((75, 358, 153, 434))
    if c == 'SVE': return vec((255, 489.5, 340, 570))
    return Image.open(f'{src}/{c}_x4.png').convert('RGB')

out = pymupdf.open(); font = pymupdf.Font('hebo')
for t in json.load(open('data/tymy.json')):
    im = trim(logo(t['code'])); k = CIL / im.width
    im = im.resize((CIL, round(im.height * k)), Image.LANCZOS)
    if k > 1.2: im = im.filter(ImageFilter.UnsharpMask(radius=k * 1.2, percent=90, threshold=2))
    b = io.BytesIO(); im.save(b, 'JPEG', quality=93, subsampling=0, dpi=(275, 275))
    p = out.new_page(width=W, height=H); ab = {'VLA': 'A', 'VLB': 'B'}.get(t['code'])
    dole = 190 if ab else 0
    q = min((W - 2 * OKRAJ) / im.width, (H - 2 * OKRAJ - dole) / im.height); w, h = im.width * q, im.height * q
    y = (H - dole - h) / 2
    p.insert_image(pymupdf.Rect((W - w) / 2, y, (W + w) / 2, y + h), stream=b.getvalue())
    if ab:
        s = 230; tw = pymupdf.TextWriter(p.rect, color=(0.07, 0.19, 0.36)); tw.append(((W - font.text_length(ab, s)) / 2, y + h + 185), ab, font, s); tw.write_text(p)
    print(t['code'], im.size, f'{w / 72 * 25.4:.0f} × {h / 72 * 25.4:.0f} mm')
out.set_metadata({'title': 'Loga týmů na dveře kabin', 'author': 'HC Rytíři Vlašim'})
out.save('web/loga-na-kabiny.pdf', garbage=4, deflate=True)
