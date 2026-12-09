import math
import os
from PIL import Image, ImageDraw, ImageFilter

ASSETS_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'assets'))


def uv_to_px(u, v, w, h):
    return u * w, (1.0 - v) * h


def clamp_byte(val):
    if val <= 0:
        return 0
    if val >= 255:
        return 255
    return int(val)


def make_normal_map(gray_img, strength=2.6):
    """OpenGL tangent-space normal map (+X right, +Y up, +Z out) from grayscale height Image."""
    w, h = gray_img.size
    src = gray_img.tobytes()
    out = bytearray(w * h * 3)
    for y in range(h):
        ym = y - 1 if y > 0 else 0
        yp = y + 1 if y < h - 1 else h - 1
        row_m = ym * w
        row_0 = y * w
        row_p = yp * w
        for x in range(w):
            xm = x - 1 if x > 0 else 0
            xp = x + 1 if x < w - 1 else w - 1
            # Sobel X (right - left) and Y (down_img - up_img)
            tl = src[row_m + xm]
            tc = src[row_m + x]
            tr = src[row_m + xp]
            ml = src[row_0 + xm]
            mr = src[row_0 + xp]
            bl = src[row_p + xm]
            bc = src[row_p + x]
            br = src[row_p + xp]

            dh_dx = ((tr + 2 * mr + br) - (tl + 2 * ml + bl)) / 1020.0
            dh_dy_img = ((bl + 2 * bc + br) - (tl + 2 * tc + tr)) / 1020.0

            nx = -dh_dx * strength
            ny = dh_dy_img * strength
            nz = 1.0
            inv_len = 1.0 / math.sqrt(nx * nx + ny * ny + nz * nz)
            idx = (row_0 + x) * 3
            out[idx] = clamp_byte((nx * inv_len * 0.5 + 0.5) * 255.0)
            out[idx + 1] = clamp_byte((ny * inv_len * 0.5 + 0.5) * 255.0)
            out[idx + 2] = clamp_byte((nz * inv_len * 0.5 + 0.5) * 255.0)
    return Image.frombytes('RGB', (w, h), bytes(out))


def build_starry_night():
    src = Image.open(os.path.join(ASSETS_DIR, 'starry-night.jpg')).convert('RGB')
    w, h = 512, 410
    small = src.resize((w, h), Image.Resampling.LANCZOS)
    rgb = small.tobytes()

    # 1. Compositional depth layer (cypress foreground -> village -> hills -> sky)
    comp = Image.new('L', (w, h), 44)
    draw = ImageDraw.Draw(comp)

    # Hills & foothills gentle rise
    for x in range(w):
        u = x / w
        my = int((1.0 - (0.37 + 0.05 * math.sin(u * math.pi * 2.1 - 0.3))) * h)
        vy = int((1.0 - 0.25) * h)
        draw.line([(x, my), (x, vy)], fill=98)
        draw.line([(x, vy), (x, h - 1)], fill=145)

    # Village church steeple relief
    sx, sy_top = uv_to_px(0.611, 0.485, w, h)
    _, sy_bot = uv_to_px(0.611, 0.16, w, h)
    draw.polygon([(sx, sy_top), (sx - 9, sy_bot), (sx + 9, sy_bot)], fill=175)

    # Star & moon subtle convex dome swells
    stars_uv = [
        (0.861, 0.827, 0.055, 118),
        (0.334, 0.497, 0.055, 108),
        (0.436, 0.917, 0.036, 95),
        (0.666, 0.851, 0.038, 95),
        (0.756, 0.651, 0.036, 95),
        (0.555, 0.775, 0.034, 92),
        (0.291, 0.897, 0.032, 92),
        (0.111, 0.861, 0.034, 92),
        (0.912, 0.580, 0.034, 92),
    ]
    for su, sv, sr, val in stars_uv:
        cx, cy = uv_to_px(su, sv, w, h)
        rr = sr * w
        draw.ellipse((cx - rr, cy - rr, cx + rr, cy + rr), fill=val)

    # Tall flame cypress silhouette in foreground (brightest relief!)
    for y in range(int(0.03 * h), h):
        v = 1.0 - y / h
        cx = (0.200 - 0.024 * math.sin(v * math.pi * 1.9) + 0.012 * math.cos(v * math.pi * 4.0)) * w
        hw = (0.088 * ((1.0 - v) ** 0.72) + 0.008 * math.sin(v * math.pi * 6.0)) * w
        if v > 0.88:
            hw *= (1.0 - (v - 0.88) / 0.12)
        hw = max(2.0, hw)
        draw.line([(cx - hw, y), (cx + hw, y)], fill=226)
        if v < 0.74:
            t2 = v / 0.74
            cx2 = (0.120 + 0.015 * math.sin(t2 * math.pi * 2.5)) * w
            hw2 = 0.038 * ((1.0 - t2) ** 0.65) * w
            draw.line([(cx2 - hw2, y), (cx2 + hw2, y)], fill=215)

    comp = comp.filter(ImageFilter.GaussianBlur(radius=9.0))
    comp_b = comp.tobytes()

    # Smooth luminance relief for impasto ridges + roughness map
    lum_bytes = bytearray(w * h)
    rough_bytes = bytearray(w * h)
    for i in range(w * h):
        r, g, b = rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]
        lum = int(0.299 * r + 0.587 * g + 0.114 * b)
        lum_bytes[i] = lum
        # Thick bright impasto ridges slightly glossier than dark matte grooves
        rough_bytes[i] = clamp_byte(192 - int(lum * 0.28))

    lum_smooth = Image.frombytes('L', (w, h), bytes(lum_bytes)).filter(ImageFilter.GaussianBlur(radius=1.8))
    lum_fine = Image.frombytes('L', (w, h), bytes(lum_bytes)).filter(ImageFilter.GaussianBlur(radius=0.7))
    ls_b = lum_smooth.tobytes()
    lf_b = lum_fine.tobytes()

    depth_bytes = bytearray(w * h)
    normal_src_bytes = bytearray(w * h)
    for i in range(w * h):
        # 76% smooth compositional silhouette + 24% impasto ridge swell
        d = int(comp_b[i] * 0.76 + ls_b[i] * 0.24)
        depth_bytes[i] = clamp_byte(d)
        # Fine impasto brushwork + subtle canvas weave for normal map
        x, y = i % w, i // w
        weave = ((x % 3 == 0) * 6 + (y % 3 == 0) * 6) - 6
        normal_src_bytes[i] = clamp_byte(int(lf_b[i] * 0.85 + comp_b[i] * 0.15) + weave)

    depth_img = Image.frombytes('L', (w, h), bytes(depth_bytes)).filter(ImageFilter.GaussianBlur(radius=1.2))
    normal_img = make_normal_map(Image.frombytes('L', (w, h), bytes(normal_src_bytes)), strength=2.9)
    rough_img = Image.frombytes('L', (w, h), bytes(rough_bytes)).filter(ImageFilter.GaussianBlur(radius=0.8))

    depth_img.save(os.path.join(ASSETS_DIR, 'starry-night-depth.png'))
    normal_img.save(os.path.join(ASSETS_DIR, 'starry-night-normal.png'))
    rough_img.save(os.path.join(ASSETS_DIR, 'starry-night-rough.png'))
    print('Built starry-night maps:', depth_img.size)


def build_the_kiss():
    src = Image.open(os.path.join(ASSETS_DIR, 'the-kiss.jpg')).convert('RGB')
    w, h = 512, 512
    small = src.resize((w, h), Image.Resampling.LANCZOS)
    rgb = small.tobytes()

    # 1. Compositional depth (background recessed ~32, meadow cliff ~160, lovers & robe ~215)
    comp = Image.new('L', (w, h), 32)
    draw = ImageDraw.Draw(comp)

    # Meadow bank along bottom
    meadow_pts = []
    for x in range(0, int(0.84 * w), 8):
        u = x / w
        v_top = 0.24 + 0.065 * math.sin(u * 3.1 + 0.2)
        _, py = uv_to_px(u, v_top, w, h)
        meadow_pts.append((x, py))
    meadow_pts.extend([(int(0.84 * w), h - 1), (0, h - 1)])
    draw.polygon(meadow_pts, fill=158)

    # Embracing couple & golden robe silhouette
    x0, y0 = uv_to_px(0.26, 0.99, w, h)
    x1, y1 = uv_to_px(0.66, 0.18, w, h)
    draw.rounded_rectangle((x0, y0, x1, y1), radius=70, fill=214)
    # Trailing golden cloak right side & woman's kneeling feet
    cx0, cy0 = uv_to_px(0.55, 0.88, w, h)
    cx1, cy1 = uv_to_px(0.75, 0.24, w, h)
    draw.polygon([(cx0, cy0), (cx0 + 55, cy0 + 90), (cx1 + 10, cy1), (cx0, cy1)], fill=208)
    fx0, fy0 = uv_to_px(0.62, 0.34, w, h)
    fx1, fy1 = uv_to_px(0.82, 0.22, w, h)
    draw.ellipse((fx0, fy0, fx1, fy1), fill=195)

    comp = comp.filter(ImageFilter.GaussianBlur(radius=12.0))
    comp_b = comp.tobytes()

    # 2. Metalness mask: golden cloak & warm gold leaf ONLY (zero on skin/hair/meadow!)
    metal_bytes = bytearray(w * h)
    rough_bytes = bytearray(w * h)
    lum_bytes = bytearray(w * h)

    for i in range(w * h):
        x, y = i % w, i // w
        u = x / w
        v = 1.0 - y / h

        r, g, b = rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]
        lum = 0.299 * r + 0.587 * g + 0.114 * b
        lum_bytes[i] = clamp_byte(lum)

        # Skin/hair/feet exclusion ellipses (verified on grid-the-kiss.jpg)
        in_faces = ((u - 0.535) / 0.16) ** 2 + ((v - 0.885) / 0.115) ** 2 <= 1.0
        in_arm = ((u - 0.515) / 0.065) ** 2 + ((v - 0.715) / 0.09) ** 2 <= 1.0
        in_feet = ((u - 0.73) / 0.095) ** 2 + ((v - 0.28) / 0.065) ** 2 <= 1.0

        # Detect warm gold leaf vs non-gold colors (black rectangles, white skin, floral reds/purples/blues/greens)
        warmth = (r + 0.7 * g) * 0.5 - b
        sat = max(r, g, b) - min(r, g, b)
        is_meadow = v < (0.24 + 0.065 * math.sin(u * 3.1 + 0.2)) and g > r * 0.85

        if in_faces or in_arm or in_feet or is_meadow:
            m = 0
        else:
            # Gold robe & warm flecked gold background get gleaming metallic values
            gold_score = (warmth - 28.0) * 2.6 + (sat - 35.0) * 1.1
            if r > 125 and g > 95 and b < 115 and gold_score > 0:
                m = clamp_byte(gold_score + (75 if (0.26 < u < 0.74 and v > 0.20) else 20))
            else:
                # Subtle background bronze shimmer
                m = clamp_byte((warmth - 42.0) * 1.6) if (r > g and g > b + 20) else 0

        # Suppress metalness on very bright/white tiles or dark ink lines
        if r > 235 and g > 230 and b > 215:
            m = int(m * 0.25)
        if lum < 62:
            m = int(m * 0.15)

        metal_bytes[i] = m
        # Low roughness on gold leaf (~62), matte on skin/flowers/dark tiles (~195)
        rough_bytes[i] = clamp_byte(202 - int((m / 255.0) * 138))

    metal_img = Image.frombytes('L', (w, h), bytes(metal_bytes)).filter(ImageFilter.GaussianBlur(radius=1.0))
    rough_img = Image.frombytes('L', (w, h), bytes(rough_bytes)).filter(ImageFilter.GaussianBlur(radius=1.0))

    # Depth: smooth silhouette + gentle mosaic embossing (suppressed over faces)
    lum_soft = Image.frombytes('L', (w, h), bytes(lum_bytes)).filter(ImageFilter.GaussianBlur(radius=1.4))
    ls_b = lum_soft.tobytes()
    depth_bytes = bytearray(w * h)
    normal_src_bytes = bytearray(w * h)

    for i in range(w * h):
        x, y = i % w, i // w
        u, v = x / w, 1.0 - y / h
        r_face = math.hypot((u - 0.535) / 0.165, (v - 0.885) / 0.115)
        t_smooth = max(0.0, min(1.0, (r_face - 0.72) / 0.45))
        t_smooth = t_smooth * t_smooth * (3.0 - 2.0 * t_smooth)
        detail_wt = 0.04 + 0.14 * t_smooth
        depth_bytes[i] = clamp_byte(int(comp_b[i] * (1.0 - detail_wt) + ls_b[i] * detail_wt))
        n_wt = 0.18 + 0.57 * t_smooth
        normal_src_bytes[i] = clamp_byte(int(comp_b[i] * (1.0 - n_wt) + ls_b[i] * n_wt))

    depth_img = Image.frombytes('L', (w, h), bytes(depth_bytes)).filter(ImageFilter.GaussianBlur(radius=1.5))
    normal_img = make_normal_map(Image.frombytes('L', (w, h), bytes(normal_src_bytes)), strength=2.5)

    depth_img.save(os.path.join(ASSETS_DIR, 'the-kiss-depth.png'))
    normal_img.save(os.path.join(ASSETS_DIR, 'the-kiss-normal.png'))
    metal_img.save(os.path.join(ASSETS_DIR, 'the-kiss-metal.png'))
    rough_img.save(os.path.join(ASSETS_DIR, 'the-kiss-rough.png'))
    print('Built the-kiss maps:', depth_img.size)


def build_pearl_earring():
    src = Image.open(os.path.join(ASSETS_DIR, 'pearl-earring.jpg')).convert('RGB')
    w, h = 430, 512
    small = src.resize((w, h), Image.Resampling.LANCZOS)
    rgb = small.tobytes()

    # 1. Foreground subject silhouette from dark Vermeer background + smooth classical bas-relief volumes
    fg_bytes = bytearray(w * h)
    lum_bytes = bytearray(w * h)
    rough_bytes = bytearray(w * h)

    for i in range(w * h):
        r, g, b = rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]
        lum = 0.299 * r + 0.587 * g + 0.114 * b
        mx_c = max(r, g, b)
        lum_bytes[i] = clamp_byte(lum)

        # Background is near-black (~18-28), figure (face, blue/yellow turban, ochre coat) is brighter or colorful
        fg = 220 if (mx_c > 42 or lum > 30) else 0
        fg_bytes[i] = fg

        # Varnished oil roughness: glossy lips/eye/collar highlights (~85), warm oil skin/coat (~145), matte dark backdrop (~218)
        if lum < 30:
            rough_bytes[i] = 218
        else:
            rough_bytes[i] = clamp_byte(170 - int(lum * 0.34))

    fg_mask = Image.frombytes('L', (w, h), bytes(fg_bytes)).filter(ImageFilter.GaussianBlur(radius=9.0))
    fg_b = fg_mask.tobytes()

    # 2. Smooth anatomical bas-relief ellipsoids (verified from grid-pearl-earring.jpg)
    # Head/cheek facing left-forward (u=0.44, v=0.58), nose bridge (u=0.335, v=0.57), turban dome (u=0.58, v=0.75), shoulder (u=0.56, v=0.18)
    sculpt_bytes = bytearray(w * h)
    for y in range(h):
        v = 1.0 - y / h
        row = y * w
        for x in range(w):
            u = x / w
            # Cheek / face dome
            d_face = max(0.0, 1.0 - (((u - 0.435) / 0.19) ** 2 + ((v - 0.575) / 0.20) ** 2))
            # Prominent nose / cheekbone bridge
            d_nose = max(0.0, 1.0 - (((u - 0.335) / 0.065) ** 2 + ((v - 0.565) / 0.095) ** 2))
            # Turban crown & trailing silk folds
            d_turban = max(0.0, 1.0 - (((u - 0.575) / 0.25) ** 2 + ((v - 0.745) / 0.20) ** 2))
            d_drape = max(0.0, 1.0 - (((u - 0.81) / 0.13) ** 2 + ((v - 0.52) / 0.34) ** 2))
            # Forward ochre shoulder / collar
            d_shoulder = max(0.0, 1.0 - (((u - 0.56) / 0.30) ** 2 + ((v - 0.16) / 0.25) ** 2))

            vol = (
                125.0 * (d_face ** 0.75)
                + 36.0 * (d_nose ** 1.1)
                + 95.0 * (d_turban ** 0.8)
                + 58.0 * (d_drape ** 0.85)
                + 112.0 * (d_shoulder ** 0.75)
            )
            # Combine foreground silhouette mask with smooth anatomical volume (zero spiky pixel noise!)
            fg_factor = fg_b[row + x] / 255.0
            base_h = fg_factor * (62.0 + min(180.0, vol))
            sculpt_bytes[row + x] = clamp_byte(base_h)

    sculpt_smooth = Image.frombytes('L', (w, h), bytes(sculpt_bytes)).filter(ImageFilter.GaussianBlur(radius=6.0))
    sc_b = sculpt_smooth.tobytes()

    # Very subtle soft luminance modulation (only 10%!) so cheekbone/collar folds read softly without jagged face spikes
    lum_soft = Image.frombytes('L', (w, h), bytes(lum_bytes)).filter(ImageFilter.GaussianBlur(radius=4.5))
    ls_b = lum_soft.tobytes()
    lum_crisp = Image.frombytes('L', (w, h), bytes(lum_bytes)).filter(ImageFilter.GaussianBlur(radius=0.8))
    lc_b = lum_crisp.tobytes()

    depth_bytes = bytearray(w * h)
    normal_src_bytes = bytearray(w * h)
    for i in range(w * h):
        fg_f = fg_b[i] / 255.0
        depth_bytes[i] = clamp_byte(sc_b[i] * 0.90 + ls_b[i] * 0.10 * fg_f)
        # Fine Dutch linen weave + subtle paint craquelure in normal map only (never spiky displacement!)
        x, y = i % w, i // w
        weave = ((x % 2 == 0) * 3 + (y % 2 == 0) * 3) - 3
        normal_src_bytes[i] = clamp_byte(int(sc_b[i] * 0.65 + lc_b[i] * 0.35) + weave)

    depth_img = Image.frombytes('L', (w, h), bytes(depth_bytes)).filter(ImageFilter.GaussianBlur(radius=1.5))
    normal_img = make_normal_map(Image.frombytes('L', (w, h), bytes(normal_src_bytes)), strength=2.0)
    rough_img = Image.frombytes('L', (w, h), bytes(rough_bytes)).filter(ImageFilter.GaussianBlur(radius=1.0))

    depth_img.save(os.path.join(ASSETS_DIR, 'pearl-earring-depth.png'))
    normal_img.save(os.path.join(ASSETS_DIR, 'pearl-earring-normal.png'))
    rough_img.save(os.path.join(ASSETS_DIR, 'pearl-earring-rough.png'))
    print('Built pearl-earring maps:', depth_img.size)


if __name__ == '__main__':
    build_starry_night()
    build_the_kiss()
    build_pearl_earring()
