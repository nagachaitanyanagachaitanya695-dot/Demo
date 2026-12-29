# Packs the renders of city.py into assets/harbor.webp: own light, light from three sides, coverage and distance. Usage: city-pack.py <folder> <assets> <prefix>
import bpy, sys, os, numpy as np
from PIL import Image
D, out, pre = sys.argv[1], sys.argv[2], sys.argv[3]
def load(p):
    im = bpy.data.images.load(f'{D}/{pre}_{p}.exr'); w, h = im.size; a = np.empty(w*h*im.channels, np.float32); im.pixels.foreach_get(a); return a.reshape(h, w, im.channels)[::-1]
have = lambda p: os.path.exists(f'{D}/{pre}_{p}.exr')
K = float(sys.argv[4]) if len(sys.argv) > 4 else 1
base = load('base') * np.array([K, K, K, 1], np.float32); a = base[..., 3]
mist = load('mist')[..., 0] if have('mist') else np.zeros_like(a)
rel = np.stack([load(p if have(p) else 'mid')[..., :3] @ np.array([.3, .59, .11], np.float32) for p in ('left', 'mid', 'right')], -1)
def enc(x): # inverse of lin() in the shader: y = x^2 (.25+.75x)
    x = np.clip(x, 0, 1); t = np.linspace(0, 1, 4096); return np.interp(x, t*t*(.25+.75*t), t)
print('base p99.5', np.percentile(base[..., :3], 99.5), 'relight p99', np.percentile(rel, 99))
b = enc(base[..., :3] / 2.4); r = enc(rel / max(np.percentile(rel, 99.3), 1e-6) * .9)
m = np.stack([np.clip(a, 0, 1), np.clip(mist, 0, 1), np.clip(a, 0, 1)], -1)
sheet = (np.concatenate([b, r, m], 0) * 255 + .5).astype(np.uint8); im = Image.fromarray(sheet); im.save(f'{out}/harbor.webp', quality=82, method=6)
h = a.shape[0]; w = int(h * 2.6667 / 2) * 2; x = (im.width - w) // 2; im.crop((x, 0, x + w, im.height)).save(f'{out}/harbor-tall.webp', quality=84, method=6)
print(im.size, w, os.path.getsize(f'{out}/harbor.webp'), os.path.getsize(f'{out}/harbor-tall.webp'))
