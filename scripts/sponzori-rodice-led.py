"""LED logo Rodiče malých rytířů: vnitřky písmen (R, O, D, A, Ř, Ů) černé místo šedých, včetně přechodových hran."""
import numpy as np
from PIL import Image
from scipy import ndimage as nd
P = __file__.rsplit('/scripts/', 1)[0] + '/loga/sponzori/led/rodice.png'
a = np.array(Image.open(P).convert('RGBA')); rgb = a[:, :, :3].astype(float)
sat = rgb.max(2) - rgb.min(2); v = rgb.max(2)
gray = (a[:, :, 3] > 200) & (sat < 22) & (v > 55) & (v < 125)
lab, n = nd.label(gray)
for i in range(1, n + 1):
    m = lab == i
    if m.sum() < 12: continue
    ys, xs = np.where(m); print(i, m.sum(), 'x', xs.min(), xs.max(), 'y', ys.min(), ys.max())
    ring = nd.binary_dilation(m, iterations=3) & ~m
    g = np.median(rgb[m], axis=0); full = np.percentile(sat[nd.binary_dilation(m, iterations=6) & ~m], 80)
    t = np.clip(sat / full, 0, 1)[..., None]                       # podíl barvy písmene v přechodu
    rgb = np.where(ring[..., None], np.clip(rgb - (1 - t) * g, 0, 255), rgb); rgb[m] = 0
a[:, :, :3] = rgb.round(); Image.fromarray(a).save(P, optimize=True)
