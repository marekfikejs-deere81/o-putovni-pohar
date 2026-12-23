"""Loga KD Blaník a Servus: verze pro web a pro LED obrazovku (černý podklad). Vstup loga/sponzori/originaly, výstup loga/sponzori/{web,led}."""
import numpy as np
from PIL import Image, ImageDraw

R = __file__.rsplit('/scripts/', 1)[0] + '/loga/sponzori/'
load = lambda n: np.array(Image.open(R + 'originaly/' + n).convert('RGBA')).astype(np.float32)
img = lambda a: Image.fromarray(a.clip(0, 255).astype(np.uint8))


def save(im, path):
    im = im.copy(); im.thumbnail((900, 450), Image.LANCZOS); im.save(R + path); print(path, im.size)


def crop(a):
    """Ořez podle viditelných pixelů (ne podle šumu v průhlednosti)."""
    ys, xs = np.where(a[:, :, 3] > 60)
    return a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


# --- KD Blaník: krémový nápis je dělaný na tmavý podklad → web na tmavé zaoblené desce, LED přímo na černé
k = load('kdblanik.png')
k[:, :, 3] = np.clip((k[:, :, 3] - 30) * 255 / 200, 0, 255)      # vyčistit šum průhlednosti, plochy plně krycí
k = crop(k)
fg, p = img(k), 70
plate = Image.new('RGBA', (fg.width + 2 * p, fg.height + 2 * p), (0, 0, 0, 0))
ImageDraw.Draw(plate).rounded_rectangle((0, 0, plate.width - 1, plate.height - 1), radius=80, fill=(28, 24, 20, 255))
plate.alpha_composite(fg, (p, p))
save(plate, 'web/kdblanik.png')
led = k.copy(); rgb = led[:, :, :3]
white = (rgb.min(axis=2) > 215)[..., None]                        # bílá v emblému ztlumená pro LED
led[:, :, :3] = np.where(white, rgb * 0.88, rgb)
save(img(led), 'led/kdblanik.png')

# --- Servus: bílé pozadí pryč (modrá složka: bílá 254, zelená ~50, žlutá ~0), barvy beze změny
s = load('servus.png'); rgb = s[:, :, :3]
al = np.clip(1 - (rgb[:, :, 2] - 60) / (250 - 60), 0, 1)
rgb = np.where(al[..., None] > 0.02, (rgb - (1 - al[..., None]) * 254) / np.maximum(al[..., None], 0.02), 0).clip(0, 255)
s[:, :, :3] = rgb; s[:, :, 3] = al * 255
s = crop(s)
save(img(s), 'web/servus.png')
led = s.copy(); rgb = led[:, :, :3]
g = np.clip(1 - rgb[:, :, 0] / 255, 0, 1)[..., None]              # podíl zelené (žlutá má R 255)
led[:, :, :3] = g * np.array([0, 128, 70]) + (1 - g) * np.array([240, 228, 0])   # zelená světlejší, ať na černé nezmizí obrys
save(img(led), 'led/servus.png')
