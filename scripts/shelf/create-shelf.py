"""Meuble de l'étagère, création originale du projet, sans mesh ni texture tiers.

Unités de la scène web (grille décrite par apps/web-studio/src/data/shelf-layout.json).
Blender : X droite, -Y avant, Z haut ; l'export glTF donne X droite, Y haut, Z avant.
Le corps du meuble est cuit (bois procédural et lumière) dans une seule image :
il s'affiche sans éclairage, aucun coût par image et aucun calage avec le studio.
Laiton, pot et trousse restent en PBR pour recevoir la lumière du studio.
"""
import bpy, bmesh, hashlib, json, math, time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LAYOUT = json.loads((ROOT / 'apps/web-studio/src/data/shelf-layout.json').read_text())
OUT = ROOT / 'assets-source/shelf/atelier-shelf-v1'
WEB = ROOT / 'apps/web-studio/public/assets/shelf'
PIPE = ROOT / 'pipeline/shelf'
for folder in (OUT, WEB, PIPE): folder.mkdir(parents=True, exist_ok=True)

CW, CH, D, BOARD = LAYOUT['cellWidth'], LAYOUT['cellHeight'], LAYOUT['depth'], LAYOUT['board']
COLS, ROWS = LAYOUT['columns'], LAYOUT['rows']
W, H = COLS * CW, ROWS * CH
POST, ARCH, FRONT = .13, .42, .1          # montants, flèche du fronton, épaisseur de la façade
SIZE, SAMPLES = 2048, int(__import__('os').environ.get('SHELF_SAMPLES', 256))
CELLS = [(c, r, 1) for r in range(ROWS - 1) for c in range(COLS)] + [(c['column'], c['row'], c['span']) for c in LAYOUT['cells']]
scene = bpy.context.scene
for obj in list(bpy.data.objects): bpy.data.objects.remove(obj)


def bsdf(mat): return next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
def solid(name, color, roughness=.5, metallic=0.):
    mat = bpy.data.materials.new(name); mat.use_nodes = True; node = bsdf(mat)
    node.inputs['Base Color'].default_value = (*color, 1); node.inputs['Roughness'].default_value = roughness; node.inputs['Metallic'].default_value = metallic
    return mat
def linear(hex_color):
    channel = lambda v: v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4
    return tuple(channel(int(hex_color[i:i + 2], 16) / 255) for i in (1, 3, 5))
def wood(name, stretch, dark, light):
    mat = solid(name, (1, 1, 1)); tree = mat.node_tree; node = bsdf(mat)
    coord = tree.nodes.new('ShaderNodeTexCoord'); mapping = tree.nodes.new('ShaderNodeMapping'); mapping.inputs['Scale'].default_value = stretch
    tree.links.new(coord.outputs['Object'], mapping.inputs['Vector'])
    broad = tree.nodes.new('ShaderNodeTexNoise'); broad.inputs['Scale'].default_value = 2.2; broad.inputs['Detail'].default_value = 7; broad.inputs['Distortion'].default_value = .5
    pore = tree.nodes.new('ShaderNodeTexNoise'); pore.inputs['Scale'].default_value = 26; pore.inputs['Detail'].default_value = 3
    for texture in (broad, pore): tree.links.new(mapping.outputs['Vector'], texture.inputs['Vector'])
    ramp = tree.nodes.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].position = .34; ramp.color_ramp.elements[1].position = .68
    ramp.color_ramp.elements[0].color = (*linear(dark), 1); ramp.color_ramp.elements[1].color = (*linear(light), 1)
    tree.links.new(broad.outputs[0], ramp.inputs[0])
    grain = tree.nodes.new('ShaderNodeValToRGB'); grain.color_ramp.elements[0].position = .3; grain.color_ramp.elements[1].position = .6
    grain.color_ramp.elements[0].color = (.86, .86, .86, 1); grain.color_ramp.elements[1].color = (1, 1, 1, 1)
    tree.links.new(pore.outputs[0], grain.inputs[0])
    mix = tree.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs['Factor'].default_value = 1
    tree.links.new(ramp.outputs[0], mix.inputs['A']); tree.links.new(grain.outputs[0], mix.inputs['B'])
    tree.links.new(mix.outputs['Result'], node.inputs['Base Color'])
    node.inputs['Roughness'].default_value = .55
    return mat

OAK_V = wood('oak-vertical', (5, 5, .35), '#b68f68', '#d6b892')
OAK_H = wood('oak-horizontal', (.35, 5, 5), '#b68f68', '#d6b892')
ROSE = solid('niche-rose', linear('#ecdcd6'), .7)
LIGHT = bpy.data.materials.new('niche-light'); LIGHT.use_nodes = True
node = bsdf(LIGHT); node.inputs['Base Color'].default_value = (0, 0, 0, 1); node.inputs['Emission Color'].default_value = (1, .86, .72, 1); node.inputs['Emission Strength'].default_value = 9
BRASS = solid('brass', linear('#c9a56a'), .3, 1.)
CERAMIC = solid('ceramic', linear('#f1ebe3'), .28)
CASE = solid('case-lacquer', linear('#7d3a50'), .34)
LINING = solid('case-lining', linear('#e9d9d0'), .85)
MIRROR = solid('mirror', linear('#9fa9a8'), .14, 1.)


def add(name, vertices, faces, material, smooth=False):
    mesh = bpy.data.meshes.new(name); mesh.from_pydata(vertices, [], faces); mesh.update()
    obj = bpy.data.objects.new(name, mesh); scene.collection.objects.link(obj); mesh.materials.append(material)
    if smooth:
        for face in mesh.polygons: face.use_smooth = True
    return obj
def box(name, x, y, z, sx, sy, sz, material):
    v = [(x + a * sx / 2, y + b * sy / 2, z + c * sz / 2) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]
    return add(name, v, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], material)
def arc(cx, cz, radius, start, end, steps):
    return [(cx + radius * math.cos(start + (end - start) * i / steps), cz + radius * math.sin(start + (end - start) * i / steps)) for i in range(steps + 1)]
def niche(x0, z0, x1, z1, top=.2, bottom=.018):
    points = arc(x0 + bottom, z0 + bottom, bottom, math.pi, 1.5 * math.pi, 3) + arc(x1 - bottom, z0 + bottom, bottom, 1.5 * math.pi, 2 * math.pi, 3)
    points += arc(x1 - top, z1 - top, top, 0, .5 * math.pi, 10) + arc(x0 + top, z1 - top, top, .5 * math.pi, math.pi, 10)
    return points
def outline():
    half, steps = W / 2 + POST, 48
    # Fronton en arc surbaissé, tangent à rien : la façade reste franche sur les côtés.
    crown = [(half - 2 * half * i / steps, H / 2 + POST + ARCH * math.sin(math.pi * i / steps)) for i in range(steps + 1)]
    return [(-half, -H / 2 - POST * .6), (half, -H / 2 - POST * .6), *crown]
def weld(obj):
    # La conversion laisse les parois séparées des faces : sans soudure, les parois des trous s'orientent vers l'intérieur de la matière.
    mesh = bmesh.new(); mesh.from_mesh(obj.data); bmesh.ops.remove_doubles(mesh, verts=mesh.verts, dist=1e-4)
    bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces); mesh.to_mesh(obj.data); mesh.free(); obj.data.update()
def extruded(name, loops, y_front, depth, bevel, material, resolution=2):
    curve = bpy.data.curves.new(name, 'CURVE'); curve.dimensions = '2D'; curve.fill_mode = 'BOTH'; curve.resolution_u = 1
    curve.extrude = depth / 2 - bevel; curve.bevel_depth = bevel; curve.bevel_resolution = resolution
    for loop in loops:
        spline = curve.splines.new('POLY'); spline.points.add(len(loop) - 1); spline.use_cyclic_u = True
        for point, (x, z) in zip(spline.points, loop): point.co = (x, z, 0, 1)
    obj = bpy.data.objects.new(name, curve); scene.collection.objects.link(obj)
    obj.rotation_euler = (math.pi / 2, 0, 0); obj.location = (0, y_front + depth / 2, 0)
    bpy.context.view_layer.objects.active = obj; obj.select_set(True)
    bpy.ops.object.convert(target='MESH'); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); weld(obj); obj.select_set(False)
    obj.data.materials.clear(); obj.data.materials.append(material)
    return obj
def piping(name, loop, y, radius, material, cyclic=True):
    curve = bpy.data.curves.new(name, 'CURVE'); curve.dimensions = '3D'; curve.bevel_depth = radius; curve.bevel_resolution = 0
    spline = curve.splines.new('POLY'); spline.points.add(len(loop) - 1); spline.use_cyclic_u = cyclic
    for point, (x, z) in zip(spline.points, loop): point.co = (x, y, z, 1)
    obj = bpy.data.objects.new(name, curve); scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj; obj.select_set(True); bpy.ops.object.convert(target='MESH'); obj.select_set(False)
    obj.data.materials.clear(); obj.data.materials.append(material)
    return obj
def lathe(name, profile, sides, material, flutes=0, fluted_until=0, center=(0, 0, 0)):
    vertices, faces = [], []
    for i, (radius, z) in enumerate(profile):
        for s in range(sides):
            angle = math.tau * s / sides
            r = radius * (1 + .045 * math.cos(flutes * angle)) if flutes and i < fluted_until else radius
            vertices.append((center[0] + r * math.cos(angle), center[1] + r * math.sin(angle), center[2] + z))
    for i in range(len(profile) - 1):
        for s in range(sides):
            n = (s + 1) % sides
            faces.append((i * sides + s, i * sides + n, (i + 1) * sides + n, (i + 1) * sides + s))
    obj = add(name, vertices, faces, material, smooth=True); weld(obj); return obj
def rounded(x0, y0, x1, y1, radius, steps=8):
    return arc(x1 - radius, y1 - radius, radius, 0, .5 * math.pi, steps) + arc(x0 + radius, y1 - radius, radius, .5 * math.pi, math.pi, steps) + arc(x0 + radius, y0 + radius, radius, math.pi, 1.5 * math.pi, steps) + arc(x1 - radius, y0 + radius, radius, 1.5 * math.pi, 2 * math.pi, steps)


body, brass = [], []
left = lambda column: (column - COLS / 2) * CW
floor = lambda row: H / 2 - (row + 1) * CH + BOARD / 2
holes = [niche(left(c) + BOARD / 2 + .012, floor(r) - .012, left(c) + s * CW - BOARD / 2 - .012, floor(r) + CH - BOARD - .012) for c, r, s in CELLS]
inner = [(-W / 2, -H / 2), (W / 2, -H / 2), (W / 2, H / 2), (-W / 2, H / 2)]

body.append(extruded('facade', [outline(), *holes], -D / 2 - FRONT * .6, FRONT, .018, OAK_V))
body.append(extruded('carcass', [outline(), inner], -D / 2, D, .012, OAK_V, 1))
body.append(extruded('back', [outline()], D / 2 - .03, .04, .008, ROSE, 0))
for row in range(ROWS + 1):
    body.append(box(f'shelf-{row}', 0, 0, H / 2 - row * CH, W, D, BOARD, OAK_H))
for c, r, s in CELLS:
    if c + s < COLS: body.append(box(f'divider-{c}-{r}', left(c) + s * CW, 0, floor(r) + CH / 2 - BOARD / 2, BOARD, D, CH, OAK_V))
    # Réglette cachée derrière la façade : elle éclaire le fond et le plancher de la niche.
    body.append(box(f'light-{c}-{r}', left(c) + s * CW / 2, -D / 2 + .14, floor(r) + CH - BOARD - .012, s * CW - .5, .05, .012, LIGHT))
for loop in holes: brass.append(piping('niche-piping', loop, -D / 2 - FRONT * .6 - .002, .0085, BRASS))
half = W / 2 + POST
crown = [(half * .86 - 2 * half * .86 * i / 40, H / 2 + POST + ARCH * math.sin(math.pi * (.07 + .86 * i / 40)) - .1) for i in range(41)]
brass.append(piping('crown-piping', crown, -D / 2 - FRONT * .6 - .002, .011, BRASS, cyclic=False))

# Piétement fuselé : le meuble se pose, il ne flotte pas dans le panneau.
base = -H / 2 - POST * .6
body.append(box('apron', 0, -.02, base - .06, W + 2 * POST - .1, D - .02, .12, OAK_H))
for x in (-half + .22, half - .22):
    for y in (-D / 2 + .08, D / 2 - .1):
        body.append(lathe('leg', [(.0, base - .1), (.1, base - .1), (.092, base - .22), (.05, base - .56), (.0, base - .56)], 24, OAK_V, center=(x, y, 0)))
        brass.append(lathe('ferrule', [(.0, base - .56), (.054, base - .56), (.05, base - .64), (.044, base - .66), (.0, base - .66)], 24, BRASS, center=(x, y, 0)))

# Le nom, en laiton, sur deux lignes au centre du fronton. Centré sur sa boîte réelle : accents et jambages comptent.
text = bpy.data.curves.new('signature', 'FONT'); text.body = 'Bénédicte\nGissinger'; text.size = .16; text.align_x = 'CENTER'; text.extrude = .008; text.bevel_depth = .002; text.resolution_u = 4
mark = bpy.data.objects.new('signature', text); scene.collection.objects.link(mark)
mark.rotation_euler = (math.pi / 2, 0, 0); mark.location = (0, -D / 2 - FRONT * .6 - .006, 0)
bpy.context.view_layer.objects.active = mark; mark.select_set(True); bpy.ops.object.convert(target='MESH'); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); mark.select_set(False)
heights = [vertex.co.z for vertex in mark.data.vertices]; lift = H / 2 + POST + ARCH * .26 - (min(heights) + max(heights)) / 2
for vertex in mark.data.vertices: vertex.co.z += lift
mark.data.materials.clear(); mark.data.materials.append(BRASS); brass.append(mark)

# Pot à pinceaux, cannelé, sur le rayon Pinceaux.
pot_cell = next(cell for cell in CELLS if cell[1] == ROWS - 1 and cell[0] == 0)
px, pz = left(pot_cell[0]) + CW / 2, floor(pot_cell[1])
pot = lathe('brush-pot', [(.0, .012), (.2, .012), (.205, .03), (.215, .1), (.235, .28), (.255, .46), (.262, .485), (.235, .49), (.222, .46), (.2, .1), (.0, .09)], 72, CERAMIC, flutes=18, fluted_until=5, center=(px, 0, pz))
ring = lathe('brush-pot-foot', [(.0, .0), (.212, .0), (.216, .03), (.0, .03)], 48, BRASS, center=(px, 0, pz))

# Trousse ouverte, sur le rayon Trousse : les produits de l'étude s'y posent.
kit_cell = next(cell for cell in CELLS if cell[2] == 2)
kx, kz = left(kit_cell[0]) + CW, floor(kit_cell[1])
kw, kd = 2.82, .54
shell = [(x, y) for x, y in rounded(kx - kw / 2, -kd / 2, kx + kw / 2, kd / 2, .07)]
well = rounded(kx - kw / 2 + .035, -kd / 2 + .035, kx + kw / 2 - .035, kd / 2 - .035, .045)
def flat(name, loops, z, height, bevel, material):
    curve = bpy.data.curves.new(name, 'CURVE'); curve.dimensions = '2D'; curve.fill_mode = 'BOTH'; curve.resolution_u = 1; curve.extrude = height / 2 - bevel; curve.bevel_depth = bevel; curve.bevel_resolution = 1
    for loop in loops:
        spline = curve.splines.new('POLY'); spline.points.add(len(loop) - 1); spline.use_cyclic_u = True
        for point, (x, y) in zip(spline.points, loop): point.co = (x, y, 0, 1)
    obj = bpy.data.objects.new(name, curve); scene.collection.objects.link(obj); obj.location = (0, 0, z + height / 2)
    bpy.context.view_layer.objects.active = obj; obj.select_set(True); bpy.ops.object.convert(target='MESH'); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); obj.select_set(False)
    obj.data.materials.clear(); obj.data.materials.append(material)
    return obj
kit = [flat('case-floor', [shell], kz, .05, .01, CASE), flat('case-lining', [well], kz + .05, .016, .002, LINING), flat('case-wall', [shell, well], kz + .05, .17, .008, CASE)]
kit.append(lathe('case-clasp', [(.0, -.02), (.05, -.02), (.05, .02), (.0, .02)], 24, BRASS, center=(0, 0, 0)))
kit[-1].rotation_euler = (math.pi / 2, 0, 0); kit[-1].location = (kx, -kd / 2 - .012, kz + .14)
lid_y, lid_z, tilt = kd / 2 - .01, kz + .21, -.2
lid_parts = [flat('lid-shell', [rounded(kx - kw / 2, 0, kx + kw / 2, .78, .07)], 0, .05, .01, CASE), flat('lid-lining', [rounded(kx - kw / 2 + .05, .05, kx + kw / 2 - .05, .73, .05)], .05, .006, .002, LINING), flat('lid-mirror', [rounded(kx - kw / 2 + .13, .12, kx + kw / 2 - .13, .66, .04)], .056, .006, .002, MIRROR)]
for part in lid_parts:
    part.rotation_euler = (math.pi / 2 + tilt, 0, 0); part.location = (0, lid_y, lid_z)
    # La face intérieure regarde l'avant : le plan local +Z pointe vers -Y.
for x in (-.9, .9): kit.append(box('case-hinge', kx + x, kd / 2 - .002, kz + .21, .16, .03, .03, BRASS))
kit += lid_parts

bpy.ops.object.select_all(action='DESELECT')
def join(objects, name):
    for obj in objects: obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active; joined.name = joined.data.name = name; bpy.ops.object.select_all(action='DESELECT'); return joined
shell_body = join(body, 'shelf-body'); trim = join(brass, 'shelf-brass'); pot_mesh = join([pot, ring], 'shelf-brush-pot'); case_mesh = join(kit, 'shelf-kit')
for obj in (trim, pot_mesh, case_mesh):
    bpy.context.view_layer.objects.active = obj; obj.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT'); obj.select_set(False)
bpy.context.view_layer.objects.active = shell_body; shell_body.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(58), island_margin=.004, area_weight=.4, correct_aspect=True)
bpy.ops.object.mode_set(mode='OBJECT')

# Cuisson : lumière douce de face, à gauche comme la clé du studio, et réglettes des niches.
world = bpy.data.worlds.new('atelier'); world.use_nodes = True; scene.world = world
background = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND'); background.inputs[0].default_value = (1, .97, .93, 1); background.inputs[1].default_value = .52
key = bpy.data.lights.new('key', 'AREA'); key.shape = 'RECTANGLE'; key.size = 7; key.size_y = 7; key.energy = 340; key.color = (1, .96, .9)
key_obj = bpy.data.objects.new('key', key); scene.collection.objects.link(key_obj); key_obj.location = (-3.2, -9, 5); key_obj.rotation_euler = (math.radians(62), 0, math.radians(-18))
scene.render.engine = 'CYCLES'; scene.cycles.samples = SAMPLES; scene.cycles.use_denoising = False; scene.cycles.max_bounces = 6
try:
    preferences = bpy.context.preferences.addons['cycles'].preferences; preferences.compute_device_type = 'METAL'; preferences.get_devices()
    for device in preferences.devices: device.use = True
    scene.cycles.device = 'GPU'
except Exception as error: print('Cycles CPU :', error)
bake = bpy.data.images.new('shelf-bake', SIZE, SIZE, float_buffer=True, alpha=False)
bake.colorspace_settings.name = 'Linear Rec.709'
for mat in shell_body.data.materials:
    image = mat.node_tree.nodes.new('ShaderNodeTexImage'); image.image = bake; mat.node_tree.nodes.active = image
settings = scene.render.bake; settings.margin = 10; settings.target = 'IMAGE_TEXTURES'
for flag, value in dict(use_pass_direct=True, use_pass_indirect=True, use_pass_diffuse=True, use_pass_glossy=False, use_pass_transmission=False, use_pass_emit=True).items(): setattr(settings, flag, value)
started = time.time()
bpy.ops.object.bake(type='COMBINED', use_clear=True)
print('Cuisson', round(time.time() - started), 's')
scene.view_settings.view_transform = 'Standard'; scene.view_settings.look = 'None'; scene.display_settings.display_device = 'sRGB'
scene.render.image_settings.file_format = 'JPEG'; scene.render.image_settings.quality = 90; scene.render.image_settings.color_mode = 'RGB'
atlas = OUT / 'atelier-shelf-v1-bake.jpg'
bake.save_render(str(atlas), scene=scene)

# Le corps ne garde que l'image cuite, sans éclairage dans le studio.
loaded = bpy.data.images.load(str(atlas)); loaded.colorspace_settings.name = 'sRGB'; loaded.name = 'shelf-bake'
baked = solid('shelf-baked', (1, 1, 1), 1.)
texture = baked.node_tree.nodes.new('ShaderNodeTexImage'); texture.image = loaded
baked.node_tree.links.new(texture.outputs['Color'], bsdf(baked).inputs['Base Color'])
shell_body.data.materials.clear(); shell_body.data.materials.append(baked)
for face in shell_body.data.polygons: face.material_index = 0

for obj in list(bpy.data.objects):
    if obj.type == 'LIGHT': bpy.data.objects.remove(obj)
blend = OUT / 'atelier-shelf-v1.blend'; glb = WEB / 'atelier-shelf-v1.glb'
bpy.ops.wm.save_as_mainfile(filepath=str(blend), compress=True)
for obj in bpy.data.objects: obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(glb), export_format='GLB', use_selection=True, export_yup=True, export_image_format='AUTO', export_apply=True)

def triangles(obj): return sum(len(face.vertices) - 2 for face in obj.data.polygons)
digest = lambda path: hashlib.sha256(path.read_bytes()).hexdigest()
manifest = {
    'schemaVersion': 'atelier-shelf-v1', 'blender': bpy.app.version_string, 'samples': SAMPLES, 'atlas': SIZE,
    'origin': 'Création locale du projet, procédurale, sans mesh ni texture tiers.',
    'triangles': {obj.name: triangles(obj) for obj in bpy.data.objects},
    'files': {str(path.relative_to(ROOT)): {'bytes': path.stat().st_size, 'sha256': digest(path)} for path in (glb, blend, atlas)},
}
(PIPE / 'atelier-shelf-v1.json').write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + '\n')
print(json.dumps(manifest['triangles']), glb.stat().st_size)
