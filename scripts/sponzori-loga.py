#!/usr/bin/env python3
"""Příprava log sponzorů: verze pro web (průhledné pozadí, ořez, max. 900×450) a verze pro LED obrazovku
(bez pozadí, ztlumená bílá, zesvětlené tmavé barvy). Vstup: složka s originály, výstup: web/ a led/ PNG.
Použití: python3 scripts/sponzori-loga.py VSTUP VYSTUP"""
import os, sys
import numpy as np, cv2
from PIL import Image

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(f'{OUT}/web', exist_ok=True); os.makedirs(f'{OUT}/led', exist_ok=True)

# klíč: (soubor, název, web: 'keep' = ponechat pozadí (odznak), 'invert' = bílé logo na černé → tmavé logo)
LOGOS = [   # pořadí = pořadí na webu i na obrazovce
    ('mesto', 'mesto.png', 'Město Vlašim', 'keep'),
    ('rytiri', 'rytiri.png', 'HC Rytíři Vlašim', None),
    ('koupak', 'koupak.jpg', 'Na Koupáku', None),  # nahrazeno: scripts/sponzori-vektory.py
    ('velteko', 'velteko.png', 'Velteko', None),
    ('sellier', 'sellier.png', 'Sellier & Bellot', None),  # nahrazeno: scripts/sponzori-vektory.py
    ('liska', 'liska.png', 'Liška & Špaček – kamerové a zabezpečovací systémy', None),  # nahrazeno: scripts/sponzori-vektory.py
    ('turek', 'turek.png', 'Pekařství Turek & spol., s.r.o.', None),  # nahrazeno: scripts/sponzori-vektory.py
    ('domecek', 'domecek.jpg', 'Domeček – Dům dětí a mládeže Vlašim', None),  # nahrazeno: scripts/sponzori-vektory.py
    ('bauer', 'bauer.jpg', 'Bauer', 'invert'),
    ('rodice', 'rodice.png', 'Rodiče malých rytířů Vlašim', 'keep'),
]


def load(path):
    im = Image.open(path).convert('RGBA')
    return np.array(im)


def remove_bg(a, tol=38):
    """Odstraní pozadí spojené s okrajem obrázku (barva pozadí = medián okrajových pixelů)."""
    h, w = a.shape[:2]
    border = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]])
    opaque = border[border[:, 3] > 30]
    if len(opaque) < len(border) * 0.5:   # okraj už je převážně průhledný
        bg = None
    else:
        bg = np.median(opaque[:, :3], axis=0)
    rgb = a[:, :, :3].astype(np.int16)
    like = a[:, :, 3] < 30
    if bg is not None:
        like |= np.abs(rgb - bg).max(axis=2) <= tol
    n, lab = cv2.connectedComponents(like.astype(np.uint8), connectivity=4)
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])))
    mask = np.isin(lab, [l for l in edge if l != 0 or like[0, 0]])
    mask &= like
    out = a.copy()
    out[mask, 3] = 0
    # změkčení lemu: pixely sousedící s pozadím, podobné pozadí → částečně průhledné
    if bg is not None:
        ring = cv2.dilate(mask.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & ~mask
        d = np.abs(rgb - bg).max(axis=2)
        k = np.clip((d - tol) / 60.0, 0, 1)
        out[ring, 3] = (out[ring, 3] * k[ring]).astype(np.uint8)
    return out, bg


def trim(a, pad=0.03):
    ys, xs = np.where(a[:, :, 3] > 25)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    p = int(max(y1 - y0, x1 - x0) * pad)
    h, w = a.shape[:2]
    return a[max(0, y0 - p):min(h, y1 + p), max(0, x0 - p):min(w, x1 + p)]


def fit(img, mw, mh):
    k = min(mw / img.width, mh / img.height, 1.0 if img.width >= 300 else 3.0)
    return img.resize((max(1, round(img.width * k)), max(1, round(img.height * k))), Image.LANCZOS)


def led(a):
    """Verze pro LED: zesvětlit jen tmavé neutrální (černý/šedý text), ztlumit bílou a šedé světlé plochy,
    sytým barvám jen srazit špičky – barvy loga zůstanou poznat."""
    o = a.astype(np.float32)
    rgb = o[:, :, :3]
    L = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]
    sat = rgb.max(axis=2) - rgb.min(axis=2)
    neutral = (sat < 45)[..., None]
    add = np.where((L < 100) & (sat < 45), (100 - L) * 0.9, 0)[..., None]
    rgb = np.minimum(255, rgb + add)
    # logo převážně z tmavé barvy (např. tmavě modrý nápis) → zesvětlit i barevné tmavé pixely, odstín zůstane
    vis = o[:, :, 3] > 60
    if vis.any() and ((L < 80) & vis).sum() > 0.6 * vis.sum():
        k = np.where((L < 90) & (sat >= 45), np.minimum(3.0, 115 / np.maximum(L, 1)), 1.0)[..., None]
        rgb = np.minimum(255, rgb * k)
    dim_n = np.where(rgb > 160, 160 + (rgb - 160) * 0.45, rgb)
    dim_s = np.where(rgb > 215, 215 + (rgb - 215) * 0.5, rgb)
    rgb = np.where(neutral, dim_n, dim_s)
    o[:, :, :3] = rgb
    return o.clip(0, 255).astype(np.uint8)


def led_special(key, a, t):
    """Ruční úpravy LED verzí podle zadání (14. 12.)."""
    if key == 'mesto':                         # modrý podklad i čistě bílé linky beze změny
        return trim(a, 0)
    if key == 'bauer':                         # čistě bílé logo na černém podkladu
        rgb = t[:, :, :3].astype(np.float32) * (t[:, :, 3:] / 255.0)
        L = rgb.max(axis=2)
        v = np.clip((L - 25) * 255 / (190 - 25), 0, 255)
        o = np.zeros_like(t); o[:, :, :3] = v[..., None]; o[:, :, 3] = 255
        return o
    if key == 'domecek':                       # čtverec s bílým domečkem, bílý text, díry v písmenech černé
        rgb = a[:, :, :3].astype(np.float32)
        sat = rgb.max(axis=2) - rgb.min(axis=2)
        ys, xs = np.where(sat > 80)
        y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        L = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]
        o = np.zeros_like(a)
        o[:, :, :3] = 255
        o[:, :, 3] = np.clip((235 - L) * 255 / (235 - 110), 0, 255)   # text: tmavé → bílé, světlé → průhledné
        sq = a[y0:y1, x0:x1].copy(); sq[:, :, 3] = 255
        o[y0:y1, x0:x1] = sq                                           # čtverec: oranžová + bílý domeček
        o[y0:y1 + 2, :, 3] = np.where(np.arange(a.shape[1])[None, :].repeat(min(y1 + 2, a.shape[0]) - y0, 0) < x0, 0, o[y0:y1 + 2, :, 3])
        o[y1:y1 + 2, :, 3] = 0
        return trim(o)
    o = led(t)
    if key == 'sellier':                       # vnitřní (dříve bílé) plochy → černé
        f = o.astype(np.float32); rgb = f[:, :, :3]
        sat = rgb.max(axis=2) - rgb.min(axis=2)
        L = rgb.mean(axis=2)
        w = np.where(sat < 45, np.clip((L - 60) / 80, 0, 1), 0)[..., None]
        f[:, :, :3] = rgb * (1 - w)
        f[:, :, 3] = np.where(w[:, :, 0] > 0, 255, f[:, :, 3])
        o = f.clip(0, 255).astype(np.uint8)
    return o


report = []
for key, fn, name, mode in LOGOS:
    a = load(os.path.join(SRC, fn))
    nobg, bg = remove_bg(a)
    t = trim(nobg)
    # web
    if mode == 'keep':
        web = trim(a, 0)                      # odznak s vlastním (černým) pozadím
        web = Image.fromarray(web).convert('RGB')
    elif mode == 'invert':                    # bílé logo na černé → černé logo na průhledné
        w = t.copy(); w[:, :, :3] = 255 - w[:, :, :3]
        web = Image.fromarray(w)
    else:
        web = Image.fromarray(t)
    web = fit(web, 900, 450)
    web.save(f'{OUT}/web/{key}.png')
    # LED
    ledimg = fit(Image.fromarray(led_special(key, a, t)), 900, 450)
    ledimg.save(f'{OUT}/led/{key}.png')
    report.append((key, name, web.size, ledimg.size, os.path.getsize(f'{OUT}/web/{key}.png') // 1024, os.path.getsize(f'{OUT}/led/{key}.png') // 1024, a.shape[1], a.shape[0]))
for r in report:
    print(f'{r[0]:8s} web {r[2]} {r[4]} kB · led {r[3]} {r[5]} kB · originál {r[6]}×{r[7]} · {r[1]}')
