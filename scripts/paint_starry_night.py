import math
import os
import random
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance

W, H = 1024, 819
OUT_PATH = os.path.join(os.path.dirname(__file__), '..', 'assets', 'starry-night.jpg')


def clamp(v, lo=0, hi=255):
    return lo if v < lo else (hi if v > hi else int(v))


def lerp_rgb(c1, c2, t):
    t = max(0.0, min(1.0, t))
    return (
        clamp(c1[0] + (c2[0] - c1[0]) * t),
        clamp(c1[1] + (c2[1] - c1[1]) * t),
        clamp(c1[2] + (c2[2] - c1[2]) * t),
    )


def jitter_rgb(c, amt=14, rng=None):
    r = rng or random
    return (
        clamp(c[0] + r.randint(-amt, amt)),
        clamp(c[1] + r.randint(-amt, amt)),
        clamp(c[2] + r.randint(-amt, amt)),
    )


MOON = (882, 142)
VORTEX_A = (468, 266)
VORTEX_B = (624, 308)
STARS = [
    (342, 412, 1.48),  # Venus (bright low-left star)
    (114, 114, 0.84),
    (258, 224, 0.88),  # partially behind cypress edge just like original
    (298, 84, 0.76),
    (446, 68, 0.82),
    (568, 184, 0.82),
    (682, 122, 0.92),
    (774, 286, 0.86),
    (934, 344, 0.82),
    (98, 344, 0.76),
    (790, 422, 0.72),
]


def mountain_y(x):
    t = x / W
    return (
        508
        - 42 * math.sin(t * math.pi * 2.1 - 0.3)
        - 22 * math.sin(t * math.pi * 5.2 + 0.8)
        + 14 * math.cos(t * math.pi * 8.5)
    )


def foothill_y(x):
    t = x / W
    return 594 + 24 * math.sin(t * math.pi * 3.0 + 1.1) + 10 * math.cos(t * math.pi * 7.0)


def sky_flow(x, y):
    vx = 1.0
    vy = 0.36 * math.cos(x * 0.0085 + y * 0.004) - 0.18 * math.sin(y * 0.012)

    dx, dy = x - VORTEX_A[0], y - VORTEX_A[1]
    r = math.sqrt(dx * dx + dy * dy + 2200.0)
    w = math.exp(-r / 205.0) * 3.5
    vx += w * (-dy / r - 0.14 * dx / r)
    vy += w * (dx / r - 0.14 * dy / r)

    dx2, dy2 = x - VORTEX_B[0], y - VORTEX_B[1]
    rb = math.sqrt(dx2 * dx2 + dy2 * dy2 + 1600.0)
    wb = math.exp(-rb / 128.0) * 2.9
    vx += wb * (dy2 / rb - 0.12 * dx2 / rb)
    vy += wb * (-dx2 / rb - 0.12 * dy2 / rb)

    for sx, sy, sr in [(MOON[0], MOON[1], 1.35)] + STARS:
        ddx, ddy = x - sx, y - sy
        rr = math.hypot(ddx, ddy) + 12.0
        inf = math.exp(-rr / (68.0 * sr)) * 2.2
        vx += inf * (-ddy / rr)
        vy += inf * (ddx / rr)

    mag = math.hypot(vx, vy) or 1.0
    return vx / mag, vy / mag


def draw_stroke(draw, pts, width, color, shadow_color=None, hi_color=None):
    if len(pts) < 2:
        return
    if shadow_color:
        s_pts = [(px + 1.2, py + 1.6) for px, py in pts]
        draw.line(s_pts, fill=shadow_color, width=width + 1, joint='curve')
    draw.line(pts, fill=color, width=width, joint='curve')
    r = max(1, width // 2)
    for px, py in (pts[0], pts[-1]):
        draw.ellipse((px - r, py - r, px + r, py + r), fill=color)
    if hi_color and width >= 4:
        h_pts = [(px - 0.5, py - 0.7) for px, py in pts]
        draw.line(h_pts, fill=hi_color, width=max(1, width // 3), joint='curve')


def trace_flow_pts(x, y, step_len, steps, flow_fn):
    pts = [(x, y)]
    cx, cy = x, y
    for _ in range(steps):
        fx, fy = flow_fn(cx, cy)
        cx += fx * step_len
        cy += fy * step_len
        pts.append((cx, cy))
    return pts


def sky_palette(x, y, rng):
    my = mountain_y(x)
    dist_h = max(0.0, (my - y) / 480.0)
    ribbon = math.exp(-((y - (268 + 46 * math.sin(x * 0.007))) ** 2) / (92.0 ** 2))
    moon_d = math.hypot(x - MOON[0], y - MOON[1])
    venus_d = math.hypot(x - STARS[0][0], y - STARS[0][1])

    deep = (15, 38, 92)
    cerulean = (82, 140, 204)
    horizon_mint = (132, 184, 198)
    cream = (224, 224, 178)

    base = lerp_rgb(cerulean, deep, min(1.0, dist_h * 1.15))
    if y > my - 135:
        h_t = max(0.0, min(1.0, 1.0 - (my - y) / 135.0))
        base = lerp_rgb(base, horizon_mint, h_t * 0.58)
    if ribbon > 0.15:
        pick = rng.random()
        if pick < 0.34 * ribbon:
            base = lerp_rgb(base, cream, 0.55)
        elif pick < 0.72 * ribbon:
            base = lerp_rgb(base, cerulean, 0.7)
        else:
            base = lerp_rgb(base, (22, 52, 118), 0.6)
    if moon_d < 145:
        base = lerp_rgb(base, (238, 212, 128), max(0.0, (1.0 - moon_d / 145.0) * 0.48))
    if venus_d < 110:
        base = lerp_rgb(base, (236, 228, 168), max(0.0, (1.0 - venus_d / 110.0) * 0.52))

    r = rng.random()
    if r < 0.22:
        base = lerp_rgb(base, (12, 29, 76), 0.45)
    elif r > 0.84:
        base = lerp_rgb(base, (160, 202, 222), 0.45)
    return jitter_rgb(base, 14, rng)


def main():
    rng = random.Random(1889)
    img = Image.new('RGB', (W, H), (18, 42, 98))
    draw = ImageDraw.Draw(img)

    # 1. Underpainting gradient
    for y in range(H):
        if y < 520:
            c = lerp_rgb((16, 42, 100), (68, 124, 176), (y / 520.0) ** 1.3)
        else:
            c = lerp_rgb((22, 46, 82), (18, 32, 46), (y - 520) / (H - 520.0))
        draw.line([(0, y), (W, y)], fill=c)

    # 2. Sky swirling impasto brushstrokes
    for _ in range(10500):
        x = rng.uniform(-10, W + 10)
        y = rng.uniform(-10, 545)
        if y > mountain_y(x) + 18:
            continue
        col = sky_palette(x, y, rng)
        sh = lerp_rgb(col, (6, 14, 38), 0.52)
        hi = lerp_rgb(col, (245, 242, 220), 0.26) if rng.random() < 0.45 else None
        pts = trace_flow_pts(x, y, rng.uniform(4.8, 8.2), rng.randint(4, 7), sky_flow)
        draw_stroke(draw, pts, rng.randint(4, 9), col, sh, hi)

    # Dense luminous ribbons inside central S-vortex
    for _ in range(1500):
        ang = rng.uniform(0, math.tau)
        rad = rng.uniform(14, 198)
        cx, cy = (VORTEX_A if rng.random() < 0.65 else VORTEX_B)
        x = cx + math.cos(ang) * rad * 1.15
        y = cy + math.sin(ang) * rad * 0.85
        if y > mountain_y(x) + 6:
            continue
        p = rng.random()
        if p < 0.30:
            col = jitter_rgb((224, 228, 196), 14, rng)
        elif p < 0.68:
            col = jitter_rgb((92, 152, 214), 16, rng)
        else:
            col = jitter_rgb((24, 58, 128), 14, rng)
        pts = trace_flow_pts(x, y, rng.uniform(5.2, 8.8), rng.randint(4, 7), sky_flow)
        draw_stroke(draw, pts, rng.randint(4, 8), col, lerp_rgb(col, (8, 18, 48), 0.52), lerp_rgb(col, (250, 248, 232), 0.24))

    # 3. Stars with concentric brushwork halos
    for sx, sy, sr in STARS:
        rings = [
            (52 * sr, 18, (64, 122, 186)),
            (38 * sr, 16, (152, 194, 206)),
            (26 * sr, 14, (238, 228, 156)),
            (16 * sr, 12, (252, 236, 132)),
        ]
        for rr, n_arc, base_c in rings:
            for k in range(n_arc):
                a0 = (k / n_arc) * math.tau + rng.uniform(-0.18, 0.18)
                arc_len = rng.uniform(0.32, 0.62)
                pts = [
                    (sx + math.cos(a0 + (s / 4.0) * arc_len) * (rr + rng.uniform(-2.5, 2.5)),
                     sy + math.sin(a0 + (s / 4.0) * arc_len) * (rr + rng.uniform(-2.5, 2.5)))
                    for s in range(5)
                ]
                col = jitter_rgb(base_c, 12, rng)
                draw_stroke(draw, pts, rng.randint(4, 7), col, lerp_rgb(col, (16, 36, 86), 0.42))
        core_r = 9.5 * sr
        for _ in range(18):
            ang = rng.uniform(0, math.tau)
            rr = rng.uniform(0, core_r * 0.72)
            p1 = (sx + math.cos(ang) * rr, sy + math.sin(ang) * rr)
            p2 = (sx + math.cos(ang + 0.5) * (rr + 4), sy + math.sin(ang + 0.5) * (rr + 4))
            draw_stroke(draw, [p1, p2], 5, jitter_rgb((254, 246, 192), 8, rng))

    # 4. Crescent Moon & concentric golden-amber halo (true open crescent!)
    mx, my = MOON
    # Paint dark sky-warm inner aura behind crescent first
    for _ in range(90):
        ang = rng.uniform(0, math.tau)
        rr = rng.uniform(6, 36)
        px = mx - 8 + math.cos(ang) * rr
        py = my - 4 + math.sin(ang) * rr
        p2 = (px - math.sin(ang) * 7, py + math.cos(ang) * 7)
        draw_stroke(draw, [(px, py), p2], 5, jitter_rgb((66, 108, 168), 16, rng))

    moon_rings = [
        (98, 28, (94, 146, 192)),
        (78, 26, (194, 198, 134)),
        (60, 22, (244, 204, 86)),
        (46, 18, (250, 184, 54)),
    ]
    for rr, n_arc, base_c in moon_rings:
        for k in range(n_arc):
            a0 = (k / n_arc) * math.tau + rng.uniform(-0.12, 0.12)
            arc_len = rng.uniform(0.28, 0.52)
            pts = [
                (mx + math.cos(a0 + (s / 4.0) * arc_len) * (rr + rng.uniform(-2.5, 2.5)),
                 my + math.sin(a0 + (s / 4.0) * arc_len) * (rr + rng.uniform(-2.5, 2.5)))
                for s in range(5)
            ]
            col = jitter_rgb(base_c, 12, rng)
            draw_stroke(draw, pts, rng.randint(5, 8), col, lerp_rgb(col, (48, 56, 72), 0.35))

    # Crescent body built purely from thick golden impasto arcs on the right-lower C-curve
    cx_cut, cy_cut = mx - 14, my - 6
    for rad_offset in (16, 20, 24, 28, 32):
        for deg in range(-125, 138, 6):
            rad = math.radians(deg)
            px = mx + math.cos(rad) * rad_offset
            py = my + math.sin(rad) * rad_offset
            if math.hypot(px - cx_cut, py - cy_cut) > 23.5:
                tx, ty = -math.sin(rad) * 5.5, math.cos(rad) * 5.5
                col = (255, 214, 68) if rad_offset < 26 else (246, 164, 42)
                draw_stroke(draw, [(px - tx, py - ty), (px, py), (px + tx, py + ty)], 6, jitter_rgb(col, 10, rng), (186, 104, 24), (255, 246, 188))

    # 5. Rolling Alpilles mountain ridges
    for x in range(0, W, 6):
        top_y = mountain_y(x)
        bot_y = foothill_y(x) + 25
        for y in range(int(top_y), int(bot_y), 7):
            nx = x + rng.uniform(-3, 3)
            ny = y + rng.uniform(-3, 3)
            depth_t = (y - top_y) / max(1.0, bot_y - top_y)
            c = lerp_rgb((36, 66, 134), (16, 28, 68), depth_t)
            if y < top_y + 12:
                c = lerp_rgb(c, (108, 156, 206), 0.35)
            slope = (mountain_y(x + 8) - mountain_y(x - 8)) / 16.0
            dx = 16 / math.hypot(1, slope)
            dy = dx * slope
            pts = [(nx - dx * 0.5, ny - dy * 0.5), (nx, ny), (nx + dx * 0.5, ny + dy * 0.5)]
            draw_stroke(draw, pts, rng.randint(5, 8), jitter_rgb(c, 10, rng), (8, 15, 38))

    # 6. Rolling dark olive foothills & bushes
    for _ in range(2100):
        x = rng.uniform(0, W)
        fy = foothill_y(x)
        y = rng.uniform(fy - 18, H + 10)
        c_pick = rng.random()
        if c_pick < 0.36:
            col = (20, 44, 42)
        elif c_pick < 0.72:
            col = (34, 66, 54)
        elif c_pick < 0.90:
            col = (20, 38, 72)
        else:
            col = (64, 94, 70)
        ang = rng.uniform(-0.7, 0.7)
        pts = []
        cx, cy = x, y
        for _ in range(4):
            a = ang + rng.uniform(-0.35, 0.35)
            cx += math.cos(a) * 8
            cy += math.sin(a) * 6
            pts.append((cx, cy))
        draw_stroke(draw, pts, rng.randint(5, 9), jitter_rgb(col, 12, rng), (10, 18, 22))

    # 7. Painterly Provençal village & Saint-Rémy church steeple (zero rigid boxes!)
    spire_x = 626
    # Church nave & spire built with painterly dark-blue and indigo strokes
    for sy in range(424, 692, 6):
        if sy < 546:
            half_w = max(2.0, 14.0 * (sy - 420) / 126.0)
        else:
            half_w = 15.0 + (sy - 546) * 0.08
        for sx_off in (-half_w * 0.55, 0.0, half_w * 0.55):
            col = (64, 96, 146) if sx_off < 0 else (20, 32, 66)
            draw_stroke(draw, [(spire_x + sx_off, sy), (spire_x + sx_off + rng.uniform(-1, 1), sy + 12)], 5, jitter_rgb(col, 10, rng), (8, 14, 34))
    # Dark ink edge strokes along steeple
    draw_stroke(draw, [(spire_x, 422), (spire_x - 14, 546), (spire_x - 20, 688)], 3, (10, 16, 36))
    draw_stroke(draw, [(spire_x, 422), (spire_x + 14, 546), (spire_x + 20, 688)], 3, (10, 16, 36))

    # Village cottages painted entirely with angled oil strokes
    houses = [
        (366, 678, 54, 34), (430, 664, 62, 38), (502, 682, 56, 34),
        (566, 664, 52, 36), (664, 674, 64, 38), (738, 686, 58, 34),
        (810, 674, 66, 40), (888, 690, 60, 36), (344, 732, 64, 38),
        (420, 724, 68, 42), (504, 728, 72, 42), (590, 724, 68, 40),
        (676, 732, 70, 42), (762, 728, 66, 40), (846, 738, 68, 40),
        (922, 734, 64, 38), (470, 782, 66, 32), (630, 784, 70, 32),
        (786, 782, 66, 32),
    ]
    for hx, hy, hw, hh in houses:
        wall_base = jitter_rgb((72, 92, 118), 16, rng)
        roof_base = jitter_rgb((24, 38, 72), 12, rng)
        peak_x = hx + hw * rng.uniform(0.42, 0.58)
        peak_y = hy - hh * rng.uniform(0.45, 0.62)
        # Wall strokes
        for ry in range(int(hy), int(hy + hh), 5):
            draw_stroke(
                draw,
                [(hx + rng.uniform(-2, 2), ry), (hx + hw + rng.uniform(-2, 2), ry + rng.uniform(-2, 2))],
                6,
                jitter_rgb(wall_base, 14, rng),
                (16, 24, 44),
            )
        # Roof strokes
        for t_r in [k / 6.0 for k in range(7)]:
            lx = hx - 4 + (peak_x - (hx - 4)) * t_r
            rx = hx + hw + 4 + (peak_x - (hx + hw + 4)) * t_r
            ry = hy + 2 + (peak_y - (hy + 2)) * t_r
            draw_stroke(draw, [(lx, ry), (rx, ry)], 6, jitter_rgb(roof_base, 12, rng), (10, 16, 36))
        # Broken dark outline brushstrokes
        draw_stroke(draw, [(hx - 3, hy + 2), (peak_x, peak_y), (hx + hw + 3, hy + 2)], 3, (12, 18, 38))
        # Warm glowing cottage window dabs
        for wi in range(rng.randint(1, 2)):
            wx = hx + hw * (0.28 + wi * 0.36) + rng.uniform(-3, 3)
            wy = hy + hh * rng.uniform(0.32, 0.58)
            draw_stroke(draw, [(wx - 3, wy), (wx + 3, wy)], 6, jitter_rgb((250, 208, 74), 12, rng), (30, 34, 42))

    # Dark hedging brushstrokes interspersed among cottages
    for _ in range(420):
        hx = rng.uniform(320, W)
        hy = rng.uniform(660, H)
        draw_stroke(
            draw,
            [(hx, hy), (hx + rng.uniform(10, 22), hy + rng.uniform(-8, 8))],
            rng.randint(5, 8),
            jitter_rgb((24, 46, 40), 12, rng),
            (10, 18, 22),
        )

    # 8. Tall twisting flame-shaped foreground cypress tree on the left
    def cypress_edges(y):
        t = max(0.0, min(1.0, (H - y) / 775.0))
        cx = 205 - 24 * math.sin(t * math.pi * 1.9) + 12 * math.cos(t * math.pi * 4.0)
        half_w = 88 * ((1.0 - t) ** 0.72) + 8 * math.sin(t * math.pi * 6.0)
        if t > 0.88:
            half_w *= (1.0 - (t - 0.88) / 0.12)
        return cx, max(3.0, half_w)

    left_pts, right_pts = [], []
    for y in range(44, H + 4, 6):
        cx, hw = cypress_edges(y)
        left_pts.append((cx - hw, y))
        right_pts.append((cx + hw, y))
    draw.polygon(left_pts + list(reversed(right_pts)), fill=(16, 22, 14))

    for y in range(215, 760, 6):
        t = (760 - y) / 545.0
        cx = 122 + 16 * math.sin(t * math.pi * 2.5)
        hw = 38 * ((1.0 - t) ** 0.65)
        draw.ellipse((cx - hw, y - 6, cx + hw, y + 6), fill=(18, 24, 15))

    for _ in range(2400):
        y = rng.uniform(48, H + 10)
        cx, hw = cypress_edges(y)
        if y > 215 and rng.random() < 0.24:
            t2 = (760 - y) / 545.0
            cx = 122 + 16 * math.sin(t2 * math.pi * 2.5)
            hw = 38 * ((1.0 - t2) ** 0.65)
        x = cx + rng.uniform(-hw * 0.98, hw * 0.98)
        p = rng.random()
        if p < 0.40:
            col = (16, 22, 14)
        elif p < 0.72:
            col = (34, 46, 25)
        elif p < 0.88:
            col = (56, 62, 34)
        elif p < 0.95:
            col = (84, 58, 34)
        else:
            col = (44, 68, 76)
        pts = []
        px, py = x, y
        for _ in range(5):
            py -= rng.uniform(6, 10)
            px += math.sin(py * 0.04) * 3.5 + rng.uniform(-2.0, 2.0)
            pts.append((px, py))
        draw_stroke(draw, pts, rng.randint(4, 8), jitter_rgb(col, 8, rng), (8, 12, 8))

    # Subtle oil blend & canvas weave
    img = img.filter(ImageFilter.GaussianBlur(0.35))
    canvas_tex = Image.new('L', (W, H), 128)
    cd = ImageDraw.Draw(canvas_tex)
    for x in range(0, W, 3):
        cd.line([(x, 0), (x, H)], fill=136 if (x // 3) % 2 == 0 else 120)
    for y in range(0, H, 3):
        cd.line([(0, y), (W, y)], fill=134 if (y // 3) % 2 == 0 else 122)
    canvas_rgb = Image.merge('RGB', (canvas_tex, canvas_tex, canvas_tex))
    img_final = Image.blend(img, canvas_rgb, 0.04)
    img_final = ImageEnhance.Contrast(img_final).enhance(1.06)
    img_final = ImageEnhance.Color(img_final).enhance(1.10)

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    img_final.save(OUT_PATH, 'JPEG', quality=90)
    print(f'Saved {OUT_PATH} ({img_final.size})')


if __name__ == '__main__':
    main()
