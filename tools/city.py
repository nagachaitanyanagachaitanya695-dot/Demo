# A harbour city at night, modelled and lit in Blender (Cycles). Usage: city.py <pass> <width> <samples> <out>
# Usage: python city.py <base|left|mid|right|mist> <width> <samples> <out.exr>, with the bpy package installed
from mathutils import Vector
PASS, W, SPP, OUT = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
random.seed(2027); R = random.random
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
FRAME_H, FRAME_W = 430.0, 2752.0        # metres seen by the camera at the front row
H = int(W * FRAME_H / FRAME_W)

# ---------- materials ----------
def nodes(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); return m, nt
def N(nt, kind, **kw):
    n = nt.nodes.new(kind)
    for k, v in kw.items(): setattr(n, k, v)
    return n
def math_(nt, op, a, b=None):
    n = N(nt, 'ShaderNodeMath', operation=op)
    for i, v in enumerate((a, b)):
        if v is None: continue
        if isinstance(v, (int, float)): n.inputs[i].default_value = v
        else: nt.links.new(v, n.inputs[i])
    return n.outputs[0]

def facade(name, base, metal, rough, cw, ch, fill_x, fill_y, lit, warm, power):
    """Windows cut by arithmetic: every cell has its own light, colour and brightness."""
    m, nt = nodes(name); L = nt.links.new
    out = N(nt, 'ShaderNodeOutputMaterial'); bsdf = N(nt, 'ShaderNodeBsdfPrincipled')
    geo = N(nt, 'ShaderNodeNewGeometry'); tc = N(nt, 'ShaderNodeTexCoord'); info = N(nt, 'ShaderNodeObjectInfo')
    pos = N(nt, 'ShaderNodeSeparateXYZ'); L(geo.outputs['Position'], pos.inputs[0])
    nrm = N(nt, 'ShaderNodeSeparateXYZ'); L(geo.outputs['Normal'], nrm.inputs[0])
    side = math_(nt, 'GREATER_THAN', math_(nt, 'ABSOLUTE', nrm.outputs[0]), 0.7)
    along = math_(nt, 'ADD', math_(nt, 'MULTIPLY', pos.outputs[0], math_(nt, 'SUBTRACT', 1, side)), math_(nt, 'MULTIPLY', pos.outputs[1], side))
    u = math_(nt, 'DIVIDE', along, cw); v = math_(nt, 'DIVIDE', pos.outputs[2], ch)
    fu, fv = math_(nt, 'FRACT', u), math_(nt, 'FRACT', v)
    glass = math_(nt, 'MULTIPLY', math_(nt, 'LESS_THAN', math_(nt, 'ABSOLUTE', math_(nt, 'SUBTRACT', fu, .5)), fill_x / 2), math_(nt, 'LESS_THAN', math_(nt, 'ABSOLUTE', math_(nt, 'SUBTRACT', fv, .5)), fill_y / 2))
    wall = math_(nt, 'LESS_THAN', math_(nt, 'ABSOLUTE', nrm.outputs[2]), 0.5)
    glass = math_(nt, 'MULTIPLY', glass, wall)
    cell = N(nt, 'ShaderNodeCombineXYZ'); L(math_(nt, 'FLOOR', u), cell.inputs[0]); L(math_(nt, 'FLOOR', v), cell.inputs[1]); L(math_(nt, 'ADD', math_(nt, 'MULTIPLY', info.outputs['Random'], 97), math_(nt, 'MULTIPLY', side, 31)), cell.inputs[2])
    rnd = N(nt, 'ShaderNodeTexWhiteNoise', noise_dimensions='3D'); L(cell.outputs[0], rnd.inputs['Vector'])
    # whole floors and blocks of offices tend to be on or off together
    big = N(nt, 'ShaderNodeCombineXYZ'); L(math_(nt, 'FLOOR', math_(nt, 'DIVIDE', u, 5)), big.inputs[0]); L(math_(nt, 'FLOOR', v), big.inputs[1]); L(info.outputs['Random'], big.inputs[2])
    rb = N(nt, 'ShaderNodeTexWhiteNoise', noise_dimensions='3D'); L(big.outputs[0], rb.inputs['Vector'])
    on = math_(nt, 'LESS_THAN', math_(nt, 'ADD', math_(nt, 'MULTIPLY', rnd.outputs['Value'], .55), math_(nt, 'MULTIPLY', rb.outputs['Value'], .45)), lit)
    col = N(nt, 'ShaderNodeSeparateColor'); L(rnd.outputs['Color'], col.inputs[0])
    ramp = N(nt, 'ShaderNodeValToRGB'); e = ramp.color_ramp.elements
    if warm: e[0].color, e[1].color = (1, .46, .15, 1), (1, .78, .50, 1)
    else: e[0].color, e[1].color = (1, .70, .40, 1), (.62, .80, 1, 1)
    L(col.outputs[1], ramp.inputs[0])
    strength = math_(nt, 'MULTIPLY', math_(nt, 'MULTIPLY', on, glass), math_(nt, 'MULTIPLY', math_(nt, 'ADD', math_(nt, 'POWER', col.outputs[2], 2.2), .12), power if PASS == 'base' else 0))
    mix = N(nt, 'ShaderNodeMix', data_type='RGBA'); L(glass, mix.inputs['Factor']); mix.inputs['A'].default_value = (*base, 1); mix.inputs['B'].default_value = (.018, .024, .036, 1)
    L(mix.outputs['Result'], bsdf.inputs['Base Color'])
    rr = N(nt, 'ShaderNodeMix', data_type='FLOAT'); L(glass, rr.inputs['Factor']); rr.inputs['A'].default_value = rough; rr.inputs['B'].default_value = .10; L(rr.outputs['Result'], bsdf.inputs['Roughness'])
    mm = N(nt, 'ShaderNodeMix', data_type='FLOAT'); L(glass, mm.inputs['Factor']); mm.inputs['A'].default_value = metal; mm.inputs['B'].default_value = 0; L(mm.outputs['Result'], bsdf.inputs['Metallic'])
    bump = N(nt, 'ShaderNodeBump'); bump.inputs['Strength'].default_value = .5; bump.inputs['Distance'].default_value = .5; L(math_(nt, 'SUBTRACT', 1, glass), bump.inputs['Height']); L(bump.outputs[0], bsdf.inputs['Normal'])
    L(ramp.outputs['Color'], bsdf.inputs['Emission Color']); L(strength, bsdf.inputs['Emission Strength']); L(bsdf.outputs[0], out.inputs[0])
    return m
def glow(name, colour, power):
    m, nt = nodes(name); out = N(nt, 'ShaderNodeOutputMaterial'); em = N(nt, 'ShaderNodeEmission'); em.inputs[0].default_value = (*colour, 1); em.inputs[1].default_value = power if PASS == 'base' else 0; nt.links.new(em.outputs[0], out.inputs[0]); return m
def plain(name, colour, metal, rough):
    m, nt = nodes(name); out = N(nt, 'ShaderNodeOutputMaterial'); b = N(nt, 'ShaderNodeBsdfPrincipled'); b.inputs['Base Color'].default_value = (*colour, 1); b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough; nt.links.new(b.outputs[0], out.inputs[0]); return m

FACES = [facade('glass blue', (.05, .07, .10), .8, .28, 3.2, 4.0, .86, .72, .37, False, 1.7), facade('glass bronze', (.12, .08, .05), .9, .32, 3.0, 4.0, .80, .66, .41, True, 1.9),
         facade('stone', (.30, .27, .23), 0, .75, 3.4, 4.2, .46, .56, .43, True, 2.6), facade('concrete', (.22, .23, .25), 0, .7, 4.2, 4.0, .62, .48, .36, True, 2.2),
         facade('white', (.55, .56, .58), 0, .5, 3.6, 4.0, .56, .6, .34, False, 2.0), facade('ribbon', (.09, .10, .12), .7, .35, 9.0, 4.2, .97, .46, .44, False, 1.5)]
STEEL, DARK = plain('steel', (.5, .5, .52), 1, .3), plain('dark', (.02, .02, .025), 0, .6)
GOLD, WHITE, AMBER = glow('crown gold', (1, .62, .22), 5), glow('crown white', (.86, .93, 1), 3.6), glow('lamp', (1, .58, .22), 14)
TEAL, RED, CABLE = glow('crown teal', (.25, .85, 1), 3.4), glow('beacon', (1, .08, .04), 20), glow('cable', (1, .80, .52), 7)

# ---------- building kit ----------
def mesh(name, bm, mat):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new(name, me); me.materials.append(mat); sc.collection.objects.link(o); return o
def prism(x, y, z, w, d, h, mat, sides=4, twist=0, taper=1, cut=0, seg=1, name='part'):
    bm = bmesh.new(); rings = []
    for k in range(seg + 1):
        t = k / seg; a0 = twist * t; s = 1 + (taper - 1) * t; ring = []
        for i in range(sides):
            if sides == 4: px, py = [(-.5, -.5), (.5, -.5), (.5, .5), (-.5, .5)][i]
            else: a = i / sides * math.tau; px, py = math.cos(a) / 2, math.sin(a) / 2
            px, py = px * w * s, py * d * s; ca, sa = math.cos(a0), math.sin(a0)
            zz = z + h * t + (cut * (px / w + .5) if k == seg else 0)
            ring.append(bm.verts.new((x + px * ca - py * sa, y + px * sa + py * ca, zz)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(sides): j = (i + 1) % sides; bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.faces.new(rings[-1]); bm.normal_update()
    return mesh(name, bm, mat)
def edge(x, y, z, w, d, mat, t=.9): # a line of light round the top of a block
    for dx, dy, ww, dd in ((0, -d/2, w, t), (0, d/2, w, t), (-w/2, 0, t, d), (w/2, 0, t, d)): prism(x+dx, y+dy, z, ww+t, dd, t*1.3, mat, name='edge')
def fins(x, y, z, w, d, h, n):
    for i in range(n + 1): prism(x - w/2 + w*i/n, y - d/2 - .5, z, .7, 1.2, h, STEEL, name='fin')

def deco(x, y, h, w, mat=None, crown=None):
    mat = mat or FACES[2]; crown = crown or GOLD; z = 0; ww = w
    for f, s in ((.50, 1), (.22, .78), (.13, .56), (.06, .36)):
        hh = h * f; ww = w * s; prism(x, y, z, ww, ww * .9, hh, mat); z += hh; edge(x, y, z, ww, ww * .9, crown, .8)
    prism(x, y, z, ww * .5, ww * .5, h * .035, crown, 8, taper=.3); z += h * .035; prism(x, y, z, 2.2, 2.2, h * .055, crown, 6, taper=.15); prism(x, y, z + h*.055, 2.4, 2.4, 2.4, RED, 6)
def glasstower(x, y, h, w, d, mat, kind):
    if kind == 0: prism(x, y, 0, w, d, h, mat, cut=w * .7); fins(x, y, 0, w, d, h, 6)
    elif kind == 1: prism(x, y, 0, w, d, h, mat, twist=.9, seg=60, taper=.8); edge(x, y, h, w*.1, d*.1, WHITE)
    elif kind == 2: prism(x, y, 0, w, w, h, mat, sides=28); prism(x, y, h, w*.82, w*.82, h*.035, WHITE, 28); prism(x, y, h*1.035, w*.8, w*.8, 5, DARK, 28)
    elif kind == 3: prism(x, y, 0, w, d, h * .72, mat); prism(x + w*.12, y, h*.72, w*.74, d*.8, h*.28, mat); edge(x, y, h*.72, w, d, TEAL); edge(x + w*.12, y, h, w*.74, d*.8, WHITE)
    elif kind == 4: prism(x, y, 0, w, d, h, mat, taper=.52, seg=1); prism(x, y, h, 3, 3, h*.16, STEEL, 6, taper=.2); prism(x, y, h*1.16, 2.6, 2.6, 2.6, RED, 6)
    else:
        prism(x - w*.3, y, 0, w*.42, d, h, mat); prism(x + w*.3, y, 0, w*.42, d, h * .93, mat); prism(x, y, h*.55, w*.3, d*.5, 9, WHITE); edge(x - w*.3, y, h, w*.42, d, GOLD); edge(x + w*.3, y, h*.93, w*.42, d, GOLD)
def block(x, y, h, w, d):
    m = random.choice(FACES); prism(x, y, 0, w, d, h, m); r = R()
    if r < .35: prism(x + (R()-.5)*w*.3, y, h, w*.5, d*.5, 6 + R()*14, m)
    elif r < .5: prism(x, y, h, w*.3, d*.3, 5, DARK); prism(x, y, h+5, 1, 1, 18 + R()*20, STEEL, 5, taper=.3); 
    if R() < .22: edge(x, y, h, w, d, random.choice((GOLD, WHITE, TEAL)), .7)
    if R() < .5: prism(x + w*.25, y - d*.2, h, w*.22, d*.25, 4, DARK)

# ---------- the skyline: heroes in the middle so a phone sees them, the rest falls away to both sides ----------
deco(-40, 150, 372, 58); glasstower(96, 90, 300, 46, 46, FACES[0], 1); glasstower(-150, 60, 262, 44, 44, FACES[1], 2)
glasstower(196, 170, 330, 54, 48, FACES[5], 4); glasstower(-262, 170, 286, 60, 44, FACES[0], 0); glasstower(24, 20, 196, 48, 40, FACES[1], 3); glasstower(300, 80, 232, 74, 40, FACES[5], 5)
glasstower(-86, 10, 168, 40, 38, FACES[4], 3); deco(410, 190, 262, 46, FACES[4], WHITE); glasstower(-400, 90, 214, 46, 46, FACES[5], 1); glasstower(-520, 180, 250, 52, 46, FACES[0], 3); glasstower(560, 120, 206, 50, 50, FACES[1], 2)
glasstower(720, 200, 238, 50, 46, FACES[0], 0); glasstower(-700, 120, 196, 48, 48, FACES[1], 4); deco(-860, 200, 214, 44, FACES[2], GOLD); glasstower(900, 140, 176, 46, 46, FACES[5], 3)
hill = lambda x, m, s: math.exp(-((x - m) ** 2) / (2 * s * s))
def height(x): return 30 + 120*hill(x, 0, 330) + 60*hill(x, -640, 190) + 70*hill(x, 700, 210) + 26*hill(x, 1200, 160)
for y0, k, step in ((14, .52, 38), (75, .80, 42), (140, 1.0, 44), (215, 1.12, 46), (310, 1.25, 50), (430, 1.35, 56)):
    x = -1560
    while x < 1560:
        w = 20 + R() * 26
        if y0 > 14 or R() < .8: block(x, y0 + (R()-.5)*30, max(14, height(x) * k * (.45 + R() * .75)), w, 20 + R() * 22)
        x += w * .5 + step * (.55 + R() * .5)

# ---------- waterfront, bridge, hills ----------
prism(0, -12, 0, 3400, 26, 3.2, DARK, name='quay')
for i in range(-85, 86): prism(i * 19 + R()*2, -24, 3.2, .5, .5, 7, STEEL, 5); prism(i * 19, -24, 10, 1.5, 1.5, 1.5, AMBER, 6)
def bridge(x0, x1, y, tall):
    n = 60; deck = 34
    prism((x0+x1)/2, y, deck, abs(x1-x0), 12, 4, DARK); towers = (x0 + (x1-x0)*.24, x0 + (x1-x0)*.76)
    for tx in towers:
        for s in (-7, 7): prism(tx, y + s, 0, 7, 5, tall, FACES[3], taper=.7)
        prism(tx, y, tall*.78, 6, 14, 6, STEEL); prism(tx, y, tall, 7, 19, 2, GOLD); prism(tx, y, tall+2, 3, 3, 3, RED, 6)
    span = towers[1] - towers[0]
    for i in range(n + 1):
        t = i / n; x = x0 + (x1 - x0) * t
        if t < .24: z = deck + 6 + (tall - deck - 6) * (t / .24) ** 1.6
        elif t > .76: z = deck + 6 + (tall - deck - 6) * ((1 - t) / .24) ** 1.6
        else: q = (t - .5) / .26; z = deck + 14 + (tall - deck - 14) * q * q
        prism(x, y - 7, z, 1.7, 1.7, 1.7, CABLE, 6); prism(x, y - 7, deck + 4, .35, .35, max(.1, z - deck - 4), STEEL, 4); prism(x, y - 7, deck + 4, 1.2, 1.2, 1.2, AMBER, 6)
bridge(640, 1500, -150, 150); bridge(-1560, -760, 40, 128)
def boat(x, y, n):
    prism(x, y, -.5, n, 9, 5, FACES[4], taper=1.12); prism(x - n*.08, y, 4.5, n*.6, 7, 3.4, FACES[4]); prism(x - n*.12, y, 7.9, n*.34, 5, 3, FACES[4]); prism(x - n*.1, y, 10, .5, .5, n*.55, STEEL, 5)
    for i in range(15):
        t = i / 14; top = 10 + n*.55; z = 5 + (top - 5) * (1 - abs(t*2 - 1)); prism(x - n*.5 + n*t*.96, y - 4, z, 1, 1, 1, CABLE, 6)
for x, y, n in ((-228, -120, 44), (118, -170, 36), (330, -110, 52), (-470, -150, 38), (560, -190, 46), (-900, -130, 50), (1040, -260, 44)): boat(x, y, n)
bm = bmesh.new(); prev = None
for i in range(161): # hills behind everything
    x = -2400 + i * 30; z = 70 + 58*math.sin(i*.09+1) + 32*math.sin(i*.23) + 10*math.sin(i*.7); a, b = bm.verts.new((x, 1500, -5)), bm.verts.new((x, 1500, max(8, z)))
    if prev: bm.faces.new((prev[0], a, b, prev[1]))
    prev = (a, b)
mesh('hills', bm, plain('hill', (.03, .04, .06), 0, 1))
water = prism(0, -900, -6, 6000, 1900, 6, plain('water', (.004, .008, .014), 0, .08)); ground = prism(0, 700, -6, 6000, 1500, 6, DARK)

# ---------- camera: standing on the far shore, horizon at the very bottom of the picture ----------
cam = bpy.data.cameras.new('cam'); co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co); sc.camera = co
D = 1500.0; co.location = (0, -D, 9); co.rotation_euler = (math.pi / 2, 0, 0); cam.sensor_width = 36; cam.lens = 36 * D / FRAME_W; cam.clip_end = 6000; cam.shift_y = (FRAME_H / 2 - 9) / FRAME_W

# ---------- light ----------
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (.10, .16, .34, 1); bg.inputs[1].default_value = .05 if PASS == 'base' else 0
def lamp(kind, loc, power, colour, size): l = bpy.data.lights.new('l', kind); l.energy = power; l.color = colour; setattr(l, 'shadow_soft_size', size) if kind == 'POINT' else setattr(l, 'angle', size); o = bpy.data.objects.new('l', l); o.location = loc; sc.collection.objects.link(o); return o
if PASS == 'base':
    s = lamp('SUN', (0, 0, 0), .10, (.62, .74, 1), .03); s.rotation_euler = (math.radians(48), 0, math.radians(-38))
    for i in range(150): lamp('POINT', ((R()-.5)*2900, 30 + R()*420, 7), 1.5e5 * (.4 + R()), (1, .50 + R()*.18, .20 + R()*.12), 3)
elif PASS != 'mist': # white light from where fireworks open: left, middle, right. The page colours it live.
    lamp('POINT', ({'left': -620, 'mid': 0, 'right': 620}[PASS], -210, 520), 9e7, (1, 1, 1), 60)

# ---------- render ----------
if PASS == 'mist':
    m, nt = nodes('far'); out = N(nt, 'ShaderNodeOutputMaterial'); em = N(nt, 'ShaderNodeEmission'); cd = N(nt, 'ShaderNodeCameraData')
    nt.links.new(math_(nt, 'DIVIDE', math_(nt, 'SUBTRACT', cd.outputs['View Z Depth'], 1350), 1300), em.inputs[1]); em.inputs[0].default_value = (1, 1, 1, 1); nt.links.new(em.outputs[0], out.inputs[0]); sc.view_layers[0].material_override = m; bg.inputs[1].default_value = 0
r = sc.render; r.engine = 'CYCLES'; r.resolution_x, r.resolution_y, r.resolution_percentage = W, H, 100; r.film_transparent = True; r.threads_mode = 'FIXED'; r.threads = 3
c = sc.cycles; c.samples = SPP; c.use_adaptive_sampling = True; c.adaptive_threshold = .02; c.use_denoising = PASS != 'mist'; c.max_bounces = 5; c.diffuse_bounces = 3; c.glossy_bounces = 3; c.sample_clamp_indirect = 6; c.caustics_reflective = c.caustics_refractive = False
water.visible_camera = False; ground.visible_camera = False
sc.view_settings.view_transform = 'Raw'
sc.world.mist_settings.start = 1400; sc.world.mist_settings.depth = 1700; sc.view_layers[0].use_pass_mist = True
ims = r.image_settings; ims.file_format = 'OPEN_EXR'; ims.color_mode = 'RGBA'; ims.color_depth = '16'
r.filepath = OUT; bpy.ops.render.render(write_still=True); print('done', PASS, W, H, len(bpy.data.objects))
