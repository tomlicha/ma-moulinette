"""Têtes des avatars à partir des bases « Human Base Meshes » (CC0) : proportions, peinture, yeux, cils, cheveux.

    blender -b --factory-startup --python-exit-code 1 --python head.py -- <bundle.blend> <m|f> <dossier> <nom> [export]

Sans `export` : trois rendus (<nom>-34, -face, -gros) et le .blend dans <dossier>, pour juger un réglage.
Avec `export` : les pièces brutes (peau, cheveux, cils) dans ce dossier, que ../import.ts réduit en head-<m|f>.glb.
Mode d'emploi complet : ../README.md.

Repère de travail (« local ») : x vers la gauche du personnage, f vers l'avant, z vers le haut, origine entre les
deux centres des yeux, en mètres.
"""
import bpy, bmesh, sys, math, random
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

args = sys.argv[sys.argv.index('--') + 1:]
BLEND, WHO, OUT, TAG = args[:4]
random.seed(7)
np.random.seed(7)

CFG = {
    'm': dict(head='GEO-head_animation_realistic', eye_scale=1.135, jaw=-0.0025, chin=0.0058, nose_narrow=0.86,
              smile=0.0056, lip_full=0.0002, skin=(218, 160, 130), lip=(184, 108, 90), brow=(92, 40, 20),
              brow_h=0.0116, hair=(98, 54, 30), iris=(64, 122, 134), fshift=0.0, eye_falloff=(0.015, 0.050), mouth_z=-0.0728, mouth_half=0.0262, nose_z=-0.035, nostril=(-0.0475, 0.026),
              brow_z=0.0126, brow_arch=0.0024, brow_in=0.0095, lash=1.0, neck_z=-0.172),
    'f': dict(head='GEO-body_female_realistic', eye_scale=1.21, jaw=-0.001, chin=0.001, nose_narrow=0.88,
              smile=0.0048, lip_full=0.0024, skin=(222, 162, 134), lip=(194, 100, 92), brow=(84, 42, 22),
              brow_h=0.0094, hair=(108, 58, 30), iris=(122, 80, 42), fshift=0.010, eye_falloff=(0.018, 0.062), mouth_z=-0.0648, mouth_half=0.0245,
              nose_z=-0.032, nostril=(-0.0415, 0.034), brow_z=0.0172, brow_arch=0.0062, brow_in=0.0105, lash=2.0, neck_z=-0.172),
}[WHO]

bpy.ops.wm.open_mainfile(filepath=BLEND)
NAME = CFG['head']
keep = [o for o in bpy.data.objects if o.type == 'MESH' and (o.name == NAME or o.name.startswith(NAME + '.'))]
for o in list(bpy.data.objects):
    if o not in keep:
        bpy.data.objects.remove(o, do_unlink=True)
scene = bpy.context.scene
head = bpy.data.objects[NAME]
for o in keep:
    if o.name not in scene.collection.all_objects:
        scene.collection.objects.link(o)
    o.hide_render = False
    o.hide_viewport = False


def world(o):
    return [o.matrix_world @ v.co for v in o.data.vertices]


# Maillage évalué (multires au maximum, puis une subdivision) rendu définitif.
for md in head.modifiers:
    if md.type == 'MULTIRES':
        md.levels = md.render_levels = md.total_levels if WHO == 'm' else 2
if WHO == 'm':
    sub = head.modifiers.new('sub', 'SUBSURF')
    sub.levels = sub.render_levels = 1
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
mesh = bpy.data.meshes.new_from_object(head.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
head.modifiers.clear()
head.data = mesh

def is_eyeball(o):
    return '.sclera.' in o.name or '.eye.' in o.name


eyes_c = {}
for o in keep:
    if is_eyeball(o):
        p = world(o)
        lo = Vector((min(q.x for q in p), min(q.y for q in p), min(q.z for q in p)))
        hi = Vector((max(q.x for q in p), max(q.y for q in p), max(q.z for q in p)))
        eyes_c[o.name[-1]] = (lo + hi) / 2
ORIGIN = (eyes_c['L'] + eyes_c['R']) / 2
EYE_X = abs(eyes_c['L'].x - ORIGIN.x)


def to_local(w):
    return np.array([w.x - ORIGIN.x, ORIGIN.y - w.y, w.z - ORIGIN.z])


def to_world(l):
    return Vector((ORIGIN.x + l[0], ORIGIN.y - l[1], ORIGIN.z + l[2]))


if WHO == 'f':
    bm = bmesh.new()
    bm.from_mesh(head.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if to_local(head.matrix_world @ v.co)[2] < -0.25 or abs(to_local(head.matrix_world @ v.co)[0]) > 0.17], context='VERTS')
    bm.to_mesh(head.data)
    bm.free()
    # Les îlots restants remplissent la texture.
    uv = head.data.uv_layers['UVMap'].data
    U = np.array([d.uv for d in uv])
    lo, span = U.min(0), (U.max(0) - U.min(0)).max()
    for d in uv:
        d.uv = ((d.uv[0] - lo[0]) / span, (d.uv[1] - lo[1]) / span)


def smooth(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def gauss(*d):
    return np.exp(-sum(np.square(v) for v in d))


# ---------- Proportions ----------
def deform(P):
    """P : (n, 3) local. Renvoie les points déplacés."""
    Q = P.copy()
    x, f, z = P[:, 0], P[:, 1] - CFG['fshift'], P[:, 2]
    ax, side = np.abs(x), np.where(x >= 0, 1.0, -1.0)
    # Yeux plus grands : paupières et globes agrandis autour de chaque centre.
    s = CFG['eye_scale'] - 1
    for sx in (1, -1):
        c = np.array([sx * EYE_X, 0.0, 0.0])
        d = P - c
        r = np.linalg.norm(d * np.array([1.0, 1.0, 1.15]), axis=1)
        w = 1 - smooth(*CFG['eye_falloff'], r)
        Q += d * (s * w)[:, None] * np.array([1.0, 0.45, 1.0])
    # Nez plus fin.
    w = gauss((ax / 0.022), (z + 0.031) / 0.022) * smooth(0.012, 0.022, f)
    Q[:, 0] -= x * (1 - CFG['nose_narrow']) * w
    Q[:, 2] -= 0.0014 * gauss(ax / 0.014, (z + 0.035) / 0.012) * smooth(0.022, 0.034, f)
    # Mâchoire plus marquée, menton affirmé.
    Q[:, 0] += side * CFG['jaw'] * gauss((ax - 0.055) / 0.022, (z + 0.088) / 0.022, (f + 0.035) / 0.04)
    Q[:, 1] += CFG['chin'] * gauss(ax / 0.022, (z + 0.102) / 0.016) * smooth(-0.02, 0.0, f)
    # Sourire détendu : les commissures montent et les joues se remplissent un peu.
    w = gauss((ax - 0.025) / 0.011, (z - CFG['mouth_z']) / 0.010) * smooth(-0.015, 0.0, f)
    Q[:, 2] += CFG['smile'] * w
    Q[:, 0] += side * 0.0008 * w
    Q[:, 1] += 0.0016 * gauss((ax - 0.040) / 0.018, (z + 0.040) / 0.016) * smooth(-0.04, -0.01, f)
    if WHO == 'm':
        # Arcade sourcilière, arête du nez, menton large et cou.
        Q[:, 1] += 0.0032 * gauss((z - 0.019) / 0.010, (ax - 0.022) / 0.030) * smooth(-0.02, 0.0, f)
        Q[:, 1] += 0.0032 * gauss(ax / 0.008, (z + 0.014) / 0.024) * smooth(0.012, 0.022, f)
        Q[:, 1] += 0.0014 * gauss(ax / 0.011, (z + 0.035) / 0.010) * smooth(0.022, 0.032, f)
        Q[:, 0] += side * 0.0035 * gauss((ax - 0.022) / 0.012, (z + 0.102) / 0.014) * smooth(-0.025, -0.005, f)
        neck = smooth(-0.118, -0.142, z) * (1 - smooth(-0.165, -0.19, z))
        Q[:, 0] += x * 0.02 * neck
    # Plans du visage : creux sous la pommette, pommette sortie, bord de mâchoire net.
    hollow = 1.0 if WHO == 'm' else -0.05
    w = hollow * gauss((ax - 0.046) / 0.014, (z + 0.062) / 0.015) * smooth(-0.05, -0.02, f)
    Q[:, 1] -= 0.0042 * w
    Q[:, 0] -= side * 0.0022 * w
    w = (1.0 if WHO == 'm' else 0.3) * gauss((ax - 0.056) / 0.013, (z + 0.026) / 0.012) * smooth(-0.05, -0.025, f)
    Q[:, 0] += side * 0.0024 * w
    Q[:, 1] += 0.0012 * w
    under = gauss((ax - 0.036) / 0.016, (z + 0.122) / 0.012) * smooth(-0.075, -0.03, f)
    Q[:, 0] -= side * 0.003 * under
    Q[:, 1] -= 0.003 * under
    # Paupières : celle du haut un peu levée, celle du bas un peu remontée (le regard qui sourit).
    for sx in (1, -1):
        ex = x - sx * EYE_X
        near = gauss(ex / 0.013, (f - 0.001) / 0.014)
        Q[:, 2] += -0.0006 * near * gauss((z - 0.0075) / 0.0045) + 0.0008 * near * gauss((z + 0.0075) / 0.0045)
    # Bouche un peu plus large.
    Q[:, 0] += side * 0.0014 * gauss((ax - 0.026) / 0.010, (z - CFG['mouth_z']) / 0.009) * smooth(-0.015, 0.0, f)
    if WHO == 'f':
        low = smooth(-0.022, -0.075, z) * smooth(-0.14, -0.11, z)
        Q[:, 2] += 0.0045 * low
        Q[:, 0] -= x * 0.09 * smooth(-0.055, -0.095, z) * smooth(-0.135, -0.11, z) * smooth(-0.06, -0.02, f)
        w = gauss((ax - 0.038) / 0.022, (z + 0.042) / 0.022) * smooth(-0.04, -0.01, f)
        Q[:, 1] += 0.0008 * w
        tip = gauss(ax / 0.016, (z + 0.030) / 0.014) * smooth(0.02, 0.033, f)
        Q[:, 1] -= 0.0022 * tip
        Q[:, 2] += 0.0012 * tip
        Q[:, 0] -= x * 0.045 * smooth(-0.118, -0.142, z) * (1 - smooth(-0.165, -0.19, z))
    # Lèvres un peu plus pleines.
    w = gauss(ax / 0.018, (z - CFG['mouth_z']) / 0.009) * smooth(0.0, 0.015, f)
    Q[:, 1] += CFG['lip_full'] * w
    return Q


for o in keep:
    pts = np.array([to_local(p) for p in world(o)])
    if o is head:
        moved = deform(pts)
    else:
        sx = 1 if o.name.endswith('L') else -1
        c = np.array([sx * EYE_X, 0.0, 0.0])
        moved = c + (pts - c) * CFG['eye_scale']
        moved[:, 1] -= 0.0017  # l'œil agrandi recule pour rester sous les paupières
    inv = o.matrix_world.inverted()
    for v, p in zip(o.data.vertices, moved):
        v.co = inv @ to_world(p)
    o.data.update()
    for poly in o.data.polygons:
        poly.use_smooth = True
if head.data.has_custom_normals:
    bpy.context.view_layer.objects.active = head
    bpy.ops.mesh.customdata_custom_splitnormals_clear()
head.data.update()

HP = np.array([to_local(p) for p in world(head)])

# ---------- Peinture de la peau (texture) ----------
SIZE = 2048


def position_map():
    me = head.data
    me.calc_loop_triangles()
    uv = me.uv_layers['UVMap'].data
    pos = np.zeros((SIZE, SIZE, 3))
    nor = np.zeros((SIZE, SIZE, 3))
    mask = np.zeros((SIZE, SIZE), bool)
    R = head.matrix_world.to_3x3()
    N = np.array([(lambda n: (n.x, -n.y, n.z))((R @ v.normal).normalized()) for v in me.vertices])
    for t in me.loop_triangles:
        U = np.array([uv[l].uv for l in t.loops]) * SIZE - 0.5
        lo = np.maximum(np.floor(U.min(0) - 1).astype(int), 0)
        hi = np.minimum(np.ceil(U.max(0) + 1).astype(int), SIZE - 1)
        if hi[0] < lo[0] or hi[1] < lo[1]:
            continue
        gx, gy = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
        a, b, c = U
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-9:
            continue
        w0 = ((b[1] - c[1]) * (gx - c[0]) + (c[0] - b[0]) * (gy - c[1])) / den
        w1 = ((c[1] - a[1]) * (gx - c[0]) + (a[0] - c[0]) * (gy - c[1])) / den
        w2 = 1 - w0 - w1
        eps = -0.08
        inside = (w0 >= eps) & (w1 >= eps) & (w2 >= eps)
        core = (w0 >= -1e-4) & (w1 >= -1e-4) & (w2 >= -1e-4)
        put = inside & (core | ~mask[gy, gx])
        if not put.any():
            continue
        vi = list(t.vertices)
        W = np.stack([w0[put], w1[put], w2[put]], 1)
        pos[gy[put], gx[put]] = W @ HP[vi]
        nor[gy[put], gx[put]] = W @ N[vi]
        mask[gy[put], gx[put]] = True
    return pos, nor, mask


def col(c):
    return np.array(c, float) / 255


def paint(img, color, alpha):
    a = np.clip(alpha, 0, 1)[..., None]
    img[:] = img * (1 - a) + col(color) * a


def value_noise(x, y, scale, seed):
    rng = np.random.default_rng(seed)
    T = rng.random((256, 256))
    u, v = x / scale, y / scale
    i, j = np.floor(u).astype(int), np.floor(v).astype(int)
    fu, fv = u - i, v - j
    fu, fv = fu * fu * (3 - 2 * fu), fv * fv * (3 - 2 * fv)
    a, b = T[i % 256, j % 256], T[(i + 1) % 256, j % 256]
    c, d = T[i % 256, (j + 1) % 256], T[(i + 1) % 256, (j + 1) % 256]
    return (a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + d * fu) * fv


S = CFG['eye_scale']


def skin_colour(pos):
    """Couleur sRGB (0..1) de la peau aux points `pos` (..., 3) du repère local."""
    x, f, z = pos[..., 0], pos[..., 1] - CFG['fshift'], pos[..., 2]
    ax = np.abs(x)
    front = smooth(-0.03, -0.012, f)
    img = np.zeros(pos.shape) + col(CFG['skin'])
    # Teint : chaleur sur les joues, le nez et les oreilles, front plus clair, bas du visage à peine plus gris.
    paint(img, (224, 128, 112), 0.46 * gauss((ax - 0.042) / 0.020, (z + 0.038) / 0.017) * front)
    paint(img, (226, 138, 122), 0.34 * gauss(ax / 0.012, (z + 0.034) / 0.012) * smooth(0.02, 0.03, f))
    paint(img, (222, 132, 122), 0.40 * gauss((ax - 0.074) / 0.014, (z + 0.015) / 0.035, (f + 0.085) / 0.03))
    paint(img, (244, 204, 180), 0.35 * gauss(ax / 0.04, (z - 0.05) / 0.025) * front)
    if WHO == 'm':
        shade = gauss(ax / 0.05, (z + 0.092) / 0.028) * front * (1 - gauss(ax / 0.03, (z + 0.074) / 0.012))
        paint(img, (170, 132, 122), 0.10 * shade)
    img *= 1 + (value_noise(x * 1000, z * 1000 + f * 1000, 3.5, 3) - 0.5)[..., None] * 0.018

    # Creux de la paupière et contour des yeux.
    for sx in (1, -1):
        ex = x - sx * EYE_X
        paint(img, (160, 90, 74), 0.55 * gauss(ex / 0.018, (z - 0.0105 + ex * ex * 9) / 0.0032) * front)
        paint(img, (178, 112, 96), 0.30 * gauss((ex + sx * 0.012) / 0.008, (z - 0.004) / 0.008) * front)  # coin intérieur, à côté du nez
        paint(img, (196, 124, 112), 0.25 * gauss(ex / 0.018, (z + 0.012) / 0.005) * front)
    # Bord des paupières : un trait sombre là où la peau touche le globe.
    S = CFG['eye_scale']
    for sx in (1, -1):
        d = np.sqrt((x - sx * EYE_X) ** 2 + (pos[..., 1] + 0.0017) ** 2 + z ** 2) - 0.012 * S
        edge = 1 - smooth(0.0007, 0.0021, d)
        up = smooth(-0.001, 0.0025, z)
        paint(img, (58, 30, 22), edge * up * front * 0.95)
        paint(img, (150, 84, 74), edge * (1 - up) * front * 0.55)

    # Lèvres : contour en arc de Cupidon, commissures relevées.
    half, line0 = CFG['mouth_half'] + 0.0012, CFG['mouth_z']
    u = np.clip(ax / half, 0, 1)
    line = line0 + CFG['smile'] * u ** 2 - 0.0007 * gauss(ax / 0.005)
    top = line + (0.0064 + 0.0016 * gauss((ax - 0.0072) / 0.0055) + CFG['lip_full'] * 0.6) * (1 - u ** 2.2)
    bot = line - (0.0088 + CFG['lip_full']) * (1 - u ** 2.6) ** 0.8
    lips = smooth(-0.0005, 0.0007, np.minimum(top - z, z - bot)) * (1 - smooth(half - 0.0025, half + 0.0005, ax)) * smooth(-0.005, 0.004, f)
    paint(img, CFG['lip'], lips * 0.8)
    paint(img, (170, 82, 80), lips * smooth(line - 0.0005, line + 0.0012, z) * 0.55)  # lèvre du haut plus soutenue
    paint(img, (240, 170, 158), lips * gauss(ax / 0.010, (z - line + 0.0052) / 0.0022) * 0.55)  # reflet en bas
    paint(img, (112, 48, 46), gauss((z - line) / 0.0008) * (1 - smooth(half - 0.004, half + 0.0004, ax)) * smooth(-0.008, 0.002, f) * 0.95)

    # Sourcils : un arc épais, plein côté nez, effilé vers la tempe, avec le sens du poil.
    t = (ax - CFG['brow_in']) / 0.047
    tc = np.clip(t, 0, 1)
    yc = CFG['brow_z'] + CFG['brow_arch'] * np.sin(np.pi * np.clip(tc / 1.35, 0, 1)) - 0.0028 * tc ** 3
    th = CFG['brow_h'] * (1 - 0.68 * tc ** 1.5) * np.sqrt(np.clip((t + 0.04) / 0.14, 0, 1)) * np.sqrt(np.clip((1.02 - t) / 0.14, 0, 1))
    stroke = value_noise((x * np.sign(x + 1e-9)) * 1000 - z * 700, z * 1000 + ax * 300, 1.1, 11)
    d = np.abs(z - yc + (stroke - 0.5) * 0.0006)
    brow = (1 - smooth(th / 2 - 0.0004, th / 2 + 0.0004, d)) * (th > 0.0004) * front
    paint(img, CFG['brow'], brow * (0.86 + 0.14 * value_noise(ax * 1000 * 1.0 - z * 900, z * 1000, 0.55, 5)))
    # Ombre des narines.
    paint(img, (108, 52, 44), gauss((ax - 0.0072) / 0.0038, (z - CFG['nostril'][0]) / 0.0022, (pos[..., 1] - CFG['nostril'][1]) / 0.008) * 0.8)
    return img


pos, nor, mask = position_map()
img = skin_colour(pos)

# Marge autour des îlots UV.
for _ in range(6):
    for axis, step in ((0, 1), (0, -1), (1, 1), (1, -1)):
        near = np.roll(mask, step, axis)
        fill = near & ~mask
        img[fill] = np.roll(img, step, axis)[fill]
        mask = mask | fill

tex = bpy.data.images.new('skin', SIZE, SIZE, alpha=True)
rgba = np.ones((SIZE, SIZE, 4), np.float32)
rgba[..., :3] = np.clip(img, 0, 1)
tex.pixels.foreach_set(rgba.ravel())
tex.filepath_raw = f'{OUT}/{TAG}-skin.png'
tex.file_format = 'PNG'
tex.save()


# ---------- Matières ---------- #
def lin(c):
    return tuple((v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4) for v in (np.array(c) / 255)) + (1,)


def mat(name, rgb=None, rough=0.5, image=None, emit=0.0, spec=0.4):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = rough
    b.inputs['Specular IOR Level'].default_value = spec
    if rgb is not None:
        b.inputs['Base Color'].default_value = lin(rgb)
        if emit:
            b.inputs['Emission Color'].default_value = lin(rgb)
            b.inputs['Emission Strength'].default_value = emit
    if image is not None:
        n = nt.nodes.new('ShaderNodeTexImage')
        n.image = image
        nt.links.new(n.outputs['Color'], b.inputs['Base Color'])
    return m


def vmat(name, rough):
    m = mat(name, rough=rough)
    a = m.node_tree.nodes.new('ShaderNodeAttribute')
    a.attribute_name = 'c'
    m.node_tree.links.new(a.outputs['Color'], m.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
    return m


def set_mat(o, m):
    o.data.materials.clear()
    o.data.materials.append(m)


def vcolor(o, fn):
    a = o.data.color_attributes.new('c', 'FLOAT_COLOR', 'POINT')
    for i, v in enumerate(o.data.vertices):
        a.data[i].color = lin(fn(to_local(o.matrix_world @ v.co)))


set_mat(head, mat('skin', image=tex, rough=0.55, spec=0.3))

# ---------- Yeux ---------- #
for o in keep:
    if o is head:
        continue
    sx = 1 if o.name.endswith('L') else -1
    if is_eyeball(o):
        set_mat(o, mat('white' + o.name, (226, 222, 220), 0.25))
    else:
        o.hide_render = True


def disc(name, centre, radius, rings, colour_of, material, bulge):
    """Calotte posée sur le globe : `colour_of(k)` pour k de 0 (centre) à 1 (bord)."""
    bm = bmesh.new()
    n = 48
    R = 0.012 * S
    pts = []
    for i in range(rings + 1):
        r = radius * i / rings
        row = []
        for j in range(n):
            a = 2 * math.pi * j / n
            dx, dz = r * math.cos(a), r * math.sin(a)
            fwd = math.sqrt(max(R * R - dx * dx - dz * dz, 0)) + bulge
            row.append(bm.verts.new(to_world((centre[0] + dx, centre[1] + fwd, centre[2] + dz))))
        pts.append(row)
    for i in range(rings):
        for j in range(n):
            q = [pts[i][j], pts[i][(j + 1) % n], pts[i + 1][(j + 1) % n], pts[i + 1][j]]
            if i == 0:
                q = [pts[0][0], pts[1][(j + 1) % n], pts[1][j]]
            try:
                bm.faces.new(q)
            except ValueError:
                pass
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    set_mat(o, material)
    a = o.data.color_attributes.new('c', 'FLOAT_COLOR', 'POINT')
    for i, v in enumerate(me.vertices):
        l = to_local(v.co)
        k = math.hypot(l[0] - centre[0], l[2] - centre[2]) / radius
        ang = math.atan2(l[2] - centre[2], l[0] - centre[0])
        a.data[i].color = lin(colour_of(k, ang))
    for p in me.polygons:
        p.use_smooth = True
    return o


IR = 0.0070 if WHO == 'm' else 0.0074
iris_base = np.array(CFG['iris'], float)


def iris_colour(k, ang):
    if k < 0.4:
        return (12, 12, 14)
    streak = 1 + 0.16 * math.sin(ang * 23) * math.sin(ang * 9 + 1.3)
    shade = 1.28 - 0.55 * max(0, k - 0.4) / 0.6
    if math.sin(ang) > 0:
        shade *= 1 - 0.38 * math.sin(ang) * k  # ombre de la paupière
    c = iris_base * shade * streak
    if k > 0.86:
        c = c * 0.42
    return tuple(np.clip(c, 0, 255))


eye_mat = vmat('iris', 0.12)
for sx in (1, -1):
    c = (sx * (EYE_X - 0.0006), -0.0017, -0.0002)
    disc(f'iris{sx}', c, IR, 14, iris_colour, eye_mat, 0.00025)
    g = (sx * EYE_X - 0.0006 + 0.0021, -0.0017, 0.0024)
    disc(f'glint{sx}', g, 0.0012, 2, lambda k, a: (255, 255, 255), mat(f'glint{sx}', (255, 255, 255), 0.3, emit=1.2), 0.0007)

def tube(name, pts, radii, colour, material, M=8):
    verts, faces = [], []
    n = len(pts)
    for i, p in enumerate(pts):
        tan = pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]
        tan /= np.linalg.norm(tan) + 1e-12
        a = np.cross(tan, np.array([0.0, 1.0, 0.0]))
        a /= np.linalg.norm(a) + 1e-12
        b = np.cross(a, tan)
        for j in range(M):
            t = 2 * math.pi * j / M
            verts.append(p + (a * math.cos(t) + b * math.sin(t)) * radii[i])
    for i in range(n - 1):
        for j in range(M):
            q, r = i * M + j, i * M + (j + 1) % M
            faces.append((q, r, r + M, q + M))
    faces.append(tuple(range(M)))
    faces.append(tuple((n - 1) * M + j for j in range(M)))
    me = bpy.data.meshes.new(name)
    me.from_pydata([to_world(v) for v in verts], [], faces)
    me.update()
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    set_mat(o, material)
    return o


lash_mat = mat('lash', (52, 28, 20), 0.6, spec=0.1)
for sx in (1, -1):
    e = HP - np.array([sx * EYE_X, -0.0017, 0.0])
    d = np.linalg.norm(e, axis=1) - 0.012 * S
    rim = HP[(np.abs(d) < 0.0016) & (e[:, 2] > -0.0005) & (HP[:, 1] > -0.006)]
    xs, zs, fs_ = [], [], []
    edges = np.linspace(-0.0146, 0.0146, 15)
    for a, b in zip(edges, edges[1:]):
        sel = rim[(rim[:, 0] - sx * EYE_X >= a) & (rim[:, 0] - sx * EYE_X < b)]
        if len(sel):
            low = sel[np.argmin(sel[:, 2])]
            xs.append(low[0])
            zs.append(low[2])
            fs_.append(sel[:, 1].max())
    for arr in (zs, fs_):
        for _ in range(2):
            arr[1:-1] = [(arr[i - 1] + 2 * arr[i] + arr[i + 1]) / 4 for i in range(1, len(arr) - 1)]
    pts = [np.array([x_, f_ + 0.0004, z_ + 0.0003]) for x_, z_, f_ in zip(xs, zs, fs_)]
    outer = [sx * (p[0] - sx * EYE_X) / 0.0158 for p in pts]  # -1 côté nez, 1 côté tempe
    radii = [CFG['lash'] * (0.00035 + 0.00075) * 0 + CFG['lash'] ** 0.6 * (0.00035 + 0.00075 * max(0.0, 1 - (o_ - 0.25) ** 2 / 1.3)) for o_ in outer]
    radii = [r * min(1.0, 0.25 + 0.3 * min(i, len(radii) - 1 - i)) for i, r in enumerate(radii)]
    tube(f'lash{sx}', pts, radii, None, lash_mat)

# ---------- Cheveux ---------- #
bvh = BVHTree.FromPolygons([tuple(to_local(p)) for p in world(head)], [list(p.vertices) for p in head.data.polygons])


def nearest(p):
    loc, n, _, _ = bvh.find_nearest(Vector(p))
    return np.array(loc), -np.array(n.normalized())


def keys(table, a):
    for (a0, v0), (a1, v1) in zip(table, table[1:]):
        if a <= a1:
            return v0 + (v1 - v0) * float(smooth(a0, a1, a))
    return table[-1][1]


CENTRE = np.array([0.0, -0.078 + CFG['fshift'], 0.0])
# Hauteur de la lisière (au-dessus des yeux) selon l'angle autour de la tête : 0 devant, pi derrière.
HAIRLINE = [(0, 0.070), (0.45, 0.071), (0.62, 0.064), (0.86, 0.046), (1.02, 0.014), (1.12, -0.012), (1.38, -0.010),
            (1.50, 0.012), (1.78, 0.013), (2.02, -0.008), (2.4, -0.040), (math.pi, -0.052)]


if WHO == 'f':
    HAIRLINE = [(0, 0.068), (0.45, 0.068), (0.62, 0.062), (0.86, 0.046), (1.02, 0.020), (1.12, -0.002), (1.38, 0.000),
                (1.50, 0.012), (1.78, 0.013), (2.02, -0.010), (2.4, -0.046), (math.pi, -0.058)]


def above_line(p):
    signed = math.atan2(p[0], p[1] - CENTRE[1])
    a = abs(signed)
    line = keys(HAIRLINE, a)
    if WHO == 'f' and a < 1.15:
        # Mèche balayée : la lisière descend en biais d'une tempe à l'autre.
        line -= 0.040 * float(smooth(0.55, -0.85, signed)) * float(smooth(1.15, 0.7, a))
    return p[2] - line


def hair_colour(shade):
    return tuple(np.clip(np.array(CFG['hair'], float) * shade, 0, 255))


hair_mat = vmat('hair', 0.66)
hair_mat.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value = 0.06


def add_mesh(name, verts, faces, colours, material):
    me = bpy.data.meshes.new(name)
    me.from_pydata([to_world(v) for v in verts], [], faces)
    me.update()
    a = me.color_attributes.new('c', 'FLOAT_COLOR', 'POINT')
    for i, c in enumerate(colours):
        a.data[i].color = lin(c)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    set_mat(o, material)
    return o


def ponytail():
    global HAIRLINE
    tie = np.array([0.0, -0.172, 0.012])
    N_T, N_A = 40, 96
    verts, faces, colours = [], [], []
    for i in range(N_T):
        t = i / (N_T - 1)
        c = tie + np.array([0.008 * math.sin(t * 5.0), -0.062 * math.sin(math.pi * min(1, t * 1.5) / 2) + 0.012 * t * t,
                            0.026 * math.sin(math.pi * min(1, t * 2.2)) - 0.215 * t ** 1.45])
        radius = 0.012 + 0.024 * math.sin(math.pi * min(0.98, t * 0.92 + 0.04)) ** 0.8 * (1 - 0.35 * t)
        if t > 0.86:
            radius *= max(0.06, (1 - t) / 0.14)
        for j in range(N_A):
            a = 2 * math.pi * j / N_A
            ridge = abs(math.sin(5.5 * a + 3.2 * t + 0.8 * math.sin(a * 2 + t * 7))) ** 0.45
            r = radius * (0.80 + 0.24 * ridge + 0.03 * math.sin(23 * a + t * 9))
            verts.append(c + np.array([math.cos(a) * r, math.sin(a) * r * 0.75, 0.0]))
            colours.append(hair_colour(0.62 + 0.55 * ridge + 0.08 * math.sin(23 * a + t * 9)))
    for i in range(N_T - 1):
        for j in range(N_A):
            q, r = i * N_A + j, i * N_A + (j + 1) % N_A
            faces.append((q, r, r + N_A, q + N_A))
    faces.append(tuple(range(N_A)))
    faces.append(tuple((N_T - 1) * N_A + j for j in range(N_A)))
    add_mesh('pony', verts, faces, colours, hair_mat)
    torus = [tie + np.array([0.016 * math.cos(a), 0.002, 0.016 * math.sin(a)]) for a in np.linspace(0, 2 * math.pi, 24)]
    tube('tie', torus, [0.005] * 24, None, mat('tie', (40, 40, 48), 0.7))


def shell():
    """Calotte dense, lisière nette, épaisseur sculptée en larges mèches peignées vers l'arrière et de côté."""
    bm = bmesh.new()
    bm.from_mesh(head.data)
    bm.transform(head.matrix_world)
    bm.normal_update()
    low = [v for v in bm.verts if above_line(to_local(v.co)) < -0.006]
    bmesh.ops.delete(bm, geom=low, context='VERTS')
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=2, use_grid_fill=True)
    bm.normal_update()
    bm.verts.ensure_lookup_table()
    nor = [(v.normal.x, -v.normal.y, v.normal.z) for v in bm.verts]
    P = np.array([to_local(v.co) for v in bm.verts])
    above = np.array([above_line(q) for q in P])
    # Sous la lisière, le point remonte sur elle : un bord lisse, pas des dents de maillage.
    P[:, 2] -= np.minimum(above, 0)
    N = np.array(nor)
    x, f, z = P[:, 0], P[:, 1], P[:, 2]
    edge = smooth(-0.001, 0.012, above)
    long = WHO == 'f'
    top = smooth(0.042, 0.070, z) * (1 - smooth(0.050, 0.068, np.abs(x)))
    front = gauss((x - 0.008) / 0.038, (f + 0.012) / 0.034) * smooth(0.055, 0.075, z)
    # Coordonnée en travers des mèches : sur le dessus elles filent vers l'arrière et vers la gauche.
    q_top = x + 0.55 * f + 0.004 * np.sin(f * 70 + z * 40)
    q_side = z - 0.22 * f + 0.003 * np.sin(f * 90)
    ridge_top = np.abs(np.sin(np.pi * q_top / 0.022 + 0.8 * np.sin(f * 33))) ** 0.45
    ridge_side = np.abs(np.sin(np.pi * q_side / 0.012)) ** 0.5
    groove = top * (0.0058 * (ridge_top - 0.65) + 0.0006 * np.sin(2 * np.pi * q_top / 0.0065)) + (1 - top) * 0.0009 * (ridge_side - 0.65)
    if long:
        # Tirés vers l'attache : les mèches convergent vers l'arrière, comme des méridiens.
        q_long = 0.075 * np.arctan2(x, z - 0.0) + 0.0035 * np.sin(f * 60 + x * 30)
        ridge_top = np.abs(np.sin(np.pi * q_long / 0.023 + 0.9 * np.sin(f * 27 + x * 40))) ** 0.45
        ridge_side, top = ridge_top, smooth(0.0, 0.09, z)
        groove = 0.0042 * (ridge_top - 0.65) + 0.0004 * np.sin(2 * np.pi * q_long / 0.0068)
        swept = gauss((x + 0.038) / 0.040, (f - 0.004) / 0.040) * smooth(0.030, 0.060, z)
        thick = edge * (0.0075 + 0.0065 * top + 0.0075 * swept + groove)
        q_top = q_long
    else:
        thick = edge * (0.0036 + 0.0085 * top + 0.0075 * front + groove * (1 + 0.5 * front))
    P = P + N * np.maximum(thick, 0.0003)[:, None]
    if not long:
        # La houppe : relevée et rejetée en arrière.
        P[:, 2] += edge * 0.016 * front
        P[:, 0] += edge * 0.006 * front
    inv_world = to_world
    for v, q in zip(bm.verts, P):
        v.co = inv_world(q)
    me = bpy.data.meshes.new('shell')
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new('shell', me)
    scene.collection.objects.link(o)
    set_mat(o, hair_mat)
    shade = 0.62 + 0.5 * top * ridge_top + 0.22 * (1 - top) * ridge_side + 0.1 * np.sin(2 * np.pi * q_top / 0.0052) * top
    a = me.color_attributes.new('c', 'FLOAT_COLOR', 'POINT')
    for i, k in enumerate(shade):
        a.data[i].color = lin(hair_colour(float(k)))
    for poly in me.polygons:
        poly.use_smooth = True


shell()
if WHO == 'f':
    ponytail()
# ---------- Maillot et cou ---------- #
# Un col simple coupe le buste de la base, comme le maillot de la référence.
NECK_Z = CFG['neck_z']
bm = bmesh.new()
bm.from_mesh(head.data)
inv = head.matrix_world.inverted()
body = [v for v in bm.verts if to_local(head.matrix_world @ v.co)[2] < NECK_Z]
if body:
    shirt = bm.copy()
    bmesh.ops.bisect_plane(shirt, geom=shirt.verts[:] + shirt.edges[:] + shirt.faces[:], plane_co=inv @ to_world((0, -0.06, NECK_Z)),
                           plane_no=inv.to_3x3() @ Vector((0, -0.22, 1)).normalized(), clear_outer=True)
    shirt.normal_update()
    moved = [(v, v.co + v.normal * 0.004) for v in shirt.verts]
    for v, p in moved:
        v.co = p
    me = bpy.data.meshes.new('shirt')
    shirt.to_mesh(me)
    shirt.free()
    so = bpy.data.objects.new('shirt', me)
    so.matrix_world = head.matrix_world
    scene.collection.objects.link(so)
    set_mat(so, mat('shirt', (238, 118, 34), 0.8, spec=0.2))
bm.free()

# ---------- Scène et rendu ---------- #
bpy.context.view_layer.update()

# ---------- Export pour le jeu ---------- #
EXPORT = args[4] if len(args) > 4 else None


def to_linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def write_part(name, P, C, I):
    np.asarray(P, np.float32).tofile(f'{EXPORT}/{name}.pos')
    np.asarray(C, np.float32).tofile(f'{EXPORT}/{name}.col')
    np.asarray(I, np.uint32).tofile(f'{EXPORT}/{name}.idx')
    print('PART', name, len(P), 'sommets', len(I) // 3, 'triangles')


def part_of(objects):
    P, C, I = [], [], []
    for o in objects:
        me = o.data
        me.calc_loop_triangles()
        base = len(P)
        P.extend(to_local(o.matrix_world @ v.co) for v in me.vertices)
        if 'c' in me.color_attributes:
            C.extend(tuple(d.color)[:3] for d in me.color_attributes['c'].data)
        else:
            C.extend([tuple(me.materials[0].node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value)[:3]] * len(me.vertices))
        # L'ordre du monde est gardé : le jeu reçoit ces points par une rotation (x, haut, avant).
        for t in me.loop_triangles:
            I.extend(base + i for i in t.vertices)
    return P, C, I


if EXPORT:
    bm = bmesh.new()
    bm.from_mesh(head.data)
    bm.transform(head.matrix_world)
    holes = [e for e in bm.edges if e.is_boundary]
    if holes:
        bmesh.ops.holes_fill(bm, edges=holes, sides=0)

    def on_face(v):
        x, f, z = to_local(v.co)
        return abs(x) < 0.062 and -0.11 < z < 0.04 and f - CFG['fshift'] > -0.045

    # Visage deux fois plus fin : le bord des sourcils et des lèvres tient dans les couleurs par sommet.
    bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if all(on_face(v) for v in e.verts)], cuts=1, use_grid_fill=True, smooth=0.6)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    print('PART skin ouvert', sum(1 for e in bm.edges if e.is_boundary), 'non-manifold', sum(1 for e in bm.edges if not e.is_manifold))
    bm.verts.index_update()
    P = np.array([to_local(v.co) for v in bm.verts])
    C = to_linear(np.clip(skin_colour(P[:, None, :])[:, 0, :], 0, 1))
    I = []
    for t in bm.faces:
        I.extend(v.index for v in t.verts)
    bm.free()
    write_part('skin', P, C, I)
    write_part('hair', *part_of([o for o in scene.collection.objects if o.name == 'shell']))
    write_part('lash', *part_of([o for o in scene.collection.objects if o.name.startswith('lash')]))


def sun(e, color, direction, soft=20):
    l = bpy.data.lights.new('s', 'SUN')
    l.energy, l.color, l.angle = e, color, math.radians(soft)
    o = bpy.data.objects.new('s', l)
    scene.collection.objects.link(o)
    d = Vector((direction[0], -direction[1], direction[2])).normalized()  # direction d'où vient la lumière
    o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()


sun(4.2, (1.0, 0.82, 0.64), (-0.72, 0.62, 0.5), 22)  # principale
sun(0.55, (0.58, 0.72, 1.0), (0.9, 0.45, 0.0), 45)    # débouchage froid
sun(1.6, (0.92, 0.93, 1.0), (0.75, -0.7, 0.45))     # contre-jour
w = bpy.data.worlds.new('w')
scene.world = w
w.use_nodes = True
nt = w.node_tree
bg = nt.nodes['Background']
bg.inputs['Color'].default_value = lin((150, 176, 204))
bg.inputs['Strength'].default_value = 0.36
scene.render.film_transparent = False
scene.render.engine = 'CYCLES'
scene.cycles.samples = 64
scene.cycles.use_denoising = True
scene.view_settings.view_transform = 'Standard'
scene.render.resolution_x = scene.render.resolution_y = 750

cam = bpy.data.cameras.new('cam')
cam.lens = 100
co = bpy.data.objects.new('cam', cam)
scene.collection.objects.link(co)
scene.camera = co
target = to_world((0.0, -0.035 + CFG['fshift'], -0.022))
for name, yaw, dist in () if EXPORT else (('34', 27, 0.88), ('face', 0, 0.88), ('gros', 18, 0.52)):
    a = math.radians(yaw)
    co.location = target + Vector((math.sin(a) * dist, -math.cos(a) * dist, -0.012))
    co.rotation_euler = (target - co.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = f'{OUT}/{TAG}-{name}.png'
    bpy.ops.render.render(write_still=True)
if not EXPORT:
    bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/{TAG}.blend', compress=True)
print('DONE')
