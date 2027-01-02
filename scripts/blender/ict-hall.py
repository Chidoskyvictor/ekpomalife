"""
ICT centre: a lobby (ID desk, queue rope, waiting chairs) and, behind a glass partition, the CBT hall with
40 numbered computer booths (5 rows of 8, aisle in the middle) facing the invigilator's platform. Flat colours
on purpose. -> public/models/ict-hall.glb
Headless:  blender -b --factory-startup -P scripts/blender/ict-hall.py -- <out.glb> <tmp dir>
(then: npx gltf-transform meshopt <out.glb> public/models/ict-hall.glb)

GAME coordinates: game (x, y, z) = Blender (x, -y, z). Full walls at game -z and +x, where the room camera
expects them. Room x -6.1..6.1, hall z -7..4.6, lobby z 4.75..9. Keep in sync with lib/game/ict-hall.ts.

Everything of one colour is one mesh, so the whole room is a few dozen draw calls on a phone.
Objects named Shell* (ceiling, front and left walls) are shown only in third / first person.
"""
import bpy, math, os, sys

args = sys.argv[sys.argv.index("--") + 1:]
OUT, TMP = args[0], args[1]
os.makedirs(TMP, exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete()
scene = bpy.context.scene


def rgb(h):
    """#rrggbb -> linear, as Blender's colour inputs expect."""
    out = []
    for i in (1, 3, 5):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return out


def image(name, w, h, fn):
    """fn(x, y from the top) -> #rrggbb"""
    img = bpy.data.images.new(name, w, h, alpha=False)
    px = []
    for y in range(h):
        for x in range(w):
            c = fn(x, h - 1 - y)
            px += [int(c[1:3], 16) / 255, int(c[3:5], 16) / 255, int(c[5:7], 16) / 255, 1.0]
    img.pixels = px
    img.filepath_raw = os.path.join(TMP, name + ".png")
    img.file_format = 'PNG'
    img.save()
    return img


MATS = {}


def mat(name, color='#ffffff', img=None, rough=0.75, metal=0.0, glow=0.0, alpha=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Base Color"].default_value = (*rgb(color), 1)
    if glow:
        b.inputs["Emission Color"].default_value = (*rgb(color), 1)
        b.inputs["Emission Strength"].default_value = glow
    if img is not None:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = img
        t.interpolation = 'Closest'
        nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
        if glow:
            nt.links.new(t.outputs["Color"], b.inputs["Emission Color"])
    if alpha < 1:
        b.inputs["Alpha"].default_value = alpha
        m.surface_render_method = 'BLENDED'
    MATS[name] = m


# ---------- flat palette ----------
mat("IctFloor", '#cfdbe6', rough=0.5)
mat("IctAisle", '#b4c6d8', rough=0.5)
mat("LobbyFloor", '#ecd3ac', rough=0.55)
mat("IctCream", '#f5f0e4', rough=0.9)
mat("IctNavy", '#1f4580', rough=0.8)
mat("BoothBlue", '#3d82dc', rough=0.7)
mat("DeskWhite", '#fbfaf5', rough=0.5)
mat("ChairYellow", '#ffb92e', rough=0.6)
mat("LobbyCoral", '#f2695c', rough=0.6)
mat("Charcoal", '#252b36', rough=0.5)
mat("KeyGrey", '#c3cad3', rough=0.6)
mat("SteelGrey", '#7d8896', rough=0.45)
mat("AcWhite", '#ffffff', rough=0.5)
mat("PlantGreen", '#3fae63', rough=0.8)
mat("PaperWhite", '#fffdf5', rough=0.9)
mat("CorkTan", '#cf9a5d', rough=0.9)
mat("ClassWindowGlow", '#a9d8f2', rough=0.2)
mat("ClassTube", '#f2f8ff', rough=0.3)
mat("LedGreen", '#35e08d', glow=1.0)
mat("RoofGlass", '#bfe3f5', rough=0.1, alpha=0.2)
mat("RoofShellCeiling", '#f3f4f2', rough=0.95)
mat("RoofShellWall", '#f5f0e4', rough=0.9)
mat("RoofShellBand", '#1f4580', rough=0.8)
mat("Pavers", '#c9c2b4', rough=0.95)
mat("Asphalt", '#4a4f58', rough=0.95)
mat("RoadLine", '#f4eed8', rough=0.8)
mat("Kerb", '#e6e1d6', rough=0.9)
mat("BlockCream", '#efe3c8', rough=0.9)
mat("BlockSky", '#9fc6de', rough=0.9)
mat("BlockCoral", '#e9a48c', rough=0.9)
mat("RoofDark", '#59616e', rough=0.9)
mat("FacadeLit", '#4f6a86', rough=0.4)


DIGITS = {
    '0': '111101101101111', '1': '010110010010111', '2': '111001111100111', '3': '111001111001111', '4': '101101111001001',
    '5': '111100111001111', '6': '111100111101111', '7': '111001001001001', '8': '111101111101111', '9': '111101111001111',
}


def plate_px(x, y):
    """8 x 5 sheet of seat numbers 1-40, navy on yellow."""
    cx, cy, px, py = x // 16, y // 10, x % 16, y % 10
    n = str(cy * 8 + cx + 1)
    w = len(n) * 4 - 1
    gx, gy = px - (16 - w) // 2, py - 2
    if 0 <= gx < w and 0 <= gy < 5 and gx % 4 != 3 and DIGITS[n[gx // 4]][gy * 3 + gx % 4] == '1':
        return '#16305c'
    return '#ffd873'


mat("SeatPlates", img=image("seatplates", 128, 50, plate_px), rough=0.7)

# ---------- one mesh per (object, material) ----------
PARTS = {}


def part(m, obj=None):
    return PARTS.setdefault(obj or m, {'m': m, 'v': [], 'f': [], 'uv': []})


def face(p, pts, uvs=None):
    i = len(p['v'])
    p['v'] += [(x, -z, y) for x, y, z in pts]
    p['f'].append((i, i + 1, i + 2, i + 3))
    p['uv'] += uvs or [(0, 0), (1, 0), (1, 1), (0, 1)]


def box(m, x0, z0, x1, z1, y0, y1, obj=None, floor=False):
    """Box without its underside (never seen). `floor` keeps only the top."""
    p = part(m, obj)
    face(p, [(x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)])
    if floor:
        return
    face(p, [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)])
    face(p, [(x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0)])
    face(p, [(x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1)])
    face(p, [(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)])


def quad_z(m, x0, x1, y0, y1, z, uv=(0, 0, 1, 1)):
    """Flat picture facing +z."""
    a, b, c, d = uv
    face(part(m), [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], [(a, b), (c, b), (c, d), (a, d)])


def under(m, x0, z0, x1, z1, y, obj):
    """Flat piece facing down (the ceiling, seen from inside)."""
    face(part(m, obj), [(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)])


def text(name, body, m, size, x, y, z, turn=0.0):
    bpy.ops.object.text_add()
    t = bpy.context.active_object
    t.data.body = body
    t.data.size = size
    t.data.extrude = 0.015
    t.data.resolution_u = 2
    t.data.align_x = t.data.align_y = 'CENTER'
    t.rotation_euler = (math.radians(90), 0, turn)
    t.location = (x, -z, y)
    bpy.ops.object.convert(target='MESH')
    t = bpy.context.active_object
    t.name = name
    t.data.materials.clear()
    t.data.materials.append(MATS[m])
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


X0, X1, HZ0, HZ1, LZ0, LZ1 = -6.1, 6.1, -7.0, 4.6, 4.75, 9.0
H, BAND = 3.4, 1.1

# ================= floors and walls =================
box("IctFloor", X0, HZ0, X1, LZ0, -0.1, 0.0, floor=True)
box("IctAisle", -0.72, -5.2, 0.72, HZ1, 0.0, 0.006, floor=True)
box("LobbyFloor", X0, LZ0, X1, LZ1, -0.1, 0.0, floor=True)
# back wall (-z): navy band, cream above
box("IctNavy", X0 - 0.2, HZ0 - 0.25, X1 + 0.25, HZ0, 0.0, BAND)
box("IctCream", X0 - 0.2, HZ0 - 0.25, X1 + 0.25, HZ0, BAND, H)
# window wall (+x)
box("IctNavy", X1, HZ0, X1 + 0.25, LZ1, 0.0, BAND)
box("IctCream", X1, HZ0, X1 + 0.25, LZ1, BAND, 1.35)
box("IctCream", X1, HZ0, X1 + 0.25, LZ1, 2.55, H)
WIN = [(-5.9, -3.7), (-2.9, -0.7), (0.1, 2.3)]
edges = [HZ0] + [v for w in WIN for v in w] + [LZ1]
for i in range(0, len(edges), 2):
    box("IctCream", X1, edges[i], X1 + 0.25, edges[i + 1], 1.35, 2.55)
for z0, z1 in WIN:
    box("ClassWindowGlow", X1 + 0.1, z0, X1 + 0.14, z1, 1.35, 2.55)
    box("DeskWhite", X1 - 0.03, z0 - 0.05, X1 + 0.1, z1 + 0.05, 1.29, 1.36)
    box("DeskWhite", X1 - 0.02, (z0 + z1) / 2 - 0.03, X1 + 0.1, (z0 + z1) / 2 + 0.03, 1.35, 2.55)
# low sills on the two open sides
box("IctCream", X0 - 0.2, HZ0 - 0.25, X0, LZ1 + 0.2, 0.0, 0.25)
box("IctCream", X0 - 0.2, LZ1, -1.0, LZ1 + 0.2, 0.0, 0.25)
box("IctCream", 1.0, LZ1, X1 + 0.25, LZ1 + 0.2, 0.0, 0.25)

# glass partition with the hall's door in the middle
for x0, x1 in ((X0, -0.8), (0.8, X1)):
    box("IctNavy", x0, HZ1, x1, LZ0, 0.0, 0.7)
    box("RoofGlass", x0, HZ1 + 0.05, x1, LZ0 - 0.05, 0.7, 2.35)
    n = 4
    for k in range(n + 1):
        x = x0 + (x1 - x0) * k / n
        x = min(max(x, x0 + 0.03), x1 - 0.03)
        box("DeskWhite", x - 0.03, HZ1 + 0.03, x + 0.03, LZ0 - 0.03, 0.7, 2.35)
box("IctNavy", X0, HZ1, X1, LZ0, 2.35, 2.47)
box("IctNavy", -1.5, HZ1 - 0.02, 1.5, LZ0 + 0.04, 2.35, 2.9)
text("CbtHallSign", "CBT HALL", "PaperWhite", 0.4, 0, 2.62, LZ0 + 0.05)

# ================= the hall: platform, board, clock =================
PY = 0.2
box("IctAisle", -4.6, HZ0, 4.6, -5.3, 0.0, PY)
box("ChairYellow", -4.6, -5.32, 4.6, -5.26, 0.0, PY + 0.005)
# invigilator's desk
box("DeskWhite", -1.1, -6.2, 1.1, -5.6, PY + 0.74, PY + 0.79)
box("BoothBlue", -1.05, -5.68, 1.05, -5.62, PY, PY + 0.74)
for x in (-1.05, 1.0):
    box("BoothBlue", x, -6.15, x + 0.05, -5.65, PY, PY + 0.74)
box("PaperWhite", 0.35, -6.05, 0.62, -5.75, PY + 0.79, PY + 0.84)
box("LobbyCoral", -0.75, -5.95, -0.55, -5.8, PY + 0.79, PY + 0.95)
# rules board (left) and the clock panel (right; the game draws the time on ClockFace)
box("Charcoal", -4.3, HZ0, -0.9, HZ0 + 0.06, 1.35, 2.95)
box("DeskWhite", -4.22, HZ0 + 0.06, -0.98, HZ0 + 0.075, 1.43, 2.87)
text("RulesTitle", "EXAM RULES", "IctNavy", 0.3, -2.6, 2.6, HZ0 + 0.08)
text("RulesBody", "No phones   No talking\nFace your screen\nSubmit before time", "Charcoal", 0.23, -2.6, 2.0, HZ0 + 0.08)
box("Charcoal", 0.95, HZ0, 3.95, HZ0 + 0.08, 1.6, 2.75)
text("IctTitle", "ICT CENTRE", "IctNavy", 0.3, 2.45, 3.05, HZ0 + 0.01)

# ================= 40 booths: 5 rows of 8 =================
ROWS = [-3.6 + 1.6 * r for r in range(5)]
COLS = [-4.65, -3.55, -2.45, -1.35, 1.35, 2.45, 3.55, 4.65]
for r, z in enumerate(ROWS):
    for x0, x1 in ((-5.2, -0.8), (0.8, 5.2)):
        box("BoothBlue", x0, z - 0.34, x1, z - 0.3, 0.0, 1.22)       # back panel
        box("DeskWhite", x0, z - 0.3, x1, z + 0.3, 0.72, 0.76)        # desk top
        for k in range(5):                                            # dividers
            x = x0 + (x1 - x0) * k / 4
            box("BoothBlue", x - 0.02, z - 0.3, x + 0.02, z + 0.36, 0.0, 1.0)
    for c, x in enumerate(COLS):
        n = r * 8 + c
        # monitor, keyboard and the system unit under the desk (mice move: scripts/blender/desk-hands.py)
        # (the picture on the glass, 0.62 x 0.496, is drawn by components/ict/ict-screens.tsx)
        box("Charcoal", x - 0.33, z - 0.2, x + 0.33, z - 0.15, 0.88, 1.416)
        box("Charcoal", x - 0.04, z - 0.21, x + 0.04, z - 0.18, 0.76, 0.88)
        box("Charcoal", x - 0.12, z - 0.25, x + 0.12, z - 0.12, 0.76, 0.775)
        box("KeyGrey", x - 0.21, z + 0.02, x + 0.07, z + 0.15, 0.76, 0.78)
        box("Charcoal", x + 0.26, z - 0.25, x + 0.44, z + 0.15, 0.0, 0.42)
        # seat number on top of the monitor
        u, v = (n % 8) / 8, 1 - (n // 8 + 1) / 5
        box("DeskWhite", x - 0.14, z - 0.195, x + 0.14, z - 0.165, 1.416, 1.576)
        quad_z("SeatPlates", x - 0.13, x + 0.13, 1.426, 1.566, z - 0.162, (u, v, u + 1 / 8, v + 1 / 5))
        # chair
        cz = z + 0.62
        box("ChairYellow", x - 0.22, cz - 0.22, x + 0.22, cz + 0.2, 0.45, 0.51)
        box("ChairYellow", x - 0.21, cz + 0.2, x + 0.21, cz + 0.25, 0.62, 0.98)
        box("SteelGrey", x - 0.03, cz + 0.2, x + 0.03, cz + 0.235, 0.47, 0.64)
        box("SteelGrey", x - 0.03, cz - 0.03, x + 0.03, cz + 0.03, 0.05, 0.45)
        box("SteelGrey", x - 0.2, cz - 0.025, x + 0.2, cz + 0.025, 0.0, 0.05)
        box("SteelGrey", x - 0.025, cz - 0.2, x + 0.025, cz + 0.2, 0.0, 0.05)


def ac(face_x=None, x=0.0, z=0.0):
    if face_x:
        box("AcWhite", X1 - 0.24, z - 0.55, X1, z + 0.55, 2.75, 3.1)
        box("KeyGrey", X1 - 0.25, z - 0.48, X1 - 0.2, z + 0.48, 2.77, 2.82)
        box("LedGreen", X1 - 0.25, z + 0.4, X1 - 0.24, z + 0.44, 2.95, 2.98)
    else:
        box("AcWhite", x - 0.55, HZ0, x + 0.55, HZ0 + 0.24, 2.85, 3.2)
        box("KeyGrey", x - 0.48, HZ0 + 0.2, x + 0.48, HZ0 + 0.25, 2.87, 2.92)
        box("LedGreen", x + 0.4, HZ0 + 0.24, x + 0.44, HZ0 + 0.25, 3.05, 3.08)


ac(x=5.0)
ac(x=-5.2)
for z in (-3.3, 1.2, 7.0):
    ac(True, z=z)

# ================= the lobby =================
# ID desk, with its own computer
box("LobbyCoral", 1.5, 6.0, 3.3, 6.08, 0.0, 0.95)
box("LobbyCoral", 1.5, 5.5, 1.56, 6.0, 0.0, 0.76)
box("LobbyCoral", 3.24, 5.5, 3.3, 6.0, 0.0, 0.76)
box("DeskWhite", 1.5, 5.48, 3.3, 6.0, 0.76, 0.8)
box("DeskWhite", 1.44, 5.96, 3.36, 6.16, 0.95, 1.0)
box("Charcoal", 2.75, 5.72, 3.15, 5.76, 0.86, 1.14)
box("Charcoal", 2.92, 5.68, 2.98, 5.74, 0.8, 0.9)
box("PaperWhite", 1.75, 6.0, 2.0, 6.12, 1.0, 1.05)
text("IdSign", "ID CHECK", "PaperWhite", 0.24, 2.4, 0.5, 6.09)
# queue rope
for x in (-0.75, 0.75):
    for z in (5.5, 6.6, 7.7):
        box("Charcoal", x - 0.12, z - 0.12, x + 0.12, z + 0.12, 0.0, 0.03)
        box("ChairYellow", x - 0.025, z - 0.025, x + 0.025, z + 0.025, 0.03, 0.95)
    box("LobbyCoral", x - 0.012, 5.5, x + 0.012, 7.7, 0.82, 0.88)


def lobby_chair(x, z, turn):
    """turn 0: faces +z (back to the glass); 1: faces -x (back to the window wall)."""
    if turn == 0:
        box("LobbyCoral", x - 0.24, z - 0.2, x + 0.24, z + 0.22, 0.45, 0.51)
        box("LobbyCoral", x - 0.24, z - 0.25, x + 0.24, z - 0.2, 0.55, 0.98)
    else:
        box("LobbyCoral", x - 0.22, z - 0.24, x + 0.2, z + 0.24, 0.45, 0.51)
        box("LobbyCoral", x + 0.2, z - 0.24, x + 0.25, z + 0.24, 0.55, 0.98)
    for dx in (-0.18, 0.18):
        for dz in (-0.18, 0.18):
            box("SteelGrey", x + dx - 0.018, z + dz - 0.018, x + dx + 0.018, z + dz + 0.018, 0.0, 0.45)


for x in (-1.9, -2.7, -3.5, -4.3, -5.1):
    lobby_chair(x, 5.15, 0)
for z in (6.4, 7.2, 8.0):
    lobby_chair(5.7, z, 1)
# water dispenser, notice board, plants
box("AcWhite", 5.45, 4.95, 5.85, 5.35, 0.0, 1.0)
box("ClassWindowGlow", 5.52, 5.02, 5.78, 5.28, 1.0, 1.42)
box("CorkTan", X1 - 0.05, 5.9, X1, 8.5, 1.35, 2.45)
for i, (z, y) in enumerate(((6.2, 1.95), (6.75, 1.6), (7.25, 2.0), (7.75, 1.6), (8.2, 1.95))):
    box("PaperWhite" if i % 2 == 0 else "ChairYellow", X1 - 0.065, z - 0.17, X1 - 0.05, z + 0.17, y - 0.2, y + 0.2)
for x, z in ((-5.6, 8.5), (5.6, 8.6), (-5.5, -6.4), (5.5, -6.4)):
    box("IctNavy", x - 0.2, z - 0.2, x + 0.2, z + 0.2, 0.0, 0.42)
    for k, s in enumerate((0.3, 0.24, 0.16)):
        box("PlantGreen", x - s, z - s, x + s, z + s, 0.42 + k * 0.28, 0.75 + k * 0.28)
# doormat
box("IctNavy", -0.9, 8.3, 0.9, 8.9, 0.0, 0.015)

# ================= shell: only in third / first person =================
under("RoofShellCeiling", X0 - 0.2, HZ0 - 0.25, X1 + 0.25, LZ1 + 0.2, H, "ShellCeiling")
for z in (-5.0, -2.0, 1.0, 3.6, 6.6):
    for x in (-3.0, 3.0):
        box("ClassTube", x - 0.9, z - 0.07, x + 0.9, z + 0.07, H - 0.07, H - 0.01, "ShellTubes")
        under("ClassTube", x - 0.9, z - 0.07, x + 0.9, z + 0.07, H - 0.07, "ShellTubes")
box("RoofShellBand", X0 - 0.2, HZ0, X0, LZ1, 0.25, BAND, "ShellBand")
box("RoofShellWall", X0 - 0.2, HZ0, X0, LZ1, BAND, H, "ShellWall")
for x0, x1 in ((X0 - 0.2, -1.0), (1.0, X1 + 0.25)):
    box("RoofShellBand", x0, LZ1, x1, LZ1 + 0.2, 0.25, BAND, "ShellBand")
    box("RoofShellWall", x0, LZ1, x1, LZ1 + 0.2, BAND, H, "ShellWall")
box("RoofShellWall", -1.0, LZ1, 1.0, LZ1 + 0.2, 2.35, H, "ShellWall")

# ================= outside (the whole model is centred on x 1, z 3: the room camera looks there) =================
OX0, OX1, OZ0, OZ1 = -22.0, 24.0, -21.0, 27.0
box("Asphalt", OX0, OZ0, OX1, OZ1, -0.2, -0.16, floor=True)
box("Pavers", X0 - 3, HZ0 - 3, X1 + 3, LZ1 + 3, -0.16, -0.1, floor=True)
for a, b, c, d in ((X0 - 3.2, HZ0 - 3.2, X1 + 3.2, HZ0 - 3), (X0 - 3.2, LZ1 + 3, X1 + 3.2, LZ1 + 3.2),
                   (X0 - 3.2, HZ0 - 3.2, X0 - 3, LZ1 + 3.2), (X1 + 3, HZ0 - 3.2, X1 + 3.2, LZ1 + 3.2)):
    box("Kerb", a, b, c, d, -0.16, 0.02)
for i in range(14):
    box("RoadLine", -21 + i * 3.3, -12.1, -19.4 + i * 3.3, -11.94, -0.16, -0.14, floor=True)
    box("RoadLine", 12.9, -20 + i * 3.4, 13.06, -18.4 + i * 3.4, -0.16, -0.14, floor=True)


def block(m, x0, z0, x1, z1, floors):
    h = floors * 3.2
    box(m, x0, z0, x1, z1, -0.16, h)
    box("RoofDark", x0 - 0.25, z0 - 0.25, x1 + 0.25, z1 + 0.25, h, h + 0.35)
    for f in range(floors):
        y = f * 3.2 + 1.0
        for k in range(int((x1 - x0 - 1) // 2.2)):
            box("FacadeLit", x0 + 1 + k * 2.2, z1, x0 + 2.2 + k * 2.2, z1 + 0.05, y, y + 1.4)
        for k in range(int((z1 - z0 - 1) // 2.2)):
            box("FacadeLit", x0 - 0.05, z0 + 1 + k * 2.2, x0, z0 + 2.2 + k * 2.2, y, y + 1.4)


block("BlockCream", -20, -20.5, -3, -14, 4)
block("BlockSky", 1, -20.5, 11, -14, 3)
block("BlockCoral", 15.5, -12, 23.5, 3, 4)
block("BlockCream", 15.5, 6, 23.5, 20, 3)

# ---------- write the meshes ----------
for name, p in PARTS.items():
    me = bpy.data.meshes.new(name)
    me.from_pydata(p['v'], [], p['f'])
    uv = me.uv_layers.new(name="UVMap")
    for i, c in enumerate(p['uv']):
        uv.data[i].uv = c
    me.materials.append(MATS[p['m']])
    me.update()
    scene.collection.objects.link(bpy.data.objects.new(name, me))

# the clock's face is its own mesh: the game paints the time on it
me = bpy.data.meshes.new("ClockFace")
me.from_pydata([(x, -(HZ0 + 0.085), y) for x, y in ((1.05, 1.7), (3.85, 1.7), (3.85, 2.65), (1.05, 2.65))], [], [(0, 1, 2, 3)])
uv = me.uv_layers.new(name="UVMap")
for i, c in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
    uv.data[i].uv = c
me.materials.append(MATS["Charcoal"])
scene.collection.objects.link(bpy.data.objects.new("ClockFace", me))

# tree ferns round the courtyard: one mesh, instanced
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets", "tree-fern.glb"))
new = [o for o in bpy.data.objects if o not in before]
meshes = [o for o in new if o.type == 'MESH']
others = [o.name for o in new if o.type != 'MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
if len(meshes) > 1:
    bpy.ops.object.join()
fern = bpy.context.active_object
for n in others:
    bpy.data.objects.remove(bpy.data.objects[n], do_unlink=True)
for i, (x, z, s) in enumerate(((-8, -8.6, 0.55), (0, -8.8, 0.5), (7.9, -8.6, 0.58), (7.9, 2, 0.5), (7.9, 10.6, 0.55))):
    o = fern if i == 0 else fern.copy()
    if i:
        scene.collection.objects.link(o)
    o.name = f"Fern_{i}"
    o.location = (x, -z, -0.1)
    o.scale = (s, s, s)
    o.rotation_euler = (0, 0, i * 1.3)

bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_apply=True, export_lights=False, export_cameras=False)
print("EXPORTED", OUT, len(scene.objects), "objects", sum(len(p['f']) for p in PARTS.values()) * 2, "triangles")
