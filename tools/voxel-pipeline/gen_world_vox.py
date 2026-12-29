#!/usr/bin/env python3
"""
gen_world_vox.py — 100% TRUE MICRO-VOXEL world pieces (proper hero scale, uniform voxel pitch!)
Generated as valid MagicaVoxel v150 .vox (openable in Goxel.app) -> culled + baked 4-neighbor AO .glb.

Hero scale reference: #08 hero is ~34 voxels tall, 9-18 wide. World pieces are authored at matching
voxel scale so everything shares identical 1.0 micro-voxel pitch with zero scaling distortion:
  - tree_spruce.vox : ~62 voxels tall, dense drooping micro-voxel spruce (like retronator_0)
  - cottage.vox     : 37w x 29d x 56h timber-framed cottage, micro-shingle roof, recessed glowing amber
                      4-pane windows, stone chimney, wooden porch & plank door
  - bridge.vox      : 31w x 13d x 15h micro-voxel wooden arch bridge + posts + railings + stone abutments
  - lantern.vox     : 5w x 5d x 13h hanging chain lantern with warm glowing core
  - courtyard.vox   : 77w x 65d x 19h layered mossy stone courtyard + terraced micro-voxel hills +
                      calm teal pond + winding creek + wildflowers
  - save_sign.vox   : 21w x 3d x 24h crisp glowing crimson floppy-disk/save icon sign
"""
import json
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from voxlib import VoxelGrid, read_vox, write_vox, extract_culled_faces, write_voxel_glb

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
VOX_DIR = os.path.join(BASE_DIR, "vox")
GLB_DIR = os.path.join(BASE_DIR, "glb")


# ---------------------------------------------------------------------------
# 1. Dense Tapered Micro-Voxel Spruce (~62 voxels tall, NO cones!)
# ---------------------------------------------------------------------------
def build_tree_spruce():
    g = VoxelGrid()
    rng = random.Random(42)

    # Sturdy trunk z=0..22 with root flare z=0..2
    for z in range(0, 23):
        rad = 1 if z <= 2 else (0 if z >= 18 else 0)
        # 3x3 root flare at z=0..1, 2x2 solid trunk z=2..22
        if z <= 1:
            for x in (-1, 0, 1):
                for y in (-1, 0, 1):
                    if abs(x) == 1 and abs(y) == 1:
                        continue
                    col = "trunkDark" if (x >= 1 or y >= 1) else ("trunkLit" if (x <= 0 and y <= 0) else "trunkMid")
                    g.set(x, y, z, col)
            # Root flare voxels
            for rx, ry in [(-2, 0), (2, 0), (0, -2), (0, 2)]:
                g.set(rx, ry, 0, "trunkDark")
                g.set(rx, ry, 1, "trunkMid")
        else:
            for x in (-1, 0):
                for y in (-1, 0):
                    col = "trunkDark" if (x == 0 and y == 0) else ("trunkLit" if (x == -1 and y == -1) else "trunkMid")
                    g.set(x, y, z, col)

    # 11 dense drooping micro-voxel branch whorls from z=12 to z=59
    # (zc, max_radius, n_branches, droop, phase, branch_arc)
    tiers = [
        (13, 12.2, 6, 3.0, 0.15),
        (18, 11.6, 6, 2.9, 0.70),
        (23, 10.8, 6, 2.7, 1.25),
        (28, 9.8,  5, 2.5, 1.80),
        (33, 8.7,  5, 2.3, 2.35),
        (38, 7.5,  5, 2.1, 2.90),
        (43, 6.3,  5, 1.9, 3.45),
        (47, 5.1,  4, 1.6, 4.00),
        (51, 4.0,  4, 1.4, 4.55),
        (55, 2.9,  4, 1.2, 5.10),
        (58, 1.9,  3, 0.9, 5.65),
    ]
    for ti, (zc, rmax, nb, droop, phase) in enumerate(tiers):
        # Inner dense foliage core around trunk
        core_r = max(1.2, rmax * 0.34)
        for dx in range(-int(core_r) - 1, int(core_r) + 2):
            for dy in range(-int(core_r) - 1, int(core_r) + 2):
                if dx * dx + dy * dy <= core_r * core_r + 0.6:
                    g.set(dx, dy, zc, "pineDark")
                    g.set(dx, dy, zc + 1, "pineMid" if (dx + dy <= 0) else "pineDark")

        for bi in range(nb):
            ang = phase + bi * (2.0 * math.pi / nb) + rng.uniform(-0.12, 0.12)
            blen = rmax * rng.uniform(0.88, 1.05)
            steps = int(blen * 2.8) + 3
            for si in range(steps + 1):
                t = si / max(1, steps)
                rr = t * blen
                bx = int(round(math.cos(ang) * rr))
                by = int(round(math.sin(ang) * rr))
                bz = int(round(zc - droop * (t ** 1.25)))
                half_w = 2.1 * (1.0 - 0.76 * t) + 0.45
                iw = int(math.ceil(half_w))
                for ox in range(-iw, iw + 1):
                    for oy in range(-iw, iw + 1):
                        d2 = ox * ox + oy * oy
                        if d2 > half_w * half_w + 0.6:
                            continue
                        wx, wy = bx + ox, by + oy
                        if wx * wx + wy * wy > (rmax + 1.6) ** 2:
                            continue
                        # Sunlit warm outer/top needles, deep cool interior/shadow
                        light_bias = (wx * 0.55 + wy * 0.45) + 3.0 * t
                        if d2 <= 1 and si % 2 == 0 and t > 0.28:
                            col = "pineLit" if light_bias > 0.5 else "pineMid"
                        elif light_bias > 1.8 and (si >= steps - 1 or d2 == 0):
                            col = "pineLit" if (wx + wy < 1) else "pineMid"
                        elif light_bias > 0.0:
                            col = "pineMid" if d2 <= 2.5 else "pineDark"
                        else:
                            col = "pineDark" if d2 <= 2.5 else "pineDeep"
                        g.set(wx, wy, bz, col)
                        # Upper shoulder fill near core
                        if t < 0.72 and d2 <= 1.8:
                            g.set(wx, wy, bz + 1, "pineMid" if wx + wy <= 0 else "pineDark")
                        # Drooping needle fringe underneath outer branches
                        if t > 0.38 and d2 <= 2.4:
                            g.set(wx, wy, bz - 1, "pineDeep" if t > 0.7 else "pineDark")

        # Connect core vertically so there are zero hollow gaps between whorls
        z_next = tiers[ti + 1][0] if ti + 1 < len(tiers) else zc + 4
        for z_conn in range(zc + 1, z_next):
            cr = 1 if z_conn - zc <= 3 else 0
            for dx in range(-cr, cr + 1):
                for dy in range(-cr, cr + 1):
                    if (dx, dy) not in g.voxels:
                        g.set(dx, dy, z_conn, "pineDark" if (dx + dy >= 0) else "pineMid")

    # Pointed micro-voxel spire top z=60..62
    for dx, dy, z, col in [
        (0, 0, 60, "pineMid"), (-1, 0, 60, "pineDark"), (0, -1, 60, "pineMid"),
        (0, 0, 61, "pineLit"), (-1, 0, 61, "pineMid"),
        (0, 0, 62, "pineLit"),
    ]:
        g.set(dx, dy, z, col)

    return g


# ---------------------------------------------------------------------------
# 2. Timber-Framed Micro-Voxel Cottage (37w x 29d x 56h)
#    Micro-shingle roof, recessed glowing amber 4-pane windows, stone chimney, porch & door
# ---------------------------------------------------------------------------
def build_cottage():
    g = VoxelGrid()
    # Main body: x=-17..17 (35 wide), y=-13..13 (27 deep), foundation z=0..9, plaster walls z=10..26
    W, D = 17, 13
    z_found = 9
    z_wall_top = 26
    z_ridge = 44  # roof surface base at y=0, z=44; eaves at y=±(D+3)=±16, z=28

    # --- 1. Stone foundation / lower wainscot z=0..9 ---
    for z in range(0, z_found + 1):
        for x in range(-W, W + 1):
            for y in range(-D, D + 1):
                if z == 0:
                    col = "cobbleDark"
                elif z == z_found:
                    col = "timberDark"
                else:
                    # Blocky stone masonry pattern (2x2 micro blocks)
                    bx, by, bz = x // 2, y // 2, z // 2
                    pat = (bx * 3 + by * 5 + bz * 7) % 3
                    col = "cobbleLit" if pat == 0 else ("cobbleMid" if pat == 1 else "cobbleDark")
                    # Corner quoins slightly lighter
                    if (abs(x) >= W - 1 or abs(y) >= D - 1) and (x + y + z) % 5 == 0:
                        col = "cobbleLit"
                    # Moss creeping up from ground
                    edge_moss = ((x * 7 + y * 11 + z * 5) % 23 == 0) and z <= 2
                    if edge_moss:
                        col = "mossMid" if z == 1 else "mossDark"
                g.set(x, y, z, col)

    # --- 2. Upper plaster walls with dark timber framing z=10..26 ---
    for z in range(z_found + 1, z_wall_top + 1):
        for x in range(-W, W + 1):
            for y in range(-D, D + 1):
                if abs(x) < W and abs(y) < D:
                    g.set(x, y, z, "plasterMid")
                    continue
                # Horizontal beams at floor plate & ceiling plate
                is_beam = z in (z_found + 1, z_wall_top - 1, z_wall_top)
                # Vertical timber posts around corners & bays
                if abs(x) in (W, W - 1, 8, -8) and (abs(y) in (D, D - 1)):
                    pass
                if abs(x) in (W, W - 1) or abs(y) in (D, D - 1):
                    pass
                # Corner & intermediate vertical studs
                if abs(y) >= D - 1 and abs(x) in (W, W - 1, W - 2, -W, -W + 1, -W + 2, 8, -8):
                    is_beam = True
                if abs(x) >= W - 1 and abs(y) in (D, D - 1, D - 2, -D, -D + 1, -D + 2, 7, -7):
                    is_beam = True
                # Mid-wall horizontal beam at z=17
                if z == 17:
                    is_beam = True
                # Diagonal timber braces in side bays (visible on +X side wall!)
                if abs(x) == W and z in range(11, 17):
                    # Diagonal braces at y=±4..±8
                    if abs(abs(y) - (12 - (z - 10))) <= 0 and 4 <= abs(y) <= 9:
                        is_beam = True
                    if abs(abs(y) - (4 + (z - 10))) <= 0 and 4 <= abs(y) <= 9:
                        is_beam = True
                # Diagonal braces on front/back bays
                if abs(y) == D and z in range(11, 17):
                    if abs(abs(x) - (15 - (z - 10))) <= 0 and 9 <= abs(x) <= 15:
                        is_beam = True
                    if abs(abs(x) - (9 + (z - 10))) <= 0 and 9 <= abs(x) <= 15:
                        is_beam = True

                if is_beam:
                    col = "timberHi" if (x <= 0 and y <= 0) else ("timberMid" if y <= 0 else "timberDark")
                    if abs(x) >= W - 1 and abs(y) >= D - 1:
                        col = "timberDark"
                else:
                    # Warm plaster with subtle panel variation
                    if (x + y) % 5 == 0:
                        col = "plasterMid"
                    elif x <= 0 and y <= 0:
                        col = "plasterLit"
                    elif y > 0 or x > 6:
                        col = "plasterDk"
                    else:
                        col = "plasterMid"
                g.set(x, y, z, col)

    # --- 3. Recessed Glowing Amber Mullioned Windows ---
    def carve_window(axis, surf, a0, a1, z0, z1, is_front=True):
        """Recess glowing window 1 voxel inward with 4-pane dark timber mullions + sill."""
        am = (a0 + a1) // 2
        zm = (z0 + z1) // 2
        for a in range(a0 - 1, a1 + 2):
            for z in range(z0 - 1, z1 + 2):
                if axis == "y":
                    y_s, y_in, y_bk = surf, surf + 1, surf + 2
                    if a0 <= a <= a1 and z0 <= z <= z1:
                        g.clear(a, y_s, z)
                        if a == am or z == zm:
                            g.set(a, y_in, z, "timberDark")
                        else:
                            hot = (z != z0) and (abs(a - am) <= 2)
                            g.set(a, y_in, z, "windowHot" if hot else "windowGlow")
                        g.set(a, y_bk, z, "plasterDk")
                    elif a in (a0 - 1, a1 + 1) and z in (z0 - 1, z1 + 1):
                        g.set(a, y_s, z, "timberDark")
                    elif z == z0 - 1 and a0 - 1 <= a <= a1 + 1:
                        # Protruding wooden sill + flowerbox!
                        g.set(a, y_s - 1, z, "timberHi" if is_front else "timberMid")
                        if is_front and (a - a0) % 2 == 0:
                            g.set(a, y_s - 1, z + 1, "mossMid" if (a % 3 != 0) else "flowerP")
                else:
                    x_s, x_in, x_bk = surf, surf - 1, surf - 2
                    if a0 <= a <= a1 and z0 <= z <= z1:
                        g.clear(x_s, a, z)
                        if a == am or z == zm:
                            g.set(x_in, a, z, "timberDark")
                        else:
                            hot = (z != z0) and (abs(a - am) <= 2)
                            g.set(x_in, a, z, "windowHot" if hot else "windowGlow")
                        g.set(x_bk, a, z, "plasterDk")
                    elif a in (a0 - 1, a1 + 1) and z in (z0 - 1, z1 + 1):
                        g.set(x_s, a, z, "timberDark")
                    elif z == z0 - 1 and a0 - 1 <= a <= a1 + 1:
                        g.set(x_s + (1 if surf > 0 else -1), a, z, "timberHi")

    # Front windows (y = -D): generous 6w x 6h 4-pane windows flanking door
    carve_window("y", -D, -14, -9, 12, 17, is_front=True)
    carve_window("y", -D, 8, 13, 12, 17, is_front=True)
    # Side +X windows (x = +W, facing courtyard/camera): two big 6w x 6h brackets
    carve_window("x", W, -10, -5, 12, 17, is_front=True)
    carve_window("x", W, 2, 7, 12, 17, is_front=True)
    # Side -X window
    carve_window("x", -W, -6, -1, 12, 17, is_front=False)
    # Back +Y window
    carve_window("y", D, -9, -4, 12, 17, is_front=False)
    carve_window("y", D, 4, 9, 12, 17, is_front=False)

    # --- 4. Steep Gabled Attic Walls & Attic Windows ---
    # Roof surface base z_roof(y) = z_ridge - abs(y) with ridge z=44 at y=0, eaves at |y|=16 -> z=28
    for z in range(z_wall_top + 1, z_ridge + 2):
        max_y = z_ridge - z - 1
        if max_y < 0:
            continue
        for y in range(-max_y, max_y + 1):
            for x in range(-W, W + 1):
                if abs(x) == W:
                    is_timber = (z == z_wall_top + 1 or y == 0 or abs(y) == max_y or z == 33)
                    if is_timber:
                        col = "timberMid" if x > 0 else "timberDark"
                    else:
                        col = "plasterMid" if x > 0 else "plasterLit"
                    g.set(x, y, z, col)
                else:
                    g.set(x, y, z, "plasterDk")

    # Glowing attic windows in +X and -X gables (and front/back)
    for gx, x_in in ((W, W - 1), (-W, -W + 1)):
        for dz in range(0, 5):
            for dy in range(-2, 3):
                z = 35 + dz
                y = dy
                if abs(y) <= 2 - (dz // 2):
                    g.clear(gx, y, z)
                    if y == 0 or dz == 2:
                        g.set(x_in, y, z, "timberDark")
                    else:
                        g.set(x_in, y, z, "windowHot" if dz in (1, 3) else "windowGlow")
                    g.set(x_in + (1 if gx > 0 else -1), y, z, "timberDark")

    # --- 5. Wooden Plank Door, Porch & Steps ---
    door_x0, door_x1 = -3, 3
    door_z0, door_z1 = 10, 22
    for x in range(door_x0, door_x1 + 1):
        for z in range(door_z0, door_z1 + 1):
            g.clear(x, -D, z)
            col = "plankMid" if (x % 2 == 0) else "plankDark"
            if z in (12, 19):
                col = "ironMid"  # strap hinges
            if x == 2 and z in (15, 16):
                col = "goldHi" if z == 16 else "goldMid"  # brass door ring
            g.set(x, -D + 1, z, col)
            g.set(x, -D + 2, z, "timberDark")
    # Door frame surround
    for z in range(door_z0 - 1, door_z1 + 2):
        for x in (door_x0 - 1, door_x1 + 1):
            g.set(x, -D, z, "timberDark" if z < 21 else "timberHi")
    for x in range(door_x0 - 1, door_x1 + 2):
        g.set(x, -D, 23, "timberHi")
    # Tiny glowing transom above door z=24? Place fanlight z=24..25 over door (x=-2..2)
    for x in range(-2, 3):
        for z in (24, 25):
            g.clear(x, -D, z)
            g.set(x, -D + 1, z, "timberDark" if x == 0 else "windowGlow")
            g.set(x, -D + 2, z, "timberDark")

    # Porch deck (y = -D-4..-D-1 => y=-17..-14, z=9) & stone steps descending to ground
    for x in range(-7, 8):
        for y in range(-D - 4, -D):
            g.set(x, y, 9, "plankHi" if (x + y) % 2 == 0 else "plankMid")
            g.set(x, y, 8, "timberDark")
            g.set(x, y, 7, "timberMid")
        # Front steps (y=-D-6..-D-4)
        for si, (sy, sz) in enumerate([(-D - 4, 8), (-D - 5, 6), (-D - 6, 4), (-D - 7, 2)]):
            if -D - 6 <= x <= 6:
                for z in range(0, sz + 1):
                    col = "cobbleLit" if (x + z) % 3 == 0 else ("cobbleMid" if z % 2 == 0 else "cobbleDark")
                    g.set(x, sy, z, col)
                g.set(x, sy, sz, "plankHi" if (x + sy) % 2 == 0 else "plankMid")
    # Porch support posts (x=-6, 0?, 6 at y=-D-4 => -17)
    for px in (-6, 0, 6):
        for z in range(9, 24):
            g.set(px, -D - 4, z, "timberMid" if z % 2 == 0 else "timberDark")
        # Knee braces
        for dx in (-1, 1):
            if -7 <= px + dx <= 7:
                g.set(px + dx, -D - 4, 22, "timberHi")
                g.set(px + dx, -D - 4, 21, "timberMid")

    # --- 6. Micro-Shingle Steep Roof (x=-W-2..W+2, y=-(D+4)..(D+3)) ---
    # Porch roof extends down front slope to y=-17 at z=27..28; back overhang to y=+16 at z=28..29
    for x in range(-W - 2, W + 3):
        for y in range(-D - 4, D + 4):
            z_base = z_ridge - abs(y)  # y=0 -> 44, y=±16 -> 28, y=-17 -> 27
            # 2-voxel-thick watertight roof slab
            for dz in (0, 1):
                z = z_base + dz
                row = y % 2
                tile_col = (x + (0 if row == 0 else 1)) % 3
                moss_patch = ((x * 5 + y * 7) % 19 == 0) or (abs(y) >= D + 1 and x % 5 == 0)
                if moss_patch:
                    col = "roofMoss" if dz == 1 else "roofDark"
                elif dz == 1:
                    if tile_col == 0:
                        col = "roofHi"
                    elif tile_col == 1:
                        col = "roofMid"
                    else:
                        col = "roofDark" if abs(y) % 2 == 1 else "roofMid"
                else:
                    col = "roofDark"
                # Gable fascia timber bargeboards
                if abs(x) == W + 2:
                    col = "timberHi" if x < 0 else "timberMid"
                elif abs(y) == D + 3:
                    col = "timberDark"
                g.set(x, y, z, col)

            # Staggered micro-shingle raised tile lips for tactile relief
            if abs(y) <= D + 3 and abs(x) < W + 2 and (abs(y) % 2 == 0):
                if (x + y) % 3 == 0:
                    g.set(x, y, z_base + 2, "roofHi")
                elif (x + y) % 3 == 1:
                    g.set(x, y, z_base + 2, "roofMid")
            # Porch support beam under front edge
            if y == -D - 4 and abs(x) <= W + 1:
                g.set(x, y, z_base - 1, "timberMid")

    # Ridge beam cap along y=-1,0 at z=44..46
    for x in range(-W - 3, W + 4):
        g.set(x, 0, 45, "roofDark" if x % 2 == 0 else "roofHi")
        g.set(x, -1, 45, "roofMid" if x % 2 == 0 else "roofDark")
        if abs(x) <= W + 1:
            g.set(x, -1, 46, "roofHi" if x % 2 == 0 else "roofMid")
            g.set(x, 0, 46, "roofDark" if (x + 1) % 2 == 0 else "roofMid")

    # --- 7. Stone Chimney (x=8..13, y=2..7, rising through roof to z=53) ---
    for z in range(24, 54):
        for x in range(8, 14):
            for y in range(2, 8):
                bx, by, bz = x // 2, y // 2, z // 2
                pat = (bx * 3 + by * 5 + bz) % 3
                col = "stoneLit" if pat == 0 else ("stoneMid" if pat == 1 else "stoneDark")
                if z < 36 and (x + z) % 5 == 0:
                    col = "mossMid"
                g.set(x, y, z, col)
    # Chimney crown & hollow flue
    for z in (54, 55):
        for x in range(7, 15):
            for y in range(1, 9):
                if z == 55 and 9 <= x <= 12 and 3 <= y <= 6:
                    continue
                col = "stoneLit" if (x + y) % 2 == 0 else "stoneMid"
                if z == 55 and (x in (7, 14) or y in (1, 8)):
                    col = "stoneDark"
                g.set(x, y, z, col)
    for x in range(9, 13):
        for y in range(3, 7):
            g.set(x, y, 53, "ironDark")
            g.set(x, y, 54, "ironDark")

    return g


# ---------------------------------------------------------------------------
# 3. Micro-Voxel Wooden Arch Bridge (31w x 13d x 15h)
# ---------------------------------------------------------------------------
def build_bridge():
    g = VoxelGrid()
    # Span x=-15..+15 (bridging ~10-wide creek with abutments on both banks)
    # Width y=-6..+6 (deck y=-5..+5, rails at y=±6)
    def deck_z(x):
        t = x / 15.0
        return int(round(6.8 * (1.0 - t * t)))  # x=0 -> 7, x=±15 -> 0

    # Stone abutments at ends x=-16..-14 and x=14..16
    for side in (-1, 1):
        for x in (side * 16, side * 15, side * 14):
            for y in range(-5, 6):
                g.set(x, y, -2, "cobbleDark")
                g.set(x, y, -1, "cobbleDark")
                g.set(x, y, 0, "cobbleMid" if abs(y) <= 4 else "cobbleDark")
                if abs(x) == 16:
                    g.set(x, y, 1, "cobbleLit" if (x + y) % 2 == 0 else "cobbleMid")
                    if abs(y) >= 4:
                        g.set(x, y, 2, "cobbleMid")

    # Curved planked deck + structural arch underside
    for x in range(-15, 16):
        dz = deck_z(x)
        for y in range(-5, 6):
            # Individual plank strips
            pcol = ("plankHi", "plankMid", "plankDark")[((x + (y // 2)) % 3)]
            if abs(y) == 5:
                pcol = "timberMid" if x % 2 == 0 else "timberDark"
            g.set(x, y, dz, pcol)
            g.set(x, y, dz - 1, "timberDark")
            # Side girder fill stepping with arch
            if abs(y) == 5 and dz >= 2:
                g.set(x, y, dz - 2, "timberMid" if (x + dz) % 2 == 0 else "timberDark")
        # Arch keel rib under center
        for k in range(1, min(dz + 1, 4)):
            g.set(x, 0, dz - 1 - k, "timberDark" if k % 2 == 0 else "timberMid")

    # Side railings & posts on y=-6 and y=+6
    post_xs = [-15, -12, -9, -6, -3, 0, 3, 6, 9, 12, 15]
    for side_y in (-6, 6):
        for px in post_xs:
            dz = deck_z(px)
            for pz in range(dz, dz + 7):
                g.set(px, side_y, pz, "timberMid" if pz % 2 == 0 else "timberDark")
            g.set(px, side_y, dz + 7, "goldMid")  # brass finial cap!
            # Subtle support corbel
            if abs(px) in (3, 6, 9):
                g.set(px, side_y, dz - 1, "timberDark")
        # Continuous stepped top rail (dz+6) & mid rail (dz+3)
        for x in range(-15, 16):
            dz = deck_z(x)
            g.set(x, side_y, dz + 6, "plankHi" if x % 2 == 0 else "timberHi")
            g.set(x, side_y, dz + 3, "plankMid" if x % 2 == 0 else "plankDark")
        # Side bracing between posts
        for i in range(len(post_xs) - 1):
            xa, xb = post_xs[i], post_xs[i + 1]
            za, zb = deck_z(xa), deck_z(xb)
            xm = (xa + xb) // 2
            zm = (za + zb) // 2
            g.set(xa, side_y, za + 1, "timberMid")
            g.set(xm, side_y, zm + 1, "timberHi")
            g.set(xm, side_y, zm + 4, "timberDark")
            g.set(xb, side_y, zb + 5, "timberMid")
            g.set(xm, side_y, zm + 2, "timberMid")
            g.set(xm, side_y, zm + 5, "timberDark")
    return g


# ---------------------------------------------------------------------------
# 4. Hanging Chain Lantern (5w x 5d x 13h)
# ---------------------------------------------------------------------------
def build_lantern():
    g = VoxelGrid()
    # Hook & chain z=0..-3
    g.set(0, 0, 0, "ironDark")
    g.set(0, 0, -1, "ironMid")
    g.set(0, 0, -2, "ironDark")
    g.set(0, 0, -3, "ironMid")
    # Pitched iron roof z=-4..-5
    for x in range(-2, 3):
        for y in range(-2, 3):
            g.set(x, y, -4, "ironDark" if (abs(x) == 2 or abs(y) == 2) else "ironMid")
    for x in range(-1, 2):
        for y in range(-1, 2):
            g.set(x, y, -5, "ironMid" if (x == 0 or y == 0) else "ironDark")
    g.set(0, 0, -6, "goldMid")
    # Warm glowing glass body z=-7..-9
    for z in (-7, -8, -9):
        for x in (-1, 0, 1):
            for y in (-1, 0, 1):
                if abs(x) == 1 and abs(y) == 1:
                    g.set(x, y, z, "ironDark")
                elif x == 0 and y == 0:
                    g.set(x, y, z, "lanternHot")
                else:
                    g.set(x, y, z, "lanternGlow" if z != -8 else "lanternHot")
    # Base & brass finial z=-10..-12
    for x in range(-1, 2):
        for y in range(-1, 2):
            g.set(x, y, -10, "ironDark" if (abs(x) == 1 or abs(y) == 1) else "goldMid")
    g.set(0, 0, -11, "goldMid")
    g.set(0, 0, -12, "goldHi")
    return g


# ---------------------------------------------------------------------------
# 5. Crisp Crimson Floppy-Disk Save Sign (11w x 3d x 12h = ~0.50x previous 21x24)
#    Iconic 3.5" floppy silhouette: dark-charcoal border, saturated #D81E32 red body,
#    dark-charcoal/steel top-center sliding shutter tab, flat light-cream bottom label w/ 2 thin lines.
# ---------------------------------------------------------------------------
def build_save_sign():
    g = VoxelGrid()
    # Map 12 rows z=+6..-5, 11 cols x=-5..+5
    cmap = {
        "K": "charcoalDark",
        "R": "signRed",
        "B": "signRedBr",
        "D": "signRedDk",
        "S": "charcoalDark",
        "s": "shutterDark",
        "m": "shutterMid",
        "h": "shutterHi",
        "C": "labelCream",
        "l": "labelLine",
    }
    rows = {
        # x: -5 -4 -3 -2 -1  0 +1 +2 +3 +4 +5
         6: "K K K K K K K K K . .",
         5: "K B R K h h h K R K .",
         4: "K B R K m S m K R K K",
         3: "K R R K h S m K R D K",
         2: "K R R K K K K K R D K",
         1: "K R R R R R R R R R K",
         0: "K B R R R R R R R D K",
        -1: "K R C C C C C C C R K",
        -2: "K R C l l l l l C R K",
        -3: "K R C C C C C C C R K",
        -4: "K R C l l l l l C R K",
        -5: "K K K K K K K K K K K",
    }
    for z, line in rows.items():
        toks = line.split()
        assert len(toks) == 11, f"Bad save_sign row z={z}: {len(toks)}"
        for i, tok in enumerate(toks):
            if tok == ".":
                continue
            x = i - 5
            col = cmap[tok]
            g.set(x, -1, z, col)
            g.set(x, 1, z, col)
            # Core layer between front & back faces (dark crimson/charcoal)
            if tok in ("K", "S", "s"):
                core = "charcoalDark"
            elif tok in ("h", "m"):
                core = "shutterDark"
            elif tok in ("C", "l"):
                core = "labelCream" if tok == "C" else "signRedDk"
            else:
                core = "signRedDk"
            g.set(x, 0, z, core)
    return g


# ---------------------------------------------------------------------------
# 6. Layered Mossy Courtyard + Stepped Micro-Voxel Hills + Pond & Creek
#    Footprint: x=-38..+38 (77w), y=-30..+34 (65d), z=-8..+11
# ---------------------------------------------------------------------------
def build_courtyard():
    g = VoxelGrid()
    rng = random.Random(108)

    def in_water(x, y):
        # Pond ellipse center (20, -15), radii (11.5, 12.0)
        if ((x - 20.0) / 11.5) ** 2 + ((y + 15.0) / 12.0) ** 2 <= 1.0:
            return True
        # Sinuous creek channel flowing back along Y for y >= -15 to +46, half-width 5.0
        if -15 <= y <= 47:
            cx = 20.0 + 1.8 * math.sin(y * 0.15 + 0.3)
            if abs(x - cx) <= 5.0:
                return True
        # Front overflow mouth y < -15
        if -31 <= y < -15:
            cx = 20.0 - 1.5 * math.sin((y + 15) * 0.25)
            if abs(x - cx) <= 5.2:
                return True
        return False

    def terrain_top(x, y):
        if in_water(x, y):
            return -4, "water"

        # Right bank (x >= 26): gentle meadow with back-right stepped rise
        if x >= 26:
            h = 0.0
            if y > 20 and x > 30:
                h += 1.4 * ((y - 20) / 26.0)
            if y > 30 and x > 33:
                h += 1.6 * ((x - 33) / 7.0)
            # Flat bridge approach around x=26..37, y=-12..+8
            if 26 <= x <= 37 and -12 <= y <= 8:
                h = 0.0
            return int(max(0, min(4, round(h)))), "land"

        # Left bank & main land (x <= 25)
        h = 0.0
        # Elevated back cottage terrace z=3: x=-29..+11, y=4..40
        if -29 <= x <= 11 and 4 <= y <= 40:
            h = 3.0
        # Left hill slope rising smoothly in stepped voxel terraces for forest backdrop (x < -29)
        elif x < -29:
            t_left = (-29 - x) / 9.0
            h = 3.0 * min(1.0, t_left) + 3.8 * min(1.0, max(0.0, (y + 11.0) / 12.0)) * min(1.0, t_left * 1.1)
            if y < -15:
                h = min(h, 0.0)
            else:
                h = max(h, 0.0)
        # Stepped micro-voxel hill ridge behind cottage (y = 41..46)
        elif y >= 41:
            base_h = 3.0
            ridge = 4.5 + 2.6 * math.exp(-(((x + 14.0) ** 2) / 110.0)) + 2.2 * math.exp(-(((x - 2.0) ** 2) / 70.0))
            ridge *= min(1.0, (y - 40) / 3.5)
            h = base_h + max(0.0, ridge)
        # Front transition steps up to terrace at y=1..3 (outside porch footprint x<-20 or x>2 or natural step)
        elif y in (1, 2, 3) and -29 <= x <= 11 and not (2 <= x <= 16 and -12 <= y <= 8):
            h = float(y)  # y=1->1, y=2->2, y=3->3 smooth courtyard stairs!

        # Main courtyard & hero plaza flat z=0: x=-25..+15, y=-29..+0
        if -25 <= x <= 15 and -29 <= y <= 0:
            h = 0.0
        # Bridge approach flat z=0 on left bank x=2..15, y=-12..+2
        if 2 <= x <= 15 and -12 <= y <= 2:
            h = 0.0
        # Round outer left-front corner
        if x < -32 and y < -20:
            h = 0.0

        return int(max(0, min(11, round(h)))), "land"

    x_min, x_max = -40, 40
    y_min, y_max = -30, 46

    for x in range(x_min, x_max + 1):
        for y in range(y_min, y_max + 1):
            ex = min(x - x_min, x_max - x)
            ey = min(y - y_min, y_max - y)
            # Rounded diorama corners
            if ex == 0 and ey <= 1:
                continue
            if ey == 0 and ex <= 2:
                continue
            if ex == 1 and ey == 0:
                continue

            top_z, kind = terrain_top(x, y)
            bot_z = -8

            if kind == "water":
                # Riverbed & calm teal water surface voxel at z=-1 (top face at glTF Y=0)
                g.set(x, y, -4, "pondDeep")
                g.set(x, y, -3, "pondDeep")
                g.set(x, y, -2, "pondDeep" if (x + y) % 3 == 0 else "pondMid")
                g.set(x, y, -1, "pondMid")
                # Optional deep center band & subtle bright shallow caustics
                d_pond = ((x - 20.0) / 11.8) ** 2 + ((y + 14.0) / 12.5) ** 2
                if d_pond < 0.48 and (x + y) % 3 == 0:
                    g.set(x, y, -1, "pondLight")
                elif (x * 3 + y * 5) % 13 == 0 and abs(x - 20) <= 6:
                    g.set(x, y, -1, "pondLight")
                # Under strata below riverbed
                for z in range(-8, -4):
                    g.set(x, y, z, "stoneDeep" if z == -8 else ("stoneDark" if z % 2 == 0 else "stoneMid"))
                # Rear water column fill up to z=-1 so water is layered solid
                g.set(x, y, -4, "pondDeep")
                continue

            # Land column from bot_z..top_z
            for z in range(bot_z, top_z + 1):
                if z == -8:
                    if ex == 0 or ey == 0:
                        continue
                    col = "stoneDeep"
                elif z == -7:
                    if ex == 0 and ey <= 1:
                        continue
                    col = "stoneDark"
                elif z == -6:
                    col = "stoneMid" if (z % 2 == 0) else "stoneDark"
                elif z == -5:
                    col = "stoneLit" if ((x + y) % 4 == 0) else "stoneMid"
                elif z == -4:
                    col = "stoneDark" if ((x * 2 + y) % 3 == 0) else "stoneLit"
                elif z == -3:
                    col = "dirtDark"
                elif z == -2:
                    col = "dirtMid" if (x + y) % 3 != 0 else "dirtDark"
                elif z == -1:
                    col = "dirtLit" if (x + y) % 3 != 0 else "dirtMid"
                else:
                    depth = top_z - z
                    if depth == 0:
                        # Surface tile
                        if ex == 0 or ey == 0:
                            col = "grassEdge" if (y < 12 or x < 14) else "dirtMid"
                        elif -25 <= x <= 10 and -25 <= y <= 0:
                            # Mossy cobbled courtyard plaza
                            if 1 <= x <= 10 and -10 <= y <= 4:
                                # Stone path leading straight onto arch bridge!
                                col = "cobbleLit" if (x + y) % 2 == 0 else "cobbleMid"
                            elif -22 <= x <= 9 and -23 <= y <= -1:
                                # Flagstone grid with mossy seams
                                gx, gy = (x + 24) // 3, (y + 24) // 3
                                is_moss = ((x + 24) % 3 == 0 or (y + 24) % 3 == 0) and ((gx + gy) % 2 == 0)
                                if is_moss:
                                    col = "mossMid" if (gx * 3 + gy) % 2 == 0 else "mossDark"
                                else:
                                    p = (gx * 3 + gy * 5) % 3
                                    col = "cobbleLit" if p == 0 else ("cobbleMid" if p == 1 else "cobbleDark")
                            else:
                                col = "grassMid" if (x + y) % 2 == 0 else "grassLit"
                        else:
                            # Lush grass terraces & hills
                            n = (x * 13 + y * 7 + top_z * 5) % 11
                            if (x < 0 and y < 16 and n < 4) or top_z >= 4:
                                col = "grassLit" if n < 4 else "grassMid"
                            else:
                                col = "grassMid" if n < 8 else "grassDeep"
                            # Terraced step edge shading
                            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                                nx, ny = x + dx, y + dy
                                if x_min <= nx <= x_max and y_min <= ny <= y_max:
                                    nh, nk = terrain_top(nx, ny)
                                    if nk == "land" and nh < top_z:
                                        col = "grassEdge" if nh >= 1 else "grassDeep"
                                        break
                    elif depth == 1:
                        col = "dirtMid" if (x + y) % 3 != 0 else "dirtLit"
                        # Stone-retained terrace risers where steep step
                        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                            nx, ny = x + dx, y + dy
                            if x_min <= nx <= x_max and y_min <= ny <= y_max:
                                nh, nk = terrain_top(nx, ny)
                                if nk == "land" and nh < z:
                                    col = "cobbleMid" if (x + y) % 2 == 0 else "cobbleDark"
                                    break
                    elif depth == 2:
                        col = "dirtMid" if (x * 2 + y) % 2 == 0 else "dirtDark"
                    else:
                        # Layers between surface and z=0 (mostly terrace fill / soil)
                        col = "dirtMid" if (x + y) % 2 == 0 else "dirtDark"
                        # Where exposed on steep cliff of terrace, make stone masonry retaining wall
                        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                            nx, ny = x + dx, y + dy
                            if x_min <= nx <= x_max and y_min <= ny <= y_max:
                                nh, nk = terrain_top(nx, ny)
                                if nk == "land" and nh < z:
                                    col = "cobbleLit" if (z + x) % 3 == 0 else ("cobbleMid" if z % 2 == 0 else "cobbleDark")
                                    break
                g.set(x, y, z, col)

            # Surface grass tufts & wildflowers outside clear zones
            if kind == "land" and top_z >= 0:
                in_clear = (
                    (-25 <= x <= 15 and -29 <= y <= 3)
                    or (-29 <= x <= 11 and 4 <= y <= 40)
                    or (2 <= x <= 37 and -12 <= y <= 8)
                )
                if not in_clear and ex >= 1 and ey >= 1:
                    r = rng.random()
                    if r < 0.055:
                        g.set(x, y, top_z + 1, "grassDeep")
                        if r < 0.025:
                            g.set(x, y, top_z + 2, "flowerY" if rng.random() < 0.45 else ("flowerP" if rng.random() < 0.6 else "flowerW"))
                        elif r < 0.036:
                            g.set(x, y, top_z + 2, "grassLit")
                    elif r < 0.085:
                        g.set(x, y, top_z + 1, "pebble")
                elif (-24 <= x <= 9 and -24 <= y <= 0) and not (-10 <= x <= 3 and -16 <= y <= -3):
                    # Occasional tiny moss/grass sprout in outer courtyard corners
                    if rng.random() < 0.035:
                        g.set(x, y, top_z + 1, "grassDeep")

            # Water lilies & tiny pond petals floating at z=0 (top of water z=-1)
            if kind == "water":
                lilies = [
                    (14, -14), (15, -14), (26, -18), (27, -18), (27, -17),
                    (16, -10), (17, -10), (25, -8), (18, -23), (19, -23),
                    (20, 10), (21, 10), (19, 20),
                ]
                if (x, y) in lilies:
                    g.set(x, y, 0, "lily")
                    if (x, y) in ((15, -14), (27, -18), (17, -10), (21, 10)):
                        g.set(x, y, 1, "flowerP")
                    elif (x, y) in ((25, -8), (20, 10)):
                        g.set(x, y, 1, "flowerW")

    # Scattered charming mossy boulders on banks & near courtyard edge
    boulders = [
        # Near hero/courtyard foreground-left
        (-23, -19, 0), (-22, -19, 0), (-23, -18, 0), (-23, -19, 1),
        # Right bank meadow
        (35, -18, 0), (35, -17, 0), (36, -18, 0), (35, -18, 1), (34, -18, 0),
        (34, 14, 0), (34, 15, 0), (35, 14, 0), (34, 14, 1),
        # Left flank border
        (-27, -8, 0), (-27, -7, 0), (-26, -8, 0), (-27, -8, 1),
    ]
    for bx, by, bz in boulders:
        col = "cobbleMid" if (bx + by + bz) % 3 == 0 else ("cobbleLit" if bz == 1 else "cobbleDark")
        if bz >= 1 and (bx + by) % 2 == 0:
            col = "mossMid" if (bx + bz) % 2 == 0 else "mossLit"
        g.set(bx, by, bz, col)

    # --- RIGHT COURTYARD STONE ARCHWAY PILLAR FOR SAVE SIGN (x=6..10, y=1..5, z=0..18) ---
    # Shifted to right terrace edge / bridge approach so cottage doorway & porch lanterns stay unobstructed!
    # Occupies glTF X=[6,11] (center 8.5), Z=[-6,-1] (front face Z=-1.0), Y=0..19
    for z in range(0, 19):
        for x in range(6, 11):
            for y in range(1, 6):
                edge = (z in (0, 1, 17, 18) or x in (6, 10) or y in (1, 5))
                bx, bz = x // 2, z // 2
                pat = (bx * 3 + y * 5 + bz * 7) % 3
                if z == 0:
                    col = "cobbleDark"
                elif z in (17, 18):
                    if z == 18 and (x in (6, 10) or y in (1, 5)):
                        continue
                    col = "stoneLit" if edge else "stoneMid"
                elif edge and (x + y + z) % 4 == 0 and z <= 6:
                    col = "mossMid"
                else:
                    col = "cobbleLit" if pat == 0 else ("cobbleMid" if pat == 1 else "cobbleDark")
                g.set(x, y, z, col)
    # Iron mounting brackets & corbel bands on front (+Z glTF = y=1)
    for x in (6, 7, 9, 10):
        g.set(x, 1, 15, "ironDark")
        g.set(x, 1, 16, "ironMid" if x in (6, 10) else "ironDark")
    # Stone cap finial ornament
    for x in (7, 8, 9):
        for y in (2, 3, 4):
            g.set(x, y, 19, "stoneMid" if (x + y) % 2 == 0 else "stoneLit")
    g.set(8, 3, 20, "goldMid")

    # --- TWO TIMBER LAMP POSTS FOR HANGING LANTERNS ---
    # Post A: base at (-11, -5), height z=0..21, hook at world (-11.0, 1+22=23? let's record hook exact!) 
    # Wait: voxel x=-11 occupies glTF X=[-11,-10] (center -10.5); voxel y=-5 occupies glTF Z=[4,5] (center 4.5)
    # We'll place lantern hooks at top outer arm tips: Post A arm ends at (x=-10, y=-6, z=21) -> world (-9.5, 23.0, 6.5)?
    # Let's define posts cleanly centered at integer glTF offsets:
    # Post A at voxel x=-11..-10 (center glTF -10.0), y=-5..-4 (center glTF 4.0), height z=0..20 (top at glTF Y=21.0)
    for (px0, py0, arm_dx, arm_dy) in [(-11, -4, 2, -1), (-19, -4, 2, -1)]:
        for z in range(0, 29):
            for dx in (0, 1):
                for dy in (0, 1):
                    col = "timberMid" if z % 3 != 0 else "timberDark"
                    if z <= 1:
                        col = "cobbleDark"
                    g.set(px0 + dx, py0 + dy, z, col)
        # Top lantern arm extending arm_dx, arm_dy at z=28 (2 steps to avoid overlap)
        for step in range(1, 3):
            ax = px0 + 1 + arm_dx * step
            ay = py0 + arm_dy * step
            g.set(ax, ay, 28, "timberDark" if step % 2 == 0 else "ironDark")
            if step == 1:
                g.set(ax, py0 + 1, 27, "ironDark")
        # Iron hook ring under arm tip (z=27 -> glTF hook bottom Y=27.0)
        tip_x = px0 + 1 + arm_dx * 2
        tip_y = py0 + arm_dy * 2
        g.set(tip_x, tip_y, 27, "ironMid")

    return g


def main():
    builders = {
        "tree_spruce": build_tree_spruce,
        "cottage": build_cottage,
        "bridge": build_bridge,
        "lantern": build_lantern,
        "save_sign": build_save_sign,
        "courtyard": build_courtyard,
    }
    summary = {}
    for name, fn in builders.items():
        grid = fn()
        vox_path = os.path.join(VOX_DIR, f"{name}.vox")
        vox_info = write_vox(grid, vox_path)

        with open(vox_path, "rb") as f:
            magic = f.read(4)
        assert magic == b"VOX ", f"{name}.vox invalid magic"
        rg, rinfo = read_vox(vox_path)
        assert len(rg.voxels) == len(grid.voxels), f"{name} read-back mismatch: {len(rg.voxels)} vs {len(grid.voxels)}"

        b0 = grid.bounds()
        faces = extract_culled_faces(rg, offset=(b0[0], b0[1], b0[2]))
        glb_path = os.path.join(GLB_DIR, f"{name}.glb")
        glb_info = write_voxel_glb(
            faces,
            glb_path,
            roughness=0.82,
            metallic=0.0,
            material_name=f"Voxel_{name}",
            emissive_strength=2.2 if name == "cottage" else (1.8 if name == "lantern" else (1.5 if name == "save_sign" else 1.0)),
        )
        summary[name] = {
            "vox_path": vox_path,
            "vox_bytes": vox_info["bytes"],
            "vox_size": vox_info["size"],
            "vox_bounds": list(grid.bounds()),
            "vox_voxels": len(grid.voxels),
            "magic": magic.decode("ascii"),
            "glb_path": glb_path,
            "glb_bytes": glb_info["bytes"],
            "glb_quads": glb_info["quads"],
            "glb_triangles": glb_info["triangles"],
            "glb_vertices": glb_info["vertices"],
            "glb_bbox_min": glb_info["bbox_min"],
            "glb_bbox_max": glb_info["bbox_max"],
        }
        print(f"[gen_world_vox] {name:12s}: {len(grid.voxels):6d} vox -> {vox_info['bytes']:6d} B .vox | {glb_info['triangles']:6d} tris ({glb_info['bytes']:7d} B) .glb | bounds={grid.bounds()}")

    meta_path = os.path.join(BASE_DIR, "world_vox_meta.json")
    with open(meta_path, "w") as f:
        json.dump(summary, f, indent=2)
    print(f"[gen_world_vox] Wrote {meta_path}")


if __name__ == "__main__":
    main()
