#!/usr/bin/env python3
"""
voxlib.py — Standard MagicaVoxel v150 .vox + Blockbench .bbmodel + baked 4-neighbor AO culled OBJ/GLB library.
Zero dark per-voxel grid lines; coplanar welded faces; exact Nearest palette sampling + linear 4-corner AO.
"""
import base64
import io
import json
import math
import os
import struct
import uuid
import zlib
from collections import defaultdict


def _encode_png_rgb(width, height, pixel_fn):
    """Pure-stdlib minimal RGB PNG encoder (works inside Blender's embedded Python too)."""
    raw = bytearray()
    for y in range(height):
        raw.append(0)  # filter type 0
        for x in range(width):
            r, g, b = pixel_fn(x, y)
            raw.extend((r, g, b))

    def chunk(tag, data):
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    idat = zlib.compress(bytes(raw), 6)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


def hex_to_rgb(h):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def srgb_to_linear(c):
    c = max(0.0, min(1.0, c / 255.0))
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


# ---------------------------------------------------------------------------
# Palette definition (unified matte-satin micro-voxel palette)
# ---------------------------------------------------------------------------
PALETTE_HEX = {
    # Island / Plinth
    "grassLit":   "#8CE45E",
    "grassMid":   "#54C448",
    "grassDeep":  "#3A9E3C",
    "grassEdge":  "#2B7E34",
    "dirtLit":    "#BA7E4A",
    "dirtMid":    "#965D38",
    "dirtDark":   "#76482A",
    "stoneLit":   "#A4B2C2",
    "stoneMid":   "#8494A8",
    "stoneDark":  "#64748A",
    "stoneDeep":  "#48566B",
    "flowerY":    "#FFE256",
    "flowerW":    "#FFFFFF",
    "flowerP":    "#FF9AC6",
    "pebble":     "#C6D0DA",
    # Hero Cap / Tunic
    "capHi":      "#78EE5A",
    "capMid":     "#28C44A",
    "capShadow":  "#189648",
    "capDeep":    "#106E46",
    # Hair
    "hairHi":     "#FFE878",
    "hairMid":    "#F4BE34",
    "hairShade":  "#CE8620",
    "hairDeep":   "#9C5E18",
    # Skin & Face
    "skinHi":     "#FFE4C4",
    "skinMid":    "#F8C698",
    "skinShade":  "#E09C70",
    "blush":      "#FF9A94",
    "mouth":      "#C87258",
    "eyeDark":    "#141C3E",
    "eyeWhite":   "#FFFFFF",
    # Trousers / Leather / Boots
    "trouser":    "#34425C",
    "trouserDk":  "#242F45",
    "bootHi":     "#BC6A2E",
    "bootMid":    "#8E4820",
    "bootDark":   "#5E2E18",
    "beltDark":   "#4C2816",
    "beltHi":     "#743E22",
    # Gold / Silver / Steel
    "goldHi":     "#FFE872",
    "goldMid":    "#F2B82C",
    "goldShade":  "#C48418",
    "silverHi":   "#F4FEFF",
    "silverMid":  "#C4E8F8",
    "cyanBlade":  "#78CEF4",
    "steelCore":  "#98D4F0",
    # Shield
    "shieldDark": "#163488",
    "shieldMid":  "#2660E4",
    "shieldLt":   "#4A94FA",
    # World: Spruce Pine
    "pineLit":    "#5CB85A",
    "pineMid":    "#2E7E46",
    "pineDark":   "#1D5A3A",
    "pineDeep":   "#144232",
    "trunkMid":   "#4E3524",
    "trunkDark":  "#382418",
    "trunkLit":   "#684A32",
    # World: Cottage / Bridge / Courtyard
    "plasterLit": "#EFE4CE",
    "plasterMid": "#DCCBAE",
    "plasterDk":  "#C4B090",
    "timberDark": "#42291A",
    "timberMid":  "#5E3C26",
    "timberHi":   "#7A5034",
    "roofHi":     "#7A8CA4",
    "roofMid":    "#586A82",
    "roofDark":   "#3E4D63",
    "roofMoss":   "#4D7354",
    "cobbleLit":  "#9AA8B8",
    "cobbleMid":  "#7B8A9C",
    "cobbleDark": "#5E6C80",
    "mossLit":    "#78B85C",
    "mossMid":    "#4C8E46",
    "mossDark":   "#326B38",
    "plankHi":    "#BA8A56",
    "plankMid":   "#946A3E",
    "plankDark":  "#6E4C2A",
    "pondDeep":   "#154A62",
    "pondMid":    "#1F7688",
    "pondLight":  "#3CB0B0",
    "lily":       "#4EA64C",
    "dirtPath":   "#BCA074",
    # Emissive glows
    "windowGlow": "#FFB63C",
    "windowHot":  "#FFE084",
    "lanternGlow":"#FFC44D",
    "lanternHot": "#FFF2B8",
    "ironDark":   "#2A323E",
    "ironMid":    "#444F5E",
    "signRed":    "#D81E32",
    "signRedBr":  "#EE3446",
    "signRedDk":  "#A01424",
    "labelCream": "#EAD8C4",
    "labelLine":  "#B87C7C",
    "charcoalDark": "#282E38",
    "shutterDark": "#363E4C",
    "shutterMid":  "#7E90A6",
    "shutterHi":   "#C2D2E2",
}

PALETTE_EMISSIVE = {
    "windowGlow": 1.8,
    "windowHot":  2.3,
    "lanternGlow":2.1,
    "lanternHot": 2.7,
    "signRed":    1.45,
    "signRedBr":  1.62,
    "signRedDk":  0.85,
    "labelCream": 0.80,
    "labelLine":  0.24,
    "shutterDark":0.14,
    "shutterMid": 0.46,
    "shutterHi":  0.78,
}


def build_palette_arrays(palette_hex=None, emissive_map=None):
    """Return ordered color names, rgb dict, emissive dict, and name->index (1-based for .vox)."""
    palette_hex = palette_hex or PALETTE_HEX
    emissive_map = emissive_map or PALETTE_EMISSIVE
    names = list(palette_hex.keys())
    if len(names) > 255:
        raise ValueError("Palette exceeds 255 MagicaVoxel colors")
    rgb = {n: hex_to_rgb(palette_hex[n]) for n in names}
    idx_to_name = {i + 1: n for i, n in enumerate(names)}
    name_to_idx = {n: i + 1 for i, n in enumerate(names)}
    emissive = {n: emissive_map.get(n, 0.0) for n in names}
    return names, rgb, name_to_idx, idx_to_name, emissive


# ---------------------------------------------------------------------------
# Voxel Grid
# ---------------------------------------------------------------------------
class VoxelGrid:
    def __init__(self):
        self.voxels = {}  # (x, y, z) -> color_name

    def set(self, x, y, z, color):
        if color is None:
            self.voxels.pop((x, y, z), None)
        else:
            self.voxels[(x, y, z)] = color

    def clear(self, x, y, z):
        self.voxels.pop((x, y, z), None)

    def get(self, x, y, z):
        return self.voxels.get((x, y, z))

    def has(self, x, y, z):
        return (x, y, z) in self.voxels

    def box(self, x0, y0, z0, x1, y1, z1, color, skip_existing=False):
        """Inclusive integer box fill."""
        for x in range(min(x0, x1), max(x0, x1) + 1):
            for y in range(min(y0, y1), max(y0, y1) + 1):
                for z in range(min(z0, z1), max(z0, z1) + 1):
                    if skip_existing and (x, y, z) in self.voxels:
                        continue
                    self.voxels[(x, y, z)] = color

    def bounds(self):
        if not self.voxels:
            return (0, 0, 0, 1, 1, 1)
        xs = [p[0] for p in self.voxels]
        ys = [p[1] for p in self.voxels]
        zs = [p[2] for p in self.voxels]
        return (min(xs), min(ys), min(zs), max(xs), max(ys), max(zs))

    def subgrid(self, predicate):
        """Extract voxels matching predicate(x, y, z, color) into a new VoxelGrid."""
        g = VoxelGrid()
        for pos, col in self.voxels.items():
            if predicate(pos[0], pos[1], pos[2], col):
                g.voxels[pos] = col
        return g

    def copy(self):
        g = VoxelGrid()
        g.voxels = dict(self.voxels)
        return g


# ---------------------------------------------------------------------------
# MagicaVoxel .vox v150 Writer & Reader
# ---------------------------------------------------------------------------
def _vox_chunk(cid, content=b"", children=b""):
    return cid + struct.pack("<II", len(content), len(children)) + content + children


def write_vox(grid, filepath, palette_hex=None):
    """Write valid MagicaVoxel .vox v150 binary with SIZE, XYZI, RGBA chunks.
    In MagicaVoxel / Goxel: X=right, Y=depth(back), Z=up.
    """
    names, rgb, name_to_idx, _, _ = build_palette_arrays(palette_hex)
    if not grid.voxels:
        raise ValueError("Cannot write empty VoxelGrid")
    x0, y0, z0, x1, y1, z1 = grid.bounds()
    sx, sy, sz = x1 - x0 + 1, y1 - y0 + 1, z1 - z0 + 1
    # Write SIZE, XYZI, RGBA
    size_content = struct.pack("<III", sx, sy, sz)
    vox_bytes = bytearray(struct.pack("<I", len(grid.voxels)))
    for (x, y, z), col in grid.voxels.items():
        if col not in name_to_idx:
            raise KeyError(f"Unknown color {col}")
        vox_bytes += struct.pack("<BBBB", x - x0, y - y0, z - z0, name_to_idx[col])
    # RGBA chunk: 256 entries; index i in RGBA corresponds to XYZI color index i+1
    rgba = bytearray(256 * 4)
    for i, n in enumerate(names):
        r, g, b = rgb[n]
        rgba[i * 4 : i * 4 + 4] = bytes((r, g, b, 255))
    # Reserved tail slots 255: fill with neutral grey
    for i in range(len(names), 256):
        rgba[i * 4 : i * 4 + 4] = bytes((128, 128, 128, 255))

    children = (
        _vox_chunk(b"SIZE", size_content)
        + _vox_chunk(b"XYZI", bytes(vox_bytes))
        + _vox_chunk(b"RGBA", bytes(rgba))
    )
    main = _vox_chunk(b"MAIN", b"", children)
    data = b"VOX " + struct.pack("<I", 150) + main
    os.makedirs(os.path.dirname(os.path.abspath(filepath)), exist_ok=True)
    with open(filepath, "wb") as f:
        f.write(data)
    return {
        "path": filepath,
        "bytes": len(data),
        "size": [sx, sy, sz],
        "origin": [x0, y0, z0],
        "num_voxels": len(grid.voxels),
    }


def read_vox(filepath, palette_hex=None):
    """Read standard MagicaVoxel .vox v150 binary back into VoxelGrid (preserving offset to >=0)."""
    with open(filepath, "rb") as f:
        data = f.read()
    if data[:4] != b"VOX ":
        raise ValueError(f"Invalid .vox magic: {data[:4]!r}")
    version = struct.unpack("<I", data[4:8])[0]
    names, rgb, name_to_idx, idx_to_name, _ = build_palette_arrays(palette_hex)
    pos = 8
    size = None
    voxels_raw = None
    rgba_pal = None

    def parse_chunks(start, end):
        nonlocal size, voxels_raw, rgba_pal
        p = start
        while p < end:
            cid = data[p : p + 4]
            c_len, ch_len = struct.unpack("<II", data[p + 4 : p + 12])
            content = data[p + 12 : p + 12 + c_len]
            child_start = p + 12 + c_len
            child_end = child_start + ch_len
            if cid == b"SIZE":
                size = struct.unpack("<III", content[:12])
            elif cid == b"XYZI":
                n = struct.unpack("<I", content[:4])[0]
                voxels_raw = content[4 : 4 + n * 4]
            elif cid == b"RGBA":
                rgba_pal = content
            if ch_len > 0:
                parse_chunks(child_start, child_end)
            p = child_end

    parse_chunks(8, len(data))
    if size is None or voxels_raw is None:
        raise ValueError("Missing SIZE or XYZI chunk in .vox")
    g = VoxelGrid()
    n = len(voxels_raw) // 4
    for i in range(n):
        x, y, z, ci = struct.unpack("<BBBB", voxels_raw[i * 4 : i * 4 + 4])
        if ci in idx_to_name:
            col = idx_to_name[ci]
        elif rgba_pal is not None and (ci - 1) < 256:
            r, gg, b, a = rgba_pal[(ci - 1) * 4 : (ci - 1) * 4 + 4]
            col = f"#{r:02x}{gg:02x}{b:02x}"
        else:
            col = names[(ci - 1) % len(names)]
        g.set(x, y, z, col)
    return g, {"version": version, "size": size, "num_voxels": n}


# ---------------------------------------------------------------------------
# True Baked 4-Neighbor Corner Ambient Occlusion + Face Culling
# ---------------------------------------------------------------------------
# For each face direction: normal n, 4 vertices CCW when viewed from outside (+n),
# and the 2 tangent axes (u, v) so vertex offsets s_u, s_v in {-1, +1}.
FACES = {
    (1, 0, 0): {   # +X
        "n": (1, 0, 0),
        "verts": [(1, 0, 0), (1, 1, 0), (1, 1, 1), (1, 0, 1)],
        "u": (0, 1, 0), "v": (0, 0, 1),
        "uv_s": [(-1, -1), (1, -1), (1, 1), (-1, 1)],
    },
    (-1, 0, 0): {  # -X
        "n": (-1, 0, 0),
        "verts": [(0, 0, 0), (0, 0, 1), (0, 1, 1), (0, 1, 0)],
        "u": (0, 1, 0), "v": (0, 0, 1),
        "uv_s": [(-1, -1), (-1, 1), (1, 1), (1, -1)],
    },
    (0, 1, 0): {   # +Y (back)
        "n": (0, 1, 0),
        "verts": [(0, 1, 0), (0, 1, 1), (1, 1, 1), (1, 1, 0)],
        "u": (1, 0, 0), "v": (0, 0, 1),
        "uv_s": [(-1, -1), (-1, 1), (1, 1), (1, -1)],
    },
    (0, -1, 0): {  # -Y (front)
        "n": (0, -1, 0),
        "verts": [(0, 0, 0), (1, 0, 0), (1, 0, 1), (0, 0, 1)],
        "u": (1, 0, 0), "v": (0, 0, 1),
        "uv_s": [(-1, -1), (1, -1), (1, 1), (-1, 1)],
    },
    (0, 0, 1): {   # +Z (top)
        "n": (0, 0, 1),
        "verts": [(0, 0, 1), (1, 0, 1), (1, 1, 1), (0, 1, 1)],
        "u": (1, 0, 0), "v": (0, 1, 0),
        "uv_s": [(-1, -1), (1, -1), (1, 1), (-1, 1)],
    },
    (0, 0, -1): {  # -Z (bottom)
        "n": (0, 0, -1),
        "verts": [(0, 0, 0), (0, 1, 0), (1, 1, 0), (1, 0, 0)],
        "u": (1, 0, 0), "v": (0, 1, 0),
        "uv_s": [(-1, -1), (-1, 1), (1, 1), (1, -1)],
    },
}

# Smooth, crisp voxel corner AO levels (0 = fully open, 3 = inner corner)
AO_LEVELS = (1.0, 0.84, 0.71, 0.60)


def compute_face_ao(solid_set, x, y, z, face):
    """True 4-neighbor corner AO (3 in-plane neighbors per vertex: side1, side2, corner)."""
    n = face["n"]
    u = face["u"]
    v = face["v"]
    ax, ay, az = x + n[0], y + n[1], z + n[2]
    su = face["uv_s"]
    out = []
    for (du, dv) in su:
        s1 = (ax + u[0] * du, ay + u[1] * du, az + u[2] * du) in solid_set
        s2 = (ax + v[0] * dv, ay + v[1] * dv, az + v[2] * dv) in solid_set
        c = (ax + u[0] * du + v[0] * dv, ay + u[1] * du + v[1] * dv, az + u[2] * du + v[2] * dv) in solid_set
        if s1 and s2:
            lvl = 3
        else:
            lvl = int(s1) + int(s2) + int(c)
        out.append(AO_LEVELS[lvl])
    return out


def extract_culled_faces(grids, offset=(0, 0, 0), highlight_map=None):
    """Extract culled exterior faces for one or multiple VoxelGrids treated as one solid set.
    Returns list of face dicts with:
      pos (x,y,z), face_key, verts (4 xyz), color_name, emissive, uv_q (list of 4 [u,v]), ao (4 floats)
    """
    if isinstance(grids, VoxelGrid):
        grids = [grids]
    solid = set()
    col_map = {}
    for g in grids:
        solid.update(g.voxels.keys())
        col_map.update(g.voxels)
    ox, oy, oz = offset
    faces_out = []
    for (x, y, z), col in col_map.items():
        # Skip interior voxels quickly
        if (
            (x + 1, y, z) in solid and (x - 1, y, z) in solid
            and (x, y + 1, z) in solid and (x, y - 1, z) in solid
            and (x, y, z + 1) in solid and (x, y, z - 1) in solid
        ):
            continue
        for fkey, face in FACES.items():
            nx, ny, nz = x + fkey[0], y + fkey[1], z + fkey[2]
            if (nx, ny, nz) in solid:
                continue
            ao = compute_face_ao(solid, x, y, z, face)
            out_col = col
            if highlight_map and (x, y, z, fkey) in highlight_map:
                out_col = highlight_map[(x, y, z, fkey)]
            verts = [
                (x + vx + ox, y + vy + oy, z + vz + oz)
                for (vx, vy, vz) in face["verts"]
            ]
            faces_out.append({
                "pos": (x, y, z),
                "fkey": fkey,
                "verts": verts,
                "color": out_col,
                "ao": ao,
            })
    return faces_out


def _triangulate_ao_quad(verts, ao):
    """Split quad into 2 triangles choosing diagonal that minimizes AO interpolation anisotropy."""
    # Vertices 0,1,2,3 CCW
    # Compare diagonal 0-2 vs 1-3
    if abs(ao[0] - ao[2]) + abs(ao[1] - ao[3]) > 0.01:
        # Prefer diagonal connecting similar AO or higher sum
        d02 = ao[0] + ao[2]
        d13 = ao[1] + ao[3]
        if d02 >= d13:
            return [(0, 1, 2), (0, 2, 3)]
        else:
            return [(0, 1, 3), (1, 2, 3)]
    return [(0, 1, 2), (0, 2, 3)]


def build_palette_and_emissive_pngs(palette_hex=None, emissive_map=None, cell=4):
    """Build crisp 16x16-cell (or N-cell) palette atlas + emissive mask PNG.
    Layout: width = 16 columns x cell, height = H rows x cell.
    Index 0: black unused / non-emissive
    Indices 1..N: color swatches.
    Returns: (palette_png_bytes, emissive_png_bytes, tex_w, tex_h, uv_for_name)
    """
    names, rgb, name_to_idx, _, emissive = build_palette_arrays(palette_hex, emissive_map)
    cell = 4
    cols = 16
    rows = (len(names) + 1 + cols - 1) // cols
    w, h = cols * cell, rows * cell
    pal_grid = [(255, 255, 255)] * (cols * rows)
    emi_grid = [(0, 0, 0)] * (cols * rows)

    for i, n in enumerate(names):
        slot = i + 1
        r, g, b = rgb[n]
        pal_grid[slot] = (r, g, b)
        em = emissive.get(n, 0.0)
        if em > 0.0:
            scale = min(1.0, 0.65 + 0.14 * em)
            emi_grid[slot] = (int(r * scale), int(g * scale), int(b * scale))

    def sample_pal(px, py):
        slot = (py // cell) * cols + (px // cell)
        return pal_grid[slot] if slot < len(pal_grid) else (255, 255, 255)

    def sample_emi(px, py):
        slot = (py // cell) * cols + (px // cell)
        return emi_grid[slot] if slot < len(emi_grid) else (0, 0, 0)

    pal_png = _encode_png_rgb(w, h, sample_pal)
    emi_png = _encode_png_rgb(w, h, sample_emi)

    uv_for_name = {}
    uv_white = (
        (0.5 * cell / w, 0.5 * cell / h),
        ((0.5 + cell) / w, (0.5 + cell) / h),
    )
    for i, n in enumerate(names):
        slot = i + 1
        cx = slot % cols
        cy = slot // cols
        u = (cx * cell + cell * 0.5) / w
        # glTF 2.0 UV origin (0,0) is TOP-LEFT of PNG image, so v = row_center / h
        v = (cy * cell + cell * 0.5) / h
        uv_for_name[n] = (u, v)

    return pal_png, emi_png, w, h, uv_for_name, uv_white


def write_obj_with_meta(parts_dict, out_dir, palette_hex=None):
    """Export modular hero part OBJs + sidecar metadata JSON for Blender 5.3.1 rigging.
    parts_dict: {part_name: VoxelGrid}
    Each part OBJ uses exact culled outer faces for clean bmesh remove_doubles weld.
    Sidecar JSON stores per-part: list of faces (center, normal, color, ao[4], vertex positions) so
    Blender can preserve exact palette/UV/4-neighbor AO after merging vertices!
    """
    os.makedirs(out_dir, exist_ok=True)
    meta = {"parts": {}, "palette": palette_hex or PALETTE_HEX}
    for pname, grid in parts_dict.items():
        if not grid.voxels:
            continue
        faces = extract_culled_faces(grid)
        obj_path = os.path.join(out_dir, f"{pname}.obj")
        lines = [f"# Micro-voxel part {pname} (culled outer shell)\n", f"o {pname}\n"]
        face_lines = []
        # Write unique vertices per part for compact clean OBJ
        vmap = {}
        vlist = []
        face_records = []

        def vid(pt):
            k = (round(pt[0], 4), round(pt[1], 4), round(pt[2], 4))
            if k not in vmap:
                vmap[k] = len(vlist) + 1
                vlist.append(k)
            return vmap[k]

        for f in faces:
            # Write unwelded per-face quad vertices (standard box/voxel OBJ style) so Blender's
            # bmesh.ops.remove_doubles / Merge by Distance genuinely welds seam vertices.
            base_idx = len(vlist) + 1
            for pt in f["verts"]:
                vlist.append((round(pt[0], 4), round(pt[1], 4), round(pt[2], 4)))
            face_lines.append(f"f {base_idx} {base_idx + 1} {base_idx + 2} {base_idx + 3}\n")
            cx = sum(v[0] for v in f["verts"]) / 4.0
            cy = sum(v[1] for v in f["verts"]) / 4.0
            cz = sum(v[2] for v in f["verts"]) / 4.0
            face_records.append({
                "center": [cx, cy, cz],
                "normal": list(f["fkey"]),
                "color": f["color"],
                "ao": f["ao"],
                "verts": f["verts"],
            })
        for v in vlist:
            lines.append(f"v {v[0]:.4f} {v[1]:.4f} {v[2]:.4f}\n")
        lines.extend(face_lines)
        with open(obj_path, "w") as fp:
            fp.writelines(lines)
        meta["parts"][pname] = {
            "obj": obj_path,
            "voxels": len(grid.voxels),
            "faces": face_records,
        }
    meta_path = os.path.join(out_dir, "hero_parts_meta.json")
    with open(meta_path, "w") as fp:
        json.dump(meta, fp)
    return meta_path


def write_bbmodel(part_grids, filepath, palette_hex=None):
    """Write a valid Blockbench 4.x/5.x .bbmodel JSON with embedded PNG palette texture,
    merged cuboid elements, per-face UVs, and part groups in outliner."""
    pal_bytes, _, tex_w, tex_h, uv_for_name, _ = build_palette_and_emissive_pngs(palette_hex)
    tex_b64 = base64.b64encode(pal_bytes).decode("ascii")
    names, rgb, name_to_idx, _, _ = build_palette_arrays(palette_hex)
    # 16-col palette layout: match build_palette_and_emissive_pngs indices:
    # slot = name_to_idx[col] -> col = slot % 16, row = slot // 16 (with cell=4 -> w=64, h=64)
    cols = 16
    cell = 4

    # Compute global bounds across all parts so Blockbench coords are clean positive integers
    # Mapping: grid (x, y, z) -> BB (x - min_x, z - min_z, -(y - max_y)) => positive [0..W],[0..H],[0..D]
    all_voxels = {}
    for g in part_grids.values():
        all_voxels.update(g.voxels)
    xs = [p[0] for p in all_voxels]
    ys = [p[1] for p in all_voxels]
    zs = [p[2] for p in all_voxels]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    min_z, max_z = min(zs), max(zs)

    def bb_swatch_uv(col):
        slot = name_to_idx[col]
        cx = slot % cols
        cy = slot // cols
        # Blockbench UVs are in texture pixel coordinates ([0..tex_w, 0..tex_h])
        px = cx * cell + 0.5
        py = cy * cell + 0.5
        return [round(px, 2), round(py, 2), round(px + 1.0, 2), round(py + 1.0, 2)]

    elements = []
    outliner = []
    for gname, grid in part_grids.items():
        if not grid.voxels:
            continue
        group_children = []
        # Greedy merge adjacent voxels of same color into boxes along X, then Y, then Z
        remaining = dict(grid.voxels)
        boxes = []
        # Sort by (z, y, x)
        coords = sorted(remaining.keys(), key=lambda p: (p[2], p[1], p[0]))
        for p in coords:
            if p not in remaining:
                continue
            col = remaining[p]
            x0, y0, z0 = p
            # Expand along X
            x1 = x0
            while (x1 + 1, y0, z0) in remaining and remaining[(x1 + 1, y0, z0)] == col:
                x1 += 1
            # Expand along Y
            y1 = y0
            while True:
                ok = True
                for xx in range(x0, x1 + 1):
                    if (xx, y1 + 1, z0) not in remaining or remaining[(xx, y1 + 1, z0)] != col:
                        ok = False
                        break
                if not ok:
                    break
                y1 += 1
            # Expand along Z
            z1 = z0
            while True:
                ok = True
                for xx in range(x0, x1 + 1):
                    for yy in range(y0, y1 + 1):
                        if (xx, yy, z1 + 1) not in remaining or remaining[(xx, yy, z1 + 1)] != col:
                            ok = False
                            break
                    if not ok:
                        break
                if not ok:
                    break
                z1 += 1
            for xx in range(x0, x1 + 1):
                for yy in range(y0, y1 + 1):
                    for zz in range(z0, z1 + 1):
                        del remaining[(xx, yy, zz)]
            boxes.append((x0, y0, z0, x1, y1, z1, col))

        # Convert boxes to Blockbench elements
        # BB mapping: bx = x - min_x, by = z - min_z, bz = (max_y - y)  so voxel [x,x+1]x[y,y+1]x[z,z+1]
        # maps to [bx, bx+1] x [by, by+1] x [max_y-y-1, max_y-y]
        for (x0, y0, z0, x1, y1, z1, col) in boxes:
            bb_from = [x0 - min_x, z0 - min_z, max_y - y1]
            bb_to = [x1 + 1 - min_x, z1 + 1 - min_z, max_y - y0]
            uu = bb_swatch_uv(col)
            origin = [
                round((bb_from[0] + bb_to[0]) * 0.5, 2),
                round(bb_from[1], 2),
                round((bb_from[2] + bb_to[2]) * 0.5, 2),
            ]
            faces = {
                d: {"uv": uu, "texture": 0}
                for d in ("north", "east", "south", "west", "up", "down")
            }
            elem = {
                "name": f"{gname}_{col}",
                "box_uv": False,
                "rescale": False,
                "locked": False,
                "light_emission": 10 if PALETTE_EMISSIVE.get(col, 0.0) > 0 else 0,
                "export": True,
                "visibility": True,
                "allow_mirror_modeling": True,
                "from": bb_from,
                "to": bb_to,
                "autouv": 0,
                "color": 0,
                "origin": origin,
                "faces": faces,
                "type": "cube",
                "uuid": str(uuid.uuid4()),
            }
            elements.append(elem)
            group_children.append(elem["uuid"])

        # Add bone/group stub too for easy animation in Blockbench
        outliner.append({
            "name": gname,
            "origin": [0, 0, 0],
            "color": 0,
            "uuid": str(uuid.uuid4()),
            "export": True,
            "mirror_uv": False,
            "isOpen": True,
            "locked": False,
            "visibility": True,
            "autouv": 0,
            "children": group_children,
        })

    bbmodel = {
        "meta": {
            "format_version": "4.10",
            "model_format": "free",
            "box_uv": False,
        },
        "name": "hero_08",
        "model_identifier": "hero_08",
        "visible_box": [max_x - min_x + 1, max_z - min_z + 1, max_y - min_y + 1],
        "variable_placeholders": "",
        "variable_placeholder_buttons": [],
        "timeline_setup": {},
        "resolution": {"width": tex_w, "height": tex_h},
        "elements": elements,
        "outliner": outliner,
        "textures": [
            {
                "path": "",
                "name": "hero_08_palette.png",
                "folder": "textures",
                "namespace": "",
                "id": "0",
                "width": tex_w,
                "height": tex_h,
                "uv_width": tex_w,
                "uv_height": tex_h,
                "particle": False,
                "use_as_default": False,
                "layers_enabled": False,
                "sync_to_project": "",
                "render_mode": "default",
                "render_sides": "auto",
                "frame_time": 0,
                "frame_order_type": "loop",
                "frame_order": "",
                "frame_interpolate": False,
                "visible": True,
                "internal": True,
                "saved": True,
                "uuid": str(uuid.uuid4()),
                "relative_path": "",
                "source": f"data:image/png;base64,{tex_b64}",
            }
        ],
        "animations": [],
    }
    os.makedirs(os.path.dirname(os.path.abspath(filepath)), exist_ok=True)
    with open(filepath, "w") as f:
        json.dump(bbmodel, f, indent=2)
    return {
        "path": filepath,
        "elements": len(elements),
        "groups": len(outliner),
        "tex_size": [tex_w, tex_h],
    }


# ---------------------------------------------------------------------------
# Standard glTF 2.0 Binary (.glb) Writer — Baked AO + Exact Nearest Palette + Emissive
# ---------------------------------------------------------------------------
def _pad4(data, pad_byte=b"\x00"):
    rem = len(data) % 4
    return data if rem == 0 else data + pad_byte * (4 - rem)


def write_voxel_glb(faces, filepath, palette_hex=None, roughness=0.82, metallic=0.0,
                    material_name="VoxelMatteSatin", emissive_strength=1.55, y_up_convert=True):
    """Write standard glTF 2.0 .glb from culled faces with:
      - Embedded palette atlas PNG (Nearest filtering: mag/min filter 9728)
      - Embedded emissive atlas PNG (per-voxel glow for windows/lanterns/signs)
      - Per-vertex linear 4-neighbor corner AO multiplied via COLOR_0
      - Exact AABB min/max, POSITION, NORMAL, TEXCOORD_0, COLOR_0, indices
    Coordinate conversion: our voxels are Z-up (X right, Y back, Z up).
    glTF is Y-up (X right, Y up, Z front): glTF (X, Y, Z) = (x, z, -y).
    """
    pal_png, emi_png, tex_w, tex_h, uv_for_name, uv_white = build_palette_and_emissive_pngs(palette_hex)

    # Build vertex/index arrays
    positions = []
    normals = []
    texcoords = []
    colors = []  # linear RGBA floats (ao, ao, ao, 1.0)
    indices = []

    def conv(p):
        if y_up_convert:
            return [float(p[0]), float(p[2]), float(-p[1])]
        return [float(p[0]), float(p[1]), float(p[2])]

    def conv_n(n):
        if y_up_convert:
            return [float(n[0]), float(n[2]), float(-n[1])]
        return [float(n[0]), float(n[1]), float(n[2])]

    for f in faces:
        u, v = uv_for_name.get(f["color"], uv_white)
        n = conv_n(f["fkey"])
        # glTF triangles from triangulate
        tris = _triangulate_ao_quad(f["verts"], f["ao"])
        base_idx = len(positions)
        for i in range(4):
            positions.append(conv(f["verts"][i]))
            normals.append(n)
            texcoords.append([round(u, 6), round(v, 6)])
            ao = f["ao"][i]
            colors.append([round(ao, 5), round(ao, 5), round(ao, 5), 1.0])
        for tri in tris:
            # Orientation check: our FACES verts are CCW from outside in Z-up right-handed coords.
            # Mapping (x,y,z) -> (x,z,-y) is a rotation (+90° around X) with determinant +1,
            # so CCW winding is preserved!
            indices.extend([base_idx + tri[0], base_idx + tri[1], base_idx + tri[2]])

    pos_bytes = b"".join(struct.pack("<3f", *p) for p in positions)
    nrm_bytes = b"".join(struct.pack("<3f", *n) for n in normals)
    uv_bytes = b"".join(struct.pack("<2f", *t) for t in texcoords)
    col_bytes = b"".join(struct.pack("<4f", *c) for c in colors)
    idx_bytes = b"".join(struct.pack("<I", i) for i in indices)

    # Compute exact min/max
    if positions:
        min_p = [min(p[k] for p in positions) for k in range(3)]
        max_p = [max(p[k] for p in positions) for k in range(3)]
    else:
        min_p = [0.0, 0.0, 0.0]
        max_p = [1.0, 1.0, 1.0]

    bin_chunks = []
    buffer_views = []

    def add_view(data, target=None):
        raw = _pad4(data)
        off = sum(len(c) for c in bin_chunks)
        bin_chunks.append(raw)
        bv = {"buffer": 0, "byteOffset": off, "byteLength": len(data)}
        if target is not None:
            bv["target"] = target
        buffer_views.append(bv)
        return len(buffer_views) - 1

    bv_pos = add_view(pos_bytes, 34962)
    bv_nrm = add_view(nrm_bytes, 34962)
    bv_uv = add_view(uv_bytes, 34962)
    bv_col = add_view(col_bytes, 34962)
    bv_idx = add_view(idx_bytes, 34963)
    bv_pal = add_view(pal_png)
    bv_emi = add_view(emi_png)

    has_emissive = any(PALETTE_EMISSIVE.get(f["color"], 0.0) > 0.0 for f in faces)
    mat_def = {
        "name": material_name,
        "pbrMetallicRoughness": {
            "baseColorFactor": [1.0, 1.0, 1.0, 1.0],
            "baseColorTexture": {"index": 0},
            "metallicFactor": metallic,
            "roughnessFactor": roughness,
        },
    }
    textures = [{"sampler": 0, "source": 0, "name": "palette_tex"}]
    images = [{"bufferView": bv_pal, "mimeType": "image/png", "name": "palette_png"}]
    extensions_used = []
    if has_emissive:
        mat_def["emissiveFactor"] = [1.0, 1.0, 1.0]
        mat_def["emissiveTexture"] = {"index": 1}
        mat_def["extensions"] = {
            "KHR_materials_emissive_strength": {"emissiveStrength": float(emissive_strength)}
        }
        textures.append({"sampler": 0, "source": 1, "name": "emissive_tex"})
        images.append({"bufferView": bv_emi, "mimeType": "image/png", "name": "emissive_png"})
        extensions_used.append("KHR_materials_emissive_strength")
    else:
        mat_def["emissiveFactor"] = [0.0, 0.0, 0.0]

    gltf = {
        "asset": {"version": "2.0", "generator": "voxlib-2026"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0, "name": os.path.splitext(os.path.basename(filepath))[0]}],
        "meshes": [
            {
                "name": "VoxelMesh",
                "primitives": [
                    {
                        "attributes": {
                            "POSITION": 0,
                            "NORMAL": 1,
                            "TEXCOORD_0": 2,
                            "COLOR_0": 3,
                        },
                        "indices": 4,
                        "material": 0,
                    }
                ],
            }
        ],
        "materials": [mat_def],
        "textures": textures,
        "samplers": [
            {"magFilter": 9728, "minFilter": 9728, "wrapS": 33071, "wrapT": 33071}
        ],
        "images": images,
        "accessors": [
            {"bufferView": bv_pos, "componentType": 5126, "count": len(positions), "type": "VEC3", "min": min_p, "max": max_p},
            {"bufferView": bv_nrm, "componentType": 5126, "count": len(normals), "type": "VEC3"},
            {"bufferView": bv_uv, "componentType": 5126, "count": len(texcoords), "type": "VEC2"},
            {"bufferView": bv_col, "componentType": 5126, "count": len(colors), "type": "VEC4"},
            {"bufferView": bv_idx, "componentType": 5125, "count": len(indices), "type": "SCALAR"},
        ],
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": sum(len(c) for c in bin_chunks)}],
    }
    if extensions_used:
        gltf["extensionsUsed"] = extensions_used

    json_bytes = _pad4(json.dumps(gltf, separators=(",", ":")).encode("utf-8"), b" ")
    bin_bytes = b"".join(bin_chunks)

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_bytes)
    glb = bytearray()
    glb += struct.pack("<4sII", b"glTF", 2, total_len)
    glb += struct.pack("<I4s", len(json_bytes), b"JSON") + json_bytes
    glb += struct.pack("<I4s", len(bin_bytes), b"BIN\x00") + bin_bytes

    os.makedirs(os.path.dirname(os.path.abspath(filepath)), exist_ok=True)
    with open(filepath, "wb") as f:
        f.write(glb)

    return {
        "path": filepath,
        "bytes": len(glb),
        "quads": len(faces),
        "triangles": len(indices) // 3,
        "vertices": len(positions),
        "bbox_min": [round(v, 3) for v in min_p],
        "bbox_max": [round(v, 3) for v in max_p],
    }
