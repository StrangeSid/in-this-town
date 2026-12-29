#!/usr/bin/env python3
"""
gen_hero_08.py — Museum-grade fixed #08 Micro-Voxel Iso Hero.
Fixes all 6 defects diagnosed on old 08_clean_voxel.png:
  1. Cap & framing: continuous swept-back tapered cone cap wrapping brow cleanly (no flat wedding-cake brim).
  2. Face, eyes, hair & ears: flat crisp face plane (y=-3), symmetrical dark-navy eyes + 1-voxel white glint,
     flush subtle 1-voxel nose, symmetrical blonde bangs framing eyes (never covering), cleanly attached pointed ears.
  3. Sword geometry: vertical solid 2-voxel-thick core (3-wide silver edge / steel-cyan core gradient + pointed central tip),
     crisp gold crossguard + brown grip seated cleanly in readable fist (zero detached corner-only voxels).
  4. Shield & crest: flat-faced 2-voxel-thick grid-aligned heater shield, symmetrical dark-blue border, raised gold crest,
     anchored solidly to left forearm (zero holes, zero arm clipping).
  5. Torso, skirt & boots: tunic skirt within 0-flare / subtle taper past belt (NO lampshade),
     continuous diagonal leather strap + centered gold buckle, distinct arms with 1-voxel joint gap,
     separate boots with 1-voxel gap, cuff rims & toe caps.
  6. Seams, lighting & plinth: zero dark grid lines (culled coplanar welded faces + true 4-neighbor corner AO),
     thick 7-layer diorama plinth with grass / dirt / stone strata, intentional tufts & tiny flowers.
Outputs:
  - vox/hero_08.vox (MagicaVoxel v150 binary, magic b'VOX ')
  - bbmodel/hero_08.bbmodel (Blockbench 4.x/5.x JSON with embedded texture, cubes, groups)
  - parts/*.obj + hero_parts_meta.json (8 modular rigid parts for Blender 5.3.1 headless rigging)
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from voxlib import VoxelGrid, read_vox, write_vox, write_bbmodel, write_obj_with_meta, extract_culled_faces, write_voxel_glb

BASE_DIR = os.path.dirname(os.path.abspath(__file__))


def build_hero_parts():
    """Build 8 cleanly separated rigid character part grids (1-voxel joint gaps, zero floating artifacts)."""
    head = VoxelGrid()
    torso = VoxelGrid()  # chest + skirt + belt + strap + buckle + neck
    arm_l = VoxelGrid()  # character's LEFT (+X): x=+6..+7
    arm_r = VoxelGrid()  # character's RIGHT (-X): x=-7..-6
    leg_l = VoxelGrid()  # character's LEFT (+X): x=+1..+3
    leg_r = VoxelGrid()  # character's RIGHT (-X): x=-3..-1
    sword = VoxelGrid()  # vertical 2-thick core centered x=-7, y=-4..-3
    shield = VoxelGrid() # flat 2-thick heater centered x=+7, y=-3..-4 + raised crest y=-5

    # =========================================================================
    # 1. TORSO + SKIRT + BELT (x: -4..+4 [9w], y: -1..+3 [5d], z: 8..19)
    #    Tunic skirt within 0-flare / subtle inward taper past belt!
    # =========================================================================
    for z in range(8, 12):
        for x in range(-4, 5):
            for y in range(-1, 4):
                # Gentle bottom hem sculpting: no flare outward, subtle inward taper
                if z == 9 and abs(x) == 4 and (y == -1 or y == 3):
                    continue
                if z == 8 and (abs(x) > 3 or y < 0 or y > 2):
                    continue
                col = "capMid"
                if x <= -1 and y <= 1:
                    col = "capHi"
                elif x >= 2 or y >= 3:
                    col = "capShadow"
                if z == 8:
                    col = "capDeep"
                torso.set(x, y, z, col)

    # Belt z=12 (dark leather) + centered gold buckle at y=-2, z=12
    for x in range(-4, 5):
        for y in range(-1, 4):
            torso.set(x, y, 12, "beltDark" if y != 3 else "beltHi")
    # Centered gold buckle plate (3 wide x 2 tall at z=12..13, 100% manifold & heroic)
    for bx in (-1, 0, 1):
        torso.set(bx, -2, 12, "goldHi" if bx == 0 else "goldMid")
        torso.set(bx, -2, 13, "goldMid" if bx == 0 else "goldHi")

    # Chest tunic z=13..18 (x=-4..+4, y=-1..+3)
    for z in range(13, 19):
        for x in range(-4, 5):
            for y in range(-1, 4):
                if z == 18 and abs(x) == 4 and (y == -1 or y == 3):
                    continue
                col = "capMid"
                if x <= -1 and y <= 1:
                    col = "capHi"
                elif x >= 2 and y >= 1:
                    col = "capShadow"
                torso.set(x, y, z, col)
    # Subtle leather collar trim at top chest z=18
    for x in (-1, 0, 1):
        torso.set(x, -1, 18, "beltDark")

    # Continuous diagonal leather sash across chest front y=-2 (4-connected solid steps, zero bowtie edges!)
    # Runs diagonally from (-3..-2, 18) down to (2..3, 13), centered crossing around x=-1..0, z=15..16
    strap_pts = []
    for z_row in range(18, 13, -1):
        x0 = -3 + (18 - z_row)
        strap_pts.append((x0, z_row))
        strap_pts.append((x0 + 1, z_row))
    strap_set = set(strap_pts)
    for idx, (sx, sz) in enumerate(strap_pts):
        if (sx, sz) in ((0, 15), (1, 14), (-1, 16)):
            col = "goldHi" if (sx, sz) in ((0, 15),) else "bootHi"
        elif (sx + sz) % 2 == 0:
            col = "bootMid"
        else:
            col = "bootHi"
        torso.set(sx, -2, sz, col)
    # Matching rear sash on back y=+4 for clean 180-degree turnaround
    for sx, sz in strap_pts:
        col = "goldMid" if ((sx, sz) in ((0, 15), (-1, 16))) else ("bootMid" if (sx + sz) % 2 == 0 else "bootDark")
        torso.set(sx, 4, sz, col)

    # Neck z=19 (solidly bridges torso z=18 to head z=20)
    for x in range(-2, 3):
        for y in range(0, 3):
            if abs(x) == 2 and y in (0, 2):
                continue
            torso.set(x, y, 19, "skinShade" if x >= 1 or y >= 2 else "skinMid")

    # =========================================================================
    # 2. HEAD + HAIR + EARS + FACIAL FEATURES (x: -4..+4, y: -3..+3, z: 20..28)
    #    Flat crisp face plane at y=-3! Symmetrical unobstructed eyes + glint!
    # =========================================================================
    for z in range(20, 29):
        for x in range(-4, 5):
            for y in range(-3, 4):
                if z == 20 and abs(x) == 4 and (y == -3 or y == 3):
                    continue
                col = "skinHi" if y <= -2 else ("skinMid" if y <= 0 else "skinMid")
                if y == -3 and z == 20:
                    col = "skinMid"
                head.set(x, y, z, col)

    # Clean out chin underside corners slightly at z=20
    for x in (-4, 4):
        for y in (-3, -2, 2, 3):
            head.clear(x, y, 20)

    # --- FLAT CRISP FACE PLANE at y = -3 (x = -4..+4, z = 20..28) ---
    for x in range(-4, 5):
        for z in range(20, 29):
            head.set(x, -3, z, "skinHi")
    for x in (-1, 0, 1):
        head.set(x, -3, 20, "skinMid")

    # Symmetrical unobstructed dark-navy eyes (2x2 each) + 1-voxel white glint
    for ex in (-3, -2, 2, 3):
        for ez in (24, 25):
            head.set(ex, -3, ez, "eyeDark")
    # 1-voxel white glint on upper-left of each eye (consistent key light, symmetrical eye shape)
    head.set(-3, -3, 25, "eyeWhite")
    head.set(2, -3, 25, "eyeWhite")

    # Flush subtle 1-voxel nose (no lumpy pink vertical smudge, zero protrusion)
    head.set(0, -3, 23, "skinMid")
    # Tiny centered happy smile
    head.set(0, -3, 21, "mouth")
    # Subtle symmetrical cheek blush at outer edge
    head.set(-4, -3, 22, "blush")
    head.set(4, -3, 22, "blush")

    # --- COHESIVE SYMMETRICAL BLONDE BANGS FRAMING EYES (NEVER COVERING!) ---
    for x in range(-4, 5):
        head.set(x, -3, 28, "hairHi" if x <= 1 else "hairMid")
        head.set(x, -3, 27, "hairHi" if x <= 0 else "hairMid")
    # Symmetrical side-framing temple locks + centered V-part (never over eyes at x=-3,-2,+2,+3!)
    head.set(-4, -3, 26, "hairMid")
    head.set(4, -3, 26, "hairShade")
    head.set(-4, -3, 25, "hairShade")
    head.set(4, -3, 25, "hairShade")
    head.set(0, -3, 26, "hairHi")

    # Solid hair crown, temples & full back shell (100% solid 180-degree rear view!)
    for y in range(-3, 4):
        for x in range(-4, 5):
            if x == 4 and y == 3:
                col = "hairShade"
            elif x <= 1 and y <= 1:
                col = "hairHi"
            else:
                col = "hairMid"
            head.set(x, y, 28, col)
    for z in range(25, 29):
        for y in range(-2, 4):
            head.set(-4, y, z, "hairMid" if z >= 27 or y <= 0 else "hairShade")
            head.set(4, y, z, "hairMid" if z >= 27 and y <= 1 else "hairShade")
    for z in range(21, 29):
        for x in range(-4, 5):
            if z == 21 and abs(x) == 4:
                continue
            col = "hairMid"
            if z >= 26:
                col = "hairHi" if x <= 0 else "hairMid"
            elif z <= 22:
                col = "hairDeep" if (x + z) % 2 == 0 else "hairShade"
            elif x >= 2:
                col = "hairShade"
            head.set(x, 3, z, col)
            if z >= 23:
                head.set(x, 2, z, "hairMid" if z >= 25 else "hairShade")
    for x in range(-4, 5):
        head.set(x, 3, 21, "hairShade" if x % 2 == 0 else "hairMid")

    # --- CLEANLY ATTACHED POINTED ELF EARS (NO STRAY CHEEK VOXELS!) ---
    # Attached directly to head sides x=-4/+4 at mid-head y=-1..0, well behind front cheek y=-3!
    for side in (-1, 1):
        head.set(side * 5, -1, 23, "skinMid")
        head.set(side * 5, -1, 24, "skinHi")
        head.set(side * 5, 0, 23, "skinMid")
        head.set(side * 5, 0, 24, "skinMid")
        head.set(side * 5, -1, 25, "skinHi")
        head.set(side * 6, -1, 25, "skinHi")
        head.set(side * 6, -1, 24, "skinMid")

    # =========================================================================
    # 3. CONTINUOUS SWEPT-BACK TAPERED CONE CAP (z: 28..34, wraps brow cleanly!)
    #    NO flat wedding-cake brim, NO stubby block behind!
    # =========================================================================
    def cap_color(x, y, z):
        if z >= 33 or (y <= 1 and x <= 1 and z >= 30):
            return "capHi"
        if y >= 6 or z <= 29:
            return "capShadow"
        if x >= 2 and y >= 2:
            return "capShadow"
        return "capMid"

    cap_spec = [
        # z=29: snug wrap over brow (y=-3..+2) + sweeping back cone base (y=+3..+8)
        (29, -3, 2, 4, {4}),
        (29, 3, 6, 2, set()),
        (29, 7, 7, 1, {1}),
        (29, 8, 8, 0, set()),
        # z=30: dome second course
        (30, -2, 1, 4, {4}),
        (30, 2, 5, 2, set()),
        (30, 6, 6, 1, {1}),
        (30, 7, 7, 0, set()),
        # z=31: tapering dome
        (31, -2, 1, 3, {3}),
        (31, 2, 3, 2, set()),
        (31, 4, 5, 1, set()),
        (31, 6, 6, 0, set()),
        # z=32: upper cone
        (32, -1, 1, 2, {2}),
        (32, 2, 3, 1, set()),
        (32, 4, 4, 0, set()),
        # z=33: near-peak sweep back
        (33, 0, 1, 1, set()),
        (33, 2, 4, 0, set()),
        # z=34: clean tapered crown cap
        (34, 0, 1, 1, {1}),
        (34, 2, 2, 0, set()),
        # Pointed tail curling down cleanly behind head
        (28, 7, 8, 0, set()),
    ]
    for (cz, ya, yb, rx, skip_rel) in cap_spec:
        for cy in range(ya, yb + 1):
            for cx in range(-rx, rx + 1):
                if rx > 0 and cy == ya and abs(cx) == rx and rx in skip_rel:
                    continue
                if rx > 0 and cy == yb and abs(cx) == rx and rx in skip_rel:
                    continue
                head.set(cx, cy, cz, cap_color(cx, cy, cz))
    # Crisp lit front brow wrap
    for cx in range(-3, 4):
        head.set(cx, -3, 29, "capHi" if cx <= 1 else "capMid")
    # Tail underside shadow
    for cy in range(4, 7):
        for cx in range(-1, 2):
            if head.has(cx, cy, 30):
                head.set(cx, cy, 30, "capShadow" if cy <= 5 else "capDeep")
    head.set(0, 8, 28, "capDeep")
    head.set(0, 9, 29, "capMid")

    # =========================================================================
    # 4. RIGHT ARM (Arm.R, -X): gap x=-5, arm x=-7..-6, y=-2..-1, z=11..17
    # =========================================================================
    for z in range(15, 18):  # sleeve
        for x in (-7, -6):
            for y in (-2, -1):
                col = "capHi" if (x == -7 and y == -2) else ("capMid" if y == -2 else "capShadow")
                arm_r.set(x, y, z, col)
    # Sleeve cuff rim at z=15
    for x in (-7, -6):
        for y in (-2, -1):
            arm_r.set(x, y, 15, "capDeep" if y == -1 else "capShadow")
    # Leather bracer forearm z=12..14
    for z in range(12, 15):
        for x in (-7, -6):
            for y in (-2, -1):
                col = "bootHi" if (y == -2 and x == -7) else ("bootMid" if y == -2 else "bootDark")
                arm_r.set(x, y, z, col)
    arm_r.set(-7, -2, 14, "goldMid")
    arm_r.set(-7, -2, 13, "bootMid")
    # Readable 2x2x2 fist z=11..12 at x=-7..-6, y=-2..-1 (wraps grip at x=-7, y=-3!)
    for z in (11, 12):
        for x in (-7, -6):
            for y in (-2, -1):
                col = "skinHi" if (y == -2 and z == 12) else ("skinMid" if y == -2 else "skinShade")
                arm_r.set(x, y, z, col)

    # =========================================================================
    # 5. LEFT ARM (Arm.L, +X): gap x=+5, arm x=+6..+7, y=-2..-1, z=11..17
    # =========================================================================
    for z in range(15, 18):  # sleeve
        for x in (6, 7):
            for y in (-2, -1):
                col = "capHi" if (y == -2 and x == 7) else ("capMid" if y == -2 else "capShadow")
                if x == 6 and z == 17 and y == -2:
                    col = "capHi"
                arm_l.set(x, y, z, col)
    for x in (6, 7):
        for y in (-2, -1):
            arm_l.set(x, y, 15, "capDeep" if y == -1 else "capShadow")
    for z in range(12, 15):
        for x in (6, 7):
            for y in (-2, -1):
                col = "bootHi" if (y == -2 and x == 7) else ("bootMid" if y == -2 else "bootDark")
                arm_l.set(x, y, z, col)
    arm_l.set(7, -2, 14, "goldMid")
    arm_l.set(7, -2, 13, "bootMid")
    for z in (11, 12):
        for x in (6, 7):
            for y in (-2, -1):
                col = "skinHi" if (y == -2 and z == 12) else ("skinMid" if y == -2 else "skinShade")
                arm_l.set(x, y, z, col)
    # Leather forearm strap bracket anchoring to shield back (y=-3)
    for z in (13, 14, 15, 16):
        for x in (6, 7):
            arm_l.set(x, -2, z, "bootMid" if z % 2 == 0 else "bootDark")

    # =========================================================================
    # 6. VERTICAL SOLID 2-VOXEL-THICK SWORD (plane y=-4..-3, centered x=-7!)
    #    Inner blade edge x=-6 has EMPTY gap x=-5 from head x=-4!
    # =========================================================================
    # Gold pommel z=9 (3 wide x=-8..-6, 2 thick y=-4..-3)
    for x in (-8, -7, -6):
        for y in (-4, -3):
            sword.set(x, y, 9, "goldHi" if x == -7 else "goldMid")
    # Brown leather grip z=10..14 (x=-7, 2 thick y=-4..-3, flush against fist front y=-2!)
    for z in range(10, 15):
        for y in (-4, -3):
            sword.set(-7, y, z, "bootDark" if (z % 2 == 0) else "bootMid")
    # Crisp gold crossguard z=15 (7 wide x=-10..-4, 2 thick y=-4..-3; air gap y=-2 from torso!)
    for x in range(-10, -3):
        for y in (-4, -3):
            if x in (-10, -7, -4):
                col = "goldHi"
            elif abs(x + 7) == 1:
                col = "goldMid"
            else:
                col = "goldMid" if y == -4 else "goldShade"
            sword.set(x, y, 15, col)
    # Solid vertical blade z=16..25 (3 wide x=-8..-6, 2 thick y=-4..-3)
    # Silver edges + steel-cyan core gradient, zero corner-only detached steps!
    for z in range(16, 26):
        for y in (-4, -3):
            # Left & right silver edges
            sword.set(-8, y, z, "silverHi" if y == -4 else "silverMid")
            sword.set(-6, y, z, "silverHi" if y == -4 else "silverMid")
            # Steel-cyan core spine
            if z in (17, 18, 23, 24):
                core = "steelCore"
            elif z in (16, 25):
                core = "cyanBlade"
            else:
                core = "silverMid"
            sword.set(-7, y, z, core if y == -4 else "cyanBlade")
    # Clean pointed central tip z=26..27 (x=-7, 2 thick; full face contact with x=-7 below!)
    for z in (26, 27):
        for y in (-4, -3):
            sword.set(-7, y, z, "silverHi" if z == 27 else "cyanBlade")

    # =========================================================================
    # 7. FLAT-FACED 2-VOXEL-THICK HEATER SHIELD (plane y=-3..-4, centered x=+7!)
    #    Clean symmetrical dark-blue border, crisp raised gold crest at y=-5!
    # =========================================================================
    shield_rows = {
        18: (5, 9),
        17: (5, 9),
        16: (5, 9),
        15: (5, 9),
        14: (5, 9),
        13: (5, 9),
        12: (6, 8),
        11: (7, 7),
    }
    for sz, (x0, x1) in shield_rows.items():
        for sx in range(x0, x1 + 1):
            is_border = (sz == 18 or sx == x0 or sx == x1 or sz in (11, 12))
            # Back solid layer y=-3
            shield.set(sx, -3, sz, "shieldDark")
            # Front face layer y=-4
            if is_border:
                # Symmetrical dark-blue border + subtle top highlight
                front_col = "shieldMid" if (sz == 18 and 6 <= sx <= 8) else "shieldDark"
            else:
                # Royal-blue field with soft upper-left light gradient
                if sx <= 7 and sz >= 15:
                    front_col = "shieldLt" if (sx == 6 and sz == 16) else "shieldMid"
                else:
                    front_col = "shieldMid"
            shield.set(sx, -4, sz, front_col)

    # Raised 1-voxel gold emblem/crest at y=-5 (centered x=+7, perfectly symmetrical!)
    crest = [
        (7, 17, "goldHi"),
        (6, 16, "goldMid"), (7, 16, "goldHi"), (8, 16, "goldMid"),
        (6, 15, "goldHi"),  (7, 15, "goldHi"),  (8, 15, "goldHi"),
        (7, 14, "goldHi"),
        (7, 13, "goldMid"),
    ]
    for cx, cz, ccol in crest:
        shield.set(cx, -5, cz, ccol)
    # Symmetrical corner gold studs on top rim removed to keep clean 2-manifold border & shield geometry

    # =========================================================================
    # 8. SEPARATE BOOTS & LEGS (1-voxel gap at x=0! x=-3..-1 & x=+1..+3)
    #    Distinct cuff rims & toe caps, clean 1-voxel gap between legs!
    # =========================================================================
    for side, leg in ((-1, leg_r), (1, leg_l)):
        xr = (-3, -2, -1) if side == -1 else (1, 2, 3)
        # Trousers z=6..7
        for z in (6, 7):
            for x in xr:
                for y in (-1, 0, 1):
                    leg.set(x, y, z, "trouser" if y <= 0 else "trouserDk")
        # Boot cuff rim at z=5 (crisp cuff, 1-voxel extended rim at back y=+2)
        for x in xr:
            for y in (-2, -1, 0, 1):
                col = "bootHi" if y == -2 else ("bootMid" if y == -1 else "bootDark")
                leg.set(x, y, 5, col)
            leg.set(x, 2, 5, "bootDark")
        # Boot shaft z=2..4 (y=-2..+1)
        for z in (2, 3, 4):
            for x in xr:
                for y in (-2, -1, 0, 1):
                    col = "bootMid"
                    if y == -2:
                        col = "bootHi" if x == (xr[0] if side == -1 else xr[2]) else "bootMid"
                    elif y >= 0:
                        col = "bootDark"
                    leg.set(x, y, z, col)
        # Boot strap accent at z=3 front
        leg.set(xr[1], -2, 3, "goldMid")
        # Toe cap extending forward to y=-3 at z=1..2
        for z in (1, 2):
            for x in xr:
                leg.set(x, -3, z, "bootDark" if z == 1 else "bootHi")
        leg.set(xr[1], -3, 2, "goldMid")
        # Boot sole z=1 (y=-3..+1)
        for x in xr:
            for y in range(-3, 2):
                leg.set(x, y, 1, "bootDark")
        # Slight toe outer corner rounding
        if side == -1:
            leg.clear(-3, -3, 2)
        else:
            leg.clear(3, -3, 2)

    return {
        "Head": head,
        "Torso": torso,
        "Arm_L": arm_l,
        "Arm_R": arm_r,
        "Leg_L": leg_l,
        "Leg_R": leg_r,
        "Sword": sword,
        "Shield": shield,
    }


def add_plinth():
    """Thicker clean diorama plinth: 23w x 19d x 7h (z=-6..0), grass top z=0.
    Uniform stone/dirt strata, rounded corners, intentional tufts & tiny flowers."""
    pl = VoxelGrid()
    x_min, x_max = -12, 10
    y_min, y_max = -7, 11
    cx, cy = -1.0, 2.0

    for z in range(-6, 1):
        for x in range(x_min, x_max + 1):
            for y in range(y_min, y_max + 1):
                ex = min(x - x_min, x_max - x)
                ey = min(y - y_min, y_max - y)
                if ex == 0 and ey == 0:
                    continue
                if z == -6 and (ex == 0 or ey == 0):
                    continue
                if z == -5 and ((ex == 0 and ey == 1) or (ey == 0 and ex == 1)):
                    continue

                if z == 0:
                    n = (x * 13 + y * 7) % 11
                    diag = (x - cx) * 0.7 + (y - cy) * 0.55
                    if ex == 0 or ey == 0:
                        col = "grassEdge" if diag > 1.0 else "grassDeep"
                    elif diag < -3.0:
                        col = "grassLit" if n > 2 else "grassMid"
                    elif diag > 3.4:
                        col = "grassDeep" if n < 7 else "grassMid"
                    else:
                        if n in (0, 1, 2):
                            col = "grassLit"
                        elif n in (8, 9, 10):
                            col = "grassDeep"
                        else:
                            col = "grassMid"
                elif z in (-1, -2):
                    if z == -1 and (ex == 0 or ey == 0) and ((x * 3 + y * 5) % 5 == 0):
                        col = "grassEdge"
                    elif z == -1:
                        col = "dirtLit" if ((x + y) % 4 in (0, 1)) else "dirtMid"
                    else:
                        col = "dirtMid" if ((x * 2 + y) % 3 != 0) else "dirtDark"
                elif z in (-3, -4, -5):
                    band = (z + (1 if ex == 0 or ey == 0 else 0)) % 3
                    if band == 0:
                        col = "stoneLit"
                    elif band == 1:
                        col = "stoneMid"
                    else:
                        col = "stoneDark"
                    if (ex == 0 or ey == 0) and col == "stoneLit":
                        col = "stoneMid"
                else:
                    col = "stoneDeep" if not (ex == 1 or ey == 1) else "stoneDark"

                pl.set(x, y, z, col)

    # Intentional diorama details on grass z=0 (well away from boots x=-3..3, y=-3..1)
    tufts = [
        (-10, -5, 2), (-9, -5, 1), (-10, -4, 1), (-8, -5, 1),
        (8, -5, 2), (8, -4, 1), (7, -5, 1),
        (8, 9, 2), (7, 9, 1), (8, 8, 1),
        (-10, 9, 2), (-9, 9, 1),
    ]
    for tx, ty, h in tufts:
        for dz in range(1, h + 1):
            pl.set(tx, ty, dz, "grassLit" if dz == h else "grassDeep")

    flowers = [
        (-9, -3, "flowerY"),
        (8, 7, "flowerP"),
        (-9, 6, "flowerW"),
        (7, -4, "flowerY"),
    ]
    for fx, fy, fcol in flowers:
        pl.set(fx, fy, 1, "grassDeep")
        pl.set(fx, fy, 2, fcol)

    for px, py in [(-10, 2), (7, 3), (8, -2), (-7, 8)]:
        pl.set(px, py, 1, "pebble")

    return pl


def main():
    parts = build_hero_parts()
    plinth = add_plinth()

    # Validate zero overlapping voxels between parts
    all_vox = {}
    for pname, g in parts.items():
        for pos in g.voxels:
            if pos in all_vox:
                raise RuntimeError(f"Part overlap at {pos}: {all_vox[pos]} vs {pname}")
            all_vox[pos] = pname
    for pos in plinth.voxels:
        if pos in all_vox:
            raise RuntimeError(f"Hero overlaps plinth at {pos}")
        # Ensure hero doesn't touch plinth inside z>=1 (plinth tufts at z=1..2 are away from hero)
        if pos[2] >= 1:
            for dx, dy, dz in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, -1)):
                if (pos[0] + dx, pos[1] + dy, pos[2] + dz) in all_vox:
                    raise RuntimeError(f"Plinth decoration touches hero at {pos}")

    print("[gen_hero_08] Parts summary:")
    for pname, g in parts.items():
        print(f"  {pname:7s}: {len(g.voxels):4d} voxels  bounds={g.bounds()}")
    print(f"  Plinth : {len(plinth.voxels):4d} voxels  bounds={plinth.bounds()}")

    full = plinth.copy()
    for g in parts.values():
        full.voxels.update(g.voxels)

    # 1. Write MagicaVoxel v150 .vox
    vox_path = os.path.join(BASE_DIR, "vox", "hero_08.vox")
    vox_info = write_vox(full, vox_path)
    print("[gen_hero_08] Wrote .vox:", json.dumps(vox_info))

    with open(vox_path, "rb") as f:
        magic = f.read(4)
    assert magic == b"VOX ", f"Bad .vox magic: {magic!r}"
    rg, rinfo = read_vox(vox_path)
    assert len(rg.voxels) == len(full.voxels)
    print(f"[gen_hero_08] Verified .vox read-back: magic={magic!r} version={rinfo['version']} size={rinfo['size']} voxels={rinfo['num_voxels']}")

    # 2. Write Blockbench .bbmodel
    bb_parts = {"Plinth": plinth}
    bb_parts.update(parts)
    bb_path = os.path.join(BASE_DIR, "bbmodel", "hero_08.bbmodel")
    bb_info = write_bbmodel(bb_parts, bb_path)
    print("[gen_hero_08] Wrote .bbmodel:", json.dumps(bb_info))

    # 3. Write modular part OBJs + metadata for Blender 5.3.1
    parts_dir = os.path.join(BASE_DIR, "parts")
    meta_path = write_obj_with_meta(parts, parts_dir)
    print(f"[gen_hero_08] Wrote modular part OBJs + {meta_path}")
    plinth_dir = os.path.join(BASE_DIR, "parts", "plinth")
    write_obj_with_meta({"Plinth": plinth}, plinth_dir)

    # 4. Export baked-AO culled plinth GLB for Godot 4.8 studio showcase
    plinth_faces = extract_culled_faces(plinth)
    plinth_glb = os.path.join(BASE_DIR, "glb", "hero_08_plinth.glb")
    plinth_glb_info = write_voxel_glb(
        plinth_faces, plinth_glb, roughness=0.82, metallic=0.0,
        material_name="Voxel_Plinth", emissive_strength=1.0,
    )
    print("[gen_hero_08] Wrote plinth .glb:", json.dumps(plinth_glb_info))

    summary = {
        "vox": vox_info,
        "bbmodel": bb_info,
        "parts": {k: {"voxels": len(g.voxels), "bounds": list(g.bounds())} for k, g in parts.items()},
        "plinth": {"voxels": len(plinth.voxels), "bounds": list(plinth.bounds())},
        "total_voxels": len(full.voxels),
    }
    with open(os.path.join(BASE_DIR, "hero_08_build_info.json"), "w") as f:
        json.dump(summary, f, indent=2)


if __name__ == "__main__":
    main()
