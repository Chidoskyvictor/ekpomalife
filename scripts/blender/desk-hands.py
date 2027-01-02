"""
Your own two arms at a desk, seen through your eyes: the left hand on the keyboard, the right on a mouse, each
one piece from the fingertips, through wrist, forearm and a loose sleeve, to the shoulder out of view below you.
One reusable set for any desk in the game (first used at the ICT computers). -> public/models/desk-hands.glb
Headless:  blender -b --factory-startup -P scripts/blender/desk-hands.py -- <out.glb> <preview.png>
(then: npx gltf-transform meshopt <out.glb> public/models/desk-hands.glb)

GAME coordinates: x right, y up from the desk top, z toward you; origin = the desk's centre line.
Game (x, y, z) = Blender (x, -z, y). Keyboard x -0.21..0.07, mouse at x 0.145, z 0.10 (scripts/blender/ict-hall.py).
Meshes: HandL (shape keys Index, Middle, Ring = that finger presses), HandR (Click), Mouse (its own mesh).
Materials Skin, Nail and Sleeve are coloured by the game from the player's look.
"""
import bpy, math, sys
from mathutils import Vector, Matrix

OUT, PREVIEW = sys.argv[sys.argv.index("--") + 1:][:2]
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete()
scene = bpy.context.scene


def V(p):
    return Vector((p[0], -p[2], p[1]))


def mat(name, color, rough):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    return m


SKIN = mat("Skin", (0.13, 0.055, 0.025), 0.65)
NAIL = mat("Nail", (0.42, 0.22, 0.15), 0.4)
SLEEVE = mat("Sleeve", (0.75, 0.2, 0.04), 0.85)
MOUSE = mat("MouseGrey", (0.55, 0.6, 0.66), 0.5)
DARK = mat("MouseDark", (0.02, 0.025, 0.035), 0.5)


def ball(p, r, squash=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=1, location=V(p))
    o = bpy.context.active_object
    o.scale = (r * squash[0], r * squash[2], r * squash[1])
    return o


def bone(a, b, ra, rb):
    """A rounded, tapering piece from a to b."""
    va, vb = V(a), V(b)
    d = vb - va
    bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=ra, radius2=rb, depth=d.length, location=(va + vb) / 2)
    o = bpy.context.active_object
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = d.to_track_quat('Z', 'Y')
    return [o, ball(a, ra), ball(b, rb)]


def finish(parts, name, faces):
    """Melt the pieces into one skin, then bring it down to a phone-sized mesh."""
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()
    o = bpy.context.active_object
    o.name = o.data.name = name
    for kind, setup in (('REMESH', {'mode': 'VOXEL', 'voxel_size': 0.002}), ('SMOOTH', {'factor': 0.5, 'iterations': 3})):
        m = o.modifiers.new(kind, kind)
        for k, v in setup.items():
            setattr(m, k, v)
        bpy.ops.object.modifier_apply(modifier=m.name)
    m = o.modifiers.new('D', 'DECIMATE')
    m.ratio = min(1, faces / len(o.data.polygons) / 2)
    bpy.ops.object.modifier_apply(modifier='D')
    o.data.materials.clear()
    o.data.materials.append(SKIN)
    bpy.ops.object.shade_smooth()
    return o


def along(points, t):
    """A smooth curve (Catmull-Rom) through points, t = 0..1."""
    p = [points[0] * 2 - points[1], *points, points[-1] * 2 - points[-2]]
    f = min(t, 0.99999) * (len(points) - 1)
    i = int(f)
    u = f - i
    a, b, c, d = p[i:i + 4]
    return 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u ** 3)


def sleeve(wrist, elbow, shoulder, side):
    """Loose cloth from the middle of the forearm, over the elbow, up to the shoulder: a turned hem, folds that
    bunch in the crook of the elbow and hang a little underneath."""
    w, e, sh = V(wrist), V(elbow), V(shoulder)
    path = [w.lerp(e, 0.56), w.lerp(e, 0.8), e + (e - w).normalized() * 0.012, e.lerp(sh, 0.5), sh]
    SEG = 28
    rows = []  # (where on the path, radius, folds on?)
    rows += [(0.05, 0.0375, 0), (0.003, 0.0395, 0), (0.0, 0.041, 0), (0.003, 0.0425, 0), (0.034, 0.0428, 0), (0.038, 0.0402, 0), (0.044, 0.0412, 0)]
    for k in range(1, 41):
        t = 0.044 + (1 - 0.044) * (k / 40) ** 1.15
        rows.append((t, 0.042 + 0.004 * min(1, t / 0.5) + 0.022 * max(0, t - 0.5) * 2, min(1, k / 3)))
    verts, faces = [], []
    for t, rad, folds in rows:
        c = along(path, t)
        d = (along(path, min(1, t + 0.01)) - along(path, max(0, t - 0.01))).normalized()
        right = d.cross(Vector((0, 0, 1))).normalized()
        up = right.cross(d).normalized()
        crook = math.exp(-((t - 0.47) / 0.17) ** 2)
        for i in range(SEG):
            a = i / SEG * math.tau
            out = right * math.cos(a) + up * math.sin(a)
            inner = 0.5 + 0.5 * math.cos(a if side < 0 else a + math.pi)  # the crook faces your chest
            # creases: soft humps with a sharp valley between them, slanting round the arm
            crease = lambda x: 1 - 2 * abs(math.sin(x)) ** 0.6
            f = -0.0042 * crook * (0.45 + 0.55 * inner) * crease(t * 30 + 0.9 * math.sin(a + 0.6))
            f += -0.0016 * crease(t * 13 + a * side) * (1 - 0.6 * crook)
            hang = 0.007 * max(0, -math.sin(a)) * min(1, t * 6) * (1 - 0.4 * t)
            verts.append(c + out * (rad + folds * (f + hang)))
    for j in range(len(rows) - 1):
        for i in range(SEG):
            n = (i + 1) % SEG
            faces.append((j * SEG + i, j * SEG + n, (j + 1) * SEG + n, (j + 1) * SEG + i))
    me = bpy.data.meshes.new("Sleeve")
    me.from_pydata(verts, [], faces)
    o = bpy.data.objects.new("Sleeve", me)
    scene.collection.objects.link(o)
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    o.data.materials.append(SLEEVE)
    bpy.ops.object.shade_smooth()
    return o


def hand(name, fingers, palm, wrist, elbow, shoulder, thumb):
    """fingers: {name: [knuckle, middle joint, last joint, tip]}"""
    parts = []
    radii = {'Pinky': 0.0078, 'Thumb': 0.0108}
    for f, pts in {**fingers, 'Thumb': thumb}.items():
        r = radii.get(f, 0.0092)
        for i in range(len(pts) - 1):
            parts += bone(pts[i], pts[i + 1], r * (1.12 - i * 0.07), r * (1.05 - i * 0.07))
    # back of the hand: one bone from the wrist to every knuckle, filled out by the palm
    for pts in fingers.values():
        parts += bone(wrist, pts[0], 0.017, 0.0118)
    parts += bone(wrist, thumb[0], 0.018, 0.014)
    parts.append(ball(palm, 0.03, (1.15, 0.55, 1.25)))
    # forearm: narrow flat wrist, swelling to the muscle below the elbow, ending inside the sleeve
    w, e = Vector(wrist), Vector(elbow)
    shape = [(0, 0.0205), (0.1, 0.0215), (0.24, 0.0262), (0.4, 0.0325), (0.56, 0.0365), (0.7, 0.037)]
    for (t0, r0), (t1, r1) in zip(shape, shape[1:]):
        parts += bone(w.lerp(e, t0), w.lerp(e, t1), r0, r1)
    o = finish(parts, name, 1900)

    # nails, sitting on the top of each fingertip
    nails = []
    for f, pts in {**fingers, 'Thumb': thumb}.items():
        a, b = V(pts[-2]), V(pts[-1])
        d = (b - a).normalized()
        side = d.cross(Vector((0, 0, 1))).normalized()
        if f == 'Thumb':
            side = (side + Vector((0, 0, 0.5))).normalized()
        up = side.cross(d).normalized()
        r = radii.get(f, 0.0092)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=6, radius=1)
        n = bpy.context.active_object
        n.matrix_world = Matrix.Translation(b + d * r * -0.1 + up * r * 0.8) @ Matrix((side, d, up)).transposed().to_4x4() @ Matrix.Diagonal((r * 0.62, r * 1.0, r * 0.32, 1))
        n.data.materials.append(NAIL)
        bpy.ops.object.shade_smooth()
        nails.append(n)
    bpy.ops.object.select_all(action='DESELECT')
    for n in nails:
        n.select_set(True)
    bpy.context.view_layer.objects.active = nails[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.select_all(action='DESELECT')
    for n in nails:
        n.select_set(True)
    sleeve(wrist, elbow, shoulder, -1 if elbow[0] < 0 else 1).select_set(True)
    for n in nails:
        n.select_set(True)
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.join()
    return o


def near(p, pts):
    """Distance from p to a finger's line."""
    best = 9
    for a, b in zip(pts, pts[1:]):
        t = max(0, min(1, (p - a).dot(b - a) / (b - a).length_squared))
        best = min(best, (p - (a + (b - a) * t)).length)
    return best


def press(o, fingers, finger, key, degrees):
    """Shape key: one finger bends down at its knuckle; the rest of the hand stays."""
    if not o.data.shape_keys:
        o.shape_key_add(name="Basis", from_mix=False)
    k = o.shape_key_add(name=key, from_mix=False)
    lines = {f: [V(p) for p in pts] for f, pts in fingers.items()}
    mine = lines[finger]
    root, tip = mine[0], mine[-1]
    along = tip - root
    along.z = 0
    reach = along.length
    along.normalize()
    axis = along.cross(Vector((0, 0, 1))).normalized()
    for i, v in enumerate(o.data.vertices):
        t = (v.co - root).dot(along) / reach
        if t <= 0 or min(lines, key=lambda f: near(v.co, lines[f])) != finger:
            continue
        s = min(1, t / 0.45)
        w = s * s * (3 - 2 * s)
        k.data[i].co = root + Matrix.Rotation(-math.radians(degrees) * w, 3, axis) @ (v.co - root)


# ---------- left hand: fingers curled on the home row ----------
LF = {
    'Index': [(-0.084, 0.046, 0.13), (-0.071, 0.049, 0.092), (-0.064, 0.043, 0.065), (-0.06, 0.035, 0.043)],
    'Middle': [(-0.106, 0.048, 0.124), (-0.101, 0.052, 0.082), (-0.099, 0.045, 0.052), (-0.098, 0.035, 0.028)],
    'Ring': [(-0.128, 0.046, 0.128), (-0.133, 0.049, 0.088), (-0.136, 0.043, 0.06), (-0.138, 0.035, 0.038)],
    'Pinky': [(-0.147, 0.042, 0.139), (-0.163, 0.043, 0.107), (-0.172, 0.038, 0.087), (-0.179, 0.033, 0.07)],
}
LT = [(-0.086, 0.036, 0.17), (-0.058, 0.035, 0.146), (-0.044, 0.034, 0.12)]
left = hand("HandL", LF, (-0.115, 0.039, 0.158), (-0.126, 0.036, 0.21), (-0.245, 0.05, 0.47), (-0.19, 0.13, 0.78), LT)
press(left, {**LF, 'Thumb': LT}, 'Index', 'Index', 15)
press(left, {**LF, 'Thumb': LT}, 'Middle', 'Middle', 13)
press(left, {**LF, 'Thumb': LT}, 'Ring', 'Ring', 14)

# ---------- right hand: resting over the mouse, index finger just off the button ----------
RF = {
    'Index': [(0.123, 0.052, 0.118), (0.12, 0.054, 0.081), (0.121, 0.051, 0.054), (0.124, 0.047, 0.031)],
    'Middle': [(0.145, 0.055, 0.112), (0.15, 0.057, 0.073), (0.155, 0.051, 0.046), (0.158, 0.043, 0.024)],
    'Ring': [(0.168, 0.05, 0.117), (0.183, 0.046, 0.083), (0.192, 0.034, 0.062), (0.197, 0.022, 0.047)],
    'Pinky': [(0.186, 0.042, 0.13), (0.204, 0.034, 0.104), (0.214, 0.024, 0.088), (0.22, 0.014, 0.076)],
}
RT = [(0.122, 0.036, 0.16), (0.1, 0.03, 0.132), (0.098, 0.022, 0.1)]
right = hand("HandR", RF, (0.152, 0.045, 0.15), (0.16, 0.036, 0.204), (0.262, 0.05, 0.47), (0.2, 0.13, 0.78), RT)
press(right, {**RF, 'Thumb': RT}, 'Index', 'Click', 15)

# ---------- the mouse ----------
bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=1, location=V((0.145, 0.0, 0.088)))
mouse = bpy.context.active_object
mouse.name = mouse.data.name = "Mouse"
mouse.scale = (0.031, 0.055, 0.036)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
mouse.data.materials.append(MOUSE)
mouse.data.materials.append(DARK)
for v in mouse.data.vertices:
    v.co.z = max(0.0, v.co.z)
bpy.ops.object.shade_smooth()
bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.008, depth=0.007, location=V((0.142, 0.033, 0.05)), rotation=(0, math.pi / 2, 0))
wheel = bpy.context.active_object
wheel.data.materials.append(DARK)
bpy.ops.object.select_all(action='DESELECT')
wheel.select_set(True)
mouse.select_set(True)
bpy.context.view_layer.objects.active = mouse
bpy.ops.object.join()

print("TRIS", {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in scene.objects})
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_lights=False, export_cameras=False, export_morph=True, export_morph_normal=False)

# ---------- preview: your seat, looking down, and from the side ----------
import os
def box(at, size, m):
    bpy.ops.mesh.primitive_cube_add(size=1, location=V(at))
    o = bpy.context.active_object
    o.scale = (size[0], size[2], size[1])
    o.data.materials.append(m)
WOOD = mat("Desk", (0.62, 0.42, 0.24), 0.6)
BLUE = mat("Divider", (0.03, 0.12, 0.3), 0.7)
KEYS = mat("Keys", (0.7, 0.72, 0.76), 0.6)
GLASS = mat("Glass", (0.75, 0.82, 0.95), 0.4)
FLOOR = mat("Floor", (0.4, 0.36, 0.3), 0.8)
box((0, -0.02, 0.0), (1.1, 0.04, 0.62), WOOD)
box((-0.07, 0.01, 0.085), (0.28, 0.02, 0.13), DARK)
for r in range(4):
    for c in range(12):
        box((-0.07 + (c - 5.5) * 0.0225, 0.021, 0.04 + r * 0.028), (0.018, 0.006, 0.021), KEYS)
box((0, 0.388, -0.165), (0.67, 0.54, 0.03), DARK)
box((0, 0.388, -0.149), (0.62, 0.496, 0.004), GLASS)
box((0, 0.08, -0.17), (0.08, 0.16, 0.03), DARK)
box((0, 0.006, -0.15), (0.24, 0.012, 0.15), DARK)
box((0, 0.1, -0.32), (1.1, 0.5, 0.03), BLUE)
for x in (-0.55, 0.55):
    box((x, -0.05, 0.05), (0.03, 0.58, 0.72), BLUE)
box((0, -0.76, 0.5), (4, 0.01, 4), FLOOR)
bpy.ops.object.light_add(type='AREA', location=V((-0.5, 1.5, 0.5)))
bpy.context.active_object.data.energy = 30
bpy.context.active_object.data.size = 1.4
bpy.ops.object.light_add(type='AREA', location=V((0.9, 1.0, 1.1)))
bpy.context.active_object.data.energy = 9
scene.world = scene.world or bpy.data.worlds.new("W")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.75, 0.8, 0.9, 1)
scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0.5
scene.view_settings.view_transform = 'Standard'
# On the processor: the laptop's graphics chip can't run EEVEE
scene.render.engine = 'CYCLES'
scene.cycles.samples = 20
scene.cycles.max_bounces = 3
scene.cycles.use_denoising = True
bpy.ops.object.camera_add()
cam = bpy.context.active_object
cam.data.clip_start = 0.02
scene.camera = cam
def shoot(tag, at, look, fov, w, h):
    cam.location = V(at)
    cam.data.sensor_fit = 'VERTICAL'
    cam.data.angle = math.radians(fov)
    cam.rotation_euler = (V(look) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.resolution_x, scene.render.resolution_y = w, h
    scene.render.filepath = os.path.splitext(PREVIEW)[0] + "-" + tag + ".png"
    bpy.ops.render.render(write_still=True)
EYE = (0, 0.36, 0.753)
shoot("seat", EYE, (0, 0.36 - 0.17, 0), 68, 760, 580)
shoot("down", EYE, (0, 0.36 - 0.753 * 0.48, 0), 84, 340, 640)
shoot("side", (0.62, 0.5, -0.05), (0.02, 0.03, 0.36), 44, 760, 580)
