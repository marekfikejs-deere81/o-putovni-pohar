"""Propozice PDF: logo HC Rytíři Vlašim nahoře uprostřed nahradí dvojicí log (vlevo HC Rytíři, vpravo logo turnaje).
Použití: python3 scripts/propozice-loga.py vstup.pdf výstup.pdf"""
import sys, functools
import pymupdf as f
from PIL import Image

R = __file__.rsplit('/scripts/', 1)[0] + '/'
HC, CUP = R + 'loga/rytiri-vlasim-tisk.png', R + 'loga/turnaj/turnaj-tisk.png'


def aspect(path):
    bb = Image.open(path).convert('RGBA').getbbox()
    return (bb[2] - bb[0]) / (bb[3] - bb[1])


d = f.open(sys.argv[1])
ah, ac = aspect(HC), aspect(CUP)
for i, p in enumerate(d):
    dr = [x for x in p.get_drawings() if x['rect'].y1 < (200 if i == 0 else 140) and x['rect'].y0 > 10]
    if not dr:
        continue
    r = functools.reduce(lambda a, b: a | b, [x['rect'] for x in dr])
    if r.width > 200:      # nahoře je něco jiného než logo – stránku nechat být
        continue
    p.add_redact_annot(r + (-1, -1, 1, 1))
    p.apply_redactions(images=f.PDF_REDACT_IMAGE_NONE, graphics=f.PDF_REDACT_LINE_ART_REMOVE_IF_TOUCHED, text=f.PDF_REDACT_TEXT_NONE)
    H = r.height; cx = (r.x0 + r.x1) / 2; gap = H * 0.28
    wh, wc = H * ah, H * ac * 1.05
    x0 = cx - (wh + gap + wc) / 2
    p.insert_image(f.Rect(x0, r.y0, x0 + wh, r.y0 + H), filename=HC, keep_proportion=True)
    p.insert_image(f.Rect(x0 + wh + gap, r.y0 - H * 0.03, x0 + wh + gap + wc, r.y0 + H * 1.02), filename=CUP, keep_proportion=True)
d.save(sys.argv[2], garbage=3, deflate=True)
