"""PDF na dveře kabin, varianta s modrým pozadím (web/loga-na-kabiny-pozadi.pdf): A4 na výšku, 9 stránek, Vlašim jen jednou.
Pozadí a vektorová loga (Vlašim, Světlá, Boleslav, Benešov, Budějovice) jsou z předlohy kabiny_2019.pdf, ostatní ze zvětšených předloh.
Použití: python3 scripts/kabiny-loga-pozadi.py <složka *_x4.png> <kabiny_2019.pdf>"""
import io, json, sys
import numpy as np, pymupdf, cv2
from PIL import Image
src, pdf = sys.argv[1:3]
W, H, MM = 595.28, 841.89, 72 / 25.4
BW, BH = 1654, 2339                      # pozadí 200 dpi
MAXW, MAXH, STRED = 176 * MM, 205 * MM, H * .485   # logo co největší, střed ve světlé části pozadí
VEKTOR = {'VLA': (0, 470), 'SVE': (2, 596), 'MBL': (3, 596), 'BEN': (4, 596), 'CEB': (5, 596)}   # stránka, spodní mez (bez nápisu MODŘÍ)

d = pymupdf.open(pdf)
bg_x = d[3].get_image_info(xrefs=True)[0]['xref']
bg = cv2.imdecode(np.frombuffer(d.extract_image(bg_x)['image'], np.uint8), 1)
bg = cv2.resize(bg, (BW, BH), interpolation=cv2.INTER_CUBIC)

def silhouette(rgb):
    """Obrys loga na bílé: okolní bílá pryč, vnitřek plný."""
    ink = (rgb.min(2) < 235).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(ink)
    ink = np.isin(lab, [i for i in range(1, n) if st[i, 4] > 60]).astype(np.uint8)
    cs, _ = cv2.findContours(ink, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    m = np.zeros_like(ink); cv2.drawContours(m, cs, -1, 1, -1); return m

def raster(c):
    if c == 'ROK':
        im = Image.open('loga/rokycany-tisk.png').convert('RGBA'); w = Image.new('RGB', im.size, 'white'); w.paste(im, (0, 0), im); return np.asarray(w)
    return np.asarray(Image.open(f'{src}/{c}_x4.png').convert('RGB'))

out = pymupdf.open()
for t in json.load(open('data/tymy.json')):
    c = t['code']
    if c == 'VLB': continue
    vec = c in VEKTOR
    if vec:
        i, dole = VEKTOR[c]; one = pymupdf.open(); one.insert_pdf(d, from_page=i, to_page=i); q = one[0]
        q.delete_image(q.get_image_info(xrefs=True)[0]['xref'])
        px = q.get_pixmap(dpi=300, clip=pymupdf.Rect(0, 0, 842, dole)); rgb = np.frombuffer(px.samples, np.uint8).reshape(px.height, px.width, px.n)[..., :3]
    else: rgb = raster(c)
    m = silhouette(rgb); ys, xs = np.where(m); x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    k = min(MAXW / (x1 - x0), MAXH / (y1 - y0)); w, h = (x1 - x0) * k, (y1 - y0) * k
    box = pymupdf.Rect((W - w) / 2, STRED - h / 2, (W + w) / 2, STRED + h / 2)
    # bílá záře pod logem, aby se okraje neztratily v tmavém pozadí
    s = BW / W; g = np.zeros((BH, BW), np.uint8); bx, by, bw, bh = [round(v * s) for v in (box.x0, box.y0, w, h)]
    g[by:by + bh, bx:bx + bw] = cv2.resize(m[y0:y1, x0:x1] * 255, (bw, bh), interpolation=cv2.INTER_AREA)
    g = cv2.dilate(g, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (45, 45))); g = cv2.GaussianBlur(g, (0, 0), 13)
    a = cv2.merge([g] * 3).astype(np.float32) / 255; page = (bg * (1 - a) + 255 * a).astype(np.uint8)
    p = out.new_page(width=W, height=H)
    p.insert_image(p.rect, stream=cv2.imencode('.jpg', page, [cv2.IMWRITE_JPEG_QUALITY, 88])[1].tobytes())
    if vec:
        f = 72 / 300; p.show_pdf_page(box, one, 0, clip=pymupdf.Rect(x0 * f, y0 * f, x1 * f, y1 * f))
    else:
        crop = rgb[y0:y1, x0:x1]; z = max(1, 1900 / crop.shape[1]); size = (round(crop.shape[1] * z), round(crop.shape[0] * z))
        img = cv2.resize(crop, size, interpolation=cv2.INTER_LANCZOS4)
        al = cv2.resize(cv2.dilate(m, np.ones((3, 3), np.uint8))[y0:y1, x0:x1] * 255, size, interpolation=cv2.INTER_CUBIC); al = cv2.GaussianBlur(al, (0, 0), 1.5)
        b = io.BytesIO(); Image.fromarray(np.dstack([img, al])).save(b, 'PNG'); p.insert_image(box, stream=b.getvalue())
    print(c, 'vektor' if vec else 'obrázek', f'{w / MM:.0f} × {h / MM:.0f} mm')
out.set_metadata({'title': 'Loga týmů na dveře kabin – s pozadím', 'author': 'HC Rytíři Vlašim'})
out.save('web/loga-na-kabiny-pozadi.pdf', garbage=4, deflate=True)
