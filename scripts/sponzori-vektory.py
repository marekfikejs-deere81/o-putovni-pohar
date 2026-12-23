"""Loga sponzorů z vektorů (loga/sponzori/originaly/*.svg): web bez podkladu, LED na černou.
Nahrazuje rastrové verze ze sponzori-loga.py. Potřebuje rsvg-convert."""
import io, subprocess
from PIL import Image
R = __file__.rsplit('/scripts/', 1)[0] + '/loga/sponzori/'


def swap(s, *pairs):
    for a, b, n in pairs:
        assert s.count(a) == n, (a, s.count(a)); s = s.replace(a, b)
    return s


def save(path, svg, width):
    png = subprocess.run(['rsvg-convert', '-w', str(width), '--keep-aspect-ratio'], input=svg.encode(), capture_output=True, check=True).stdout
    im = Image.open(io.BytesIO(png)).convert('RGBA'); im = im.crop(im.getchannel('A').point(lambda v: 255 * (v > 8)).getbbox())
    im.save(R + path, optimize=True); print(path, im.size)


read = lambda n: open(R + f'originaly/{n}.svg').read()
# Domeček: písmo na webu tmavé, na LED bílé
s = swap(read('domecek'), ('<rect width="200" height="270" fill="#fff"/>', '', 1))
save('web/domecek.png', s, 753); save('led/domecek.png', swap(s, ('#343434', '#fff', 2)), 921)
# Sellier & Bellot: zlatá na webu i na LED, černý podklad pryč
s = swap(read('sellier'), ('<rect width="928" height="158" fill="#000"/>', '', 1))
save('web/sellier.png', s, 1200); save('led/sellier.png', s, 1860)
# Na Koupáku: bílý obdélník kolem pryč; na LED ztlumená bílá, aby velká plocha neoslňovala
s = swap(read('koupak'), ('<rect x="3" y="158" width="437" height="134" fill="white"/>', '', 1))
save('web/koupak.png', s, 1200); save('led/koupak.png', swap(s, ('fill="#fff"', 'fill="#d2d2d2"', 2)), 1860)
# Turek a Liška & Špaček: vlastní překreslení z malých předloh do vektoru (loga/sponzori/vektor), LED verze se světlým písmem
for n in ('turek', 'liska'):
    save(f'web/{n}.png', read(f'../vektor/{n}'), 1200); save(f'led/{n}.png', read(f'../vektor/{n}-led'), 1860)
