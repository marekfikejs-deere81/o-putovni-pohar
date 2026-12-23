"""Logo Domeček z vektoru (loga/sponzori/originaly/domecek.svg): web = původní barvy bez bílého podkladu,
LED = na černou, písmo bílé. Nahrazuje rastrovou verzi ze sponzori-loga.py. Potřebuje rsvg-convert."""
import io, re, subprocess
from PIL import Image
R = __file__.rsplit('/scripts/', 1)[0] + '/loga/sponzori/'
s = open(R + 'originaly/domecek.svg').read()
s = s.replace('<rect width="200" height="270" fill="#fff"/>', '')
assert s.count('#343434') == 2
for path, svg, h in (('web/domecek.png', s, 900), ('led/domecek.png', s.replace('#343434', '#fff'), 1100)):
    png = subprocess.run(['rsvg-convert', '-h', str(round(h * 1.13))], input=svg.encode(), capture_output=True, check=True).stdout
    im = Image.open(io.BytesIO(png)).convert('RGBA'); im = im.crop(im.getchannel('A').point(lambda v: 255 * (v > 8)).getbbox())
    im.save(R + path, optimize=True); print(path, im.size)
