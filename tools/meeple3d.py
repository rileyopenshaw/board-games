# Renders a wooden meeple in 3D (a rounded extrusion of the classic outline), ray-marched with soft light,
# a gloss and a soft shadow on the table. Writes transparent PNGs for each colour and view.
import numpy as np, sys, os
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, map_coordinates

OUT = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/carc/meeples'
os.makedirs(OUT, exist_ok=True)

# --- the outline, from the SVG path (y down in the SVG, 40 by 40), sampled to a polygon
# A chunky meeple, after a real wooden one: a big round head, short thick arms that slope a little, a wide
# body and a wide stance with a small notch between the legs. y runs down, in a 40 by 40 box.
def arc(cx, cy, r, a0, a1, n=40):
    t = np.radians(np.linspace(a0, a1, n))
    return np.stack([cx + r * np.cos(t), cy + r * np.sin(t)], -1)
poly = np.concatenate([
    arc(20, 8.6, 7.4, 128, 412),           # the head, from the left side of the neck round over the top
    [[24.3, 14.6], [34.2, 17.6]],          # right shoulder out along the top of the arm
    [[38.2, 20.2], [38.4, 23.8], [35.6, 25.2]],  # right hand
    [[28.6, 24.4], [34.4, 38.2], [33.6, 40.0]],  # under the arm and down the right leg
    [[23.8, 40.0], [20.0, 34.0], [16.2, 40.0]],  # the feet and the notch between them
    [[6.4, 40.0], [5.6, 38.2], [11.4, 24.4]],    # left leg
    [[4.4, 25.2], [1.6, 23.8], [1.8, 20.2]],     # left hand
    [[5.8, 17.6], [15.7, 14.6]],
])
# --- 2D signed distance of the outline on a fine grid (units of the 40 box), negative inside
RES = 0.05
gx = np.arange(-4, 44, RES)
N = len(gx)
img = Image.new('L', (N, N), 0)
ImageDraw.Draw(img).polygon([((x + 4) / RES, (y + 4) / RES) for x, y in poly], fill=255)
mask = np.array(img) > 127
sd = (distance_transform_edt(~mask) - distance_transform_edt(mask)) * RES  # [row=y, col=x]
RC = 0.9
mask2 = sd < -RC
sd = (distance_transform_edt(~mask2) - distance_transform_edt(mask2)) * RES - RC
from scipy.ndimage import gaussian_filter
sd = gaussian_filter(sd, 1.0)
def sdf2(x, y):  # x right, y down in outline space; beyond the grid, add the distance to it
    d = map_coordinates(sd, [(y + 4) / RES, (x + 4) / RES], order=1, mode='nearest')
    ox = np.maximum(np.maximum(-4 - x, x - 43.9), 0); oy = np.maximum(np.maximum(-4 - y, y - 43.9), 0)
    return d + np.hypot(ox, oy)

H = 9.0   # half thickness of the wood: a real meeple is nearly half as thick as it is wide
RAD = 0.45 # just a hair of bevel, so the edges stay sharp
def sdf_local(q):  # q: (..., 3) in meeple space: x across, y down the outline, z through the wood
    d2 = sdf2(q[..., 0], q[..., 1])
    w = np.stack([d2 + RAD, np.abs(q[..., 2]) - H + RAD], -1)
    return np.linalg.norm(np.maximum(w, 0), axis=-1) + np.minimum(np.max(w, -1), 0) - RAD

def render(view, color, size=200, name=None, rim_warm=0.0):
    # world: X right, Y up, Z toward the viewer. Ground is Y = 0.
    if view == 'lie':  # lying on its back, head to the left, seen from high above
        def to_local(p):
            x, y, z = p[..., 0], p[..., 1], p[..., 2]
            # outline x across -> world -Z, outline y (down from head) -> world +X, thickness -> world Y
            return np.stack([20 - z, x + 20, y - H], -1)
        el, center, span = np.radians(62), np.array([3, H, 0]), 62
    else:  # standing on its feet
        def to_local(p):
            x, y, z = p[..., 0], p[..., 1], p[..., 2]
            return np.stack([x + 20, 40 - y, z], -1)
        el = np.radians(42 if view == 'up' else 14)
        center, span = np.array([3, 17 if view == 'up' else 20, 0]), 62
    sdf = lambda p: sdf_local(to_local(p))
    # orthographic camera
    fwd = np.array([0, -np.sin(el), -np.cos(el)])
    right = np.array([1.0, 0, 0]); up = np.cross(right, fwd)
    up = up / np.linalg.norm(up)
    u = np.linspace(-span / 2, span / 2, size); v = np.linspace(span / 2, -span / 2, size)
    U, V = np.meshgrid(u, v)
    origin = center - fwd * 80 + U[..., None] * right + V[..., None] * up
    t = np.zeros(U.shape); hit = np.zeros(U.shape, bool); alive = np.ones(U.shape, bool)
    for _ in range(200):
        p = origin + fwd * t[..., None]
        d = sdf(p)
        hit |= alive & (d < 0.01)
        alive &= ~hit & (t < 200)
        t = np.where(alive, t + np.maximum(d, 0.02) * 0.9, t)
    p = origin + fwd * t[..., None]
    e = 0.12
    nrm = np.stack([sdf(p + [e, 0, 0]) - sdf(p - [e, 0, 0]), sdf(p + [0, e, 0]) - sdf(p - [0, e, 0]), sdf(p + [0, 0, e]) - sdf(p - [0, 0, e])], -1)
    nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True) + 1e-9
    L = np.array([-0.42, 0.62, 0.66]); L /= np.linalg.norm(L)
    base = np.array(color, float) / 255
    diff = np.clip((nrm * L).sum(-1), 0, 1)
    hal = L - fwd; hal /= np.linalg.norm(hal)
    spec = np.clip((nrm * hal).sum(-1), 0, 1) ** 18 * 0.16
    rim = (1 - np.clip(-(nrm * fwd).sum(-1), 0, 1)) ** 3 * 0.12
    sky = 0.5 + 0.5 * nrm[..., 1]
    # soft self shadow from the light
    sh = np.ones(U.shape); ts = np.full(U.shape, 0.3)
    for _ in range(40):
        q = p + nrm * 0.05 + L * ts[..., None]
        dq = sdf(q)
        sh = np.minimum(sh, np.clip(8 * dq / ts, 0, 1))
        ts += np.clip(dq, 0.2, 3)
    light = 0.36 * sky + 0.72 * diff * (0.4 + 0.6 * sh) + 0.1
    lp = to_local(p)
    grain = 1 + 0.014 * np.sin(lp[..., 1] * 1.3 + np.sin(lp[..., 0] * 0.25) * 2) + 0.008 * np.sin(lp[..., 1] * 6.1 + lp[..., 0] * 0.5)
    rgb = base[None, None, :] * light[..., None] * grain[..., None] + spec[..., None] + rim[..., None] * base * 0.5
    # Warm rim light for dark pieces: a thin line of lamp glow traced just inside the outline, strongest along the
    # top and upper left, so a black meeple's silhouette still reads against the brown table.
    if rim_warm:
        px = size / 160
        din = distance_transform_edt(hit)
        band = np.clip(1 - din / (5 * px), 0, 1) ** 1.2 * hit
        gy, gx = np.gradient(distance_transform_edt(~hit) - din)
        gl = np.hypot(gx, gy) + 1e-9
        facing = np.clip(0.3 + 0.7 * ((-gy / gl) * 0.85 + (-gx / gl) * 0.35), 0, 1)
        rgb = rgb + (band * facing * rim_warm)[..., None] * np.array([1.0, 0.84, 0.58])
    rgb = np.clip(rgb, 0, 1)
    # shadow on the table: march from the ground toward the light
    t_g = (center - fwd * 80 + U[..., None] * right + V[..., None] * up)
    tg = -t_g[..., 1] / fwd[1]
    g = t_g + fwd * tg[..., None]
    occ = np.ones(U.shape); tt = np.full(U.shape, 0.2)
    Lg = np.array([-0.55, 0.75, 0.38]); Lg /= np.linalg.norm(Lg)
    Lg = np.array([-0.3, 0.9, 0.2]); Lg /= np.linalg.norm(Lg)  # the shadow falls a little right and back
    for _ in range(60):
        q = g + Lg * tt[..., None]
        dq = sdf(q)
        occ = np.minimum(occ, np.clip(3.5 * dq / tt, 0, 1))
        tt += np.clip(dq, 0.15, 4)
    # contact darkness right under the piece
    dg = sdf(g + [0, 0.4, 0])
    contact = np.clip(1 - dg / 3, 0, 1) ** 2
    shadow_a = np.clip((1 - occ) * 0.5 + contact * 0.35, 0, 0.75)
    a = np.where(hit, 1.0, shadow_a)
    col = np.where(hit[..., None], rgb, 0.0)
    # 2x supersampled input is not used; smooth the silhouette edge a little
    out = np.dstack([col, a])
    im = Image.fromarray((out * 255).astype(np.uint8), 'RGBA')
    return im

COLORS = {'red': (214, 50, 38), 'blue': (40, 104, 214), 'green': (54, 150, 60), 'yellow': (240, 190, 24), 'black': (64, 64, 72)}
RIM = {'black': 1.0}
which = sys.argv[2].split(',') if len(sys.argv) > 2 else list(COLORS)
views = sys.argv[3].split(',') if len(sys.argv) > 3 else ['up', 'lie', 'front']
for c in which:
    for v in views:
        im = render(v, COLORS[c], size=int(sys.argv[4]) if len(sys.argv) > 4 else 320, rim_warm=RIM.get(c, 0.0))
        im = im.resize((im.width // 2, im.height // 2), Image.LANCZOS)
        im.save(f'{OUT}/{c}-{v}.png', optimize=True)
        print(c, v, os.path.getsize(f'{OUT}/{c}-{v}.png'))
