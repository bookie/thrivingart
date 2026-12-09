import os
from PIL import Image, ImageDraw, ImageFont

BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
ASSETS_DIR = os.path.join(BASE_DIR, 'assets')
ARTIFACT_DIR = '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/dd9b4892-12d2-46b9-a476-577d04a3b9d9'
SCRATCH_DIR = os.path.join(ARTIFACT_DIR, 'scratch')
os.makedirs(ASSETS_DIR, exist_ok=True)
os.makedirs(SCRATCH_DIR, exist_ok=True)

SOURCES = {
    'starry-night': (os.path.join(ASSETS_DIR, 'starry-night.jpg'), (1024, 819)),
    'the-kiss': (os.path.join(ARTIFACT_DIR, 'painting_the_kiss_1796821983395.jpg'), (1024, 1024)),
    'pearl-earring': (os.path.join(ARTIFACT_DIR, 'painting_pearl_earring_1796822123042.jpg'), (860, 1024)),
}


def fit_crop_resize(img, target_size):
    tw, th = target_size
    sw, sh = img.size
    target_ratio = tw / th
    src_ratio = sw / sh
    if abs(src_ratio - target_ratio) > 0.01:
        if src_ratio > target_ratio:
            nw = int(round(sh * target_ratio))
            left = (sw - nw) // 2
            img = img.crop((left, 0, left + nw, sh))
        else:
            nh = int(round(sw / target_ratio))
            top = (sh - nh) // 2
            img = img.crop((0, top, sw, top + nh))
    if img.size != (tw, th):
        img = img.resize((tw, th), Image.Resampling.LANCZOS)
    return img.convert('RGB')


def draw_uv_grid(img, out_path):
    w, h = img.size
    grid = img.copy()
    draw = ImageDraw.Draw(grid)
    font = ImageFont.load_default()
    for i in range(1, 10):
        u = i / 10.0
        x = int(round(u * w))
        draw.line([(x, 0), (x, h)], fill=(0, 255, 220), width=2)
        draw.rectangle((x + 3, 4, x + 36, 20), fill=(0, 0, 0))
        draw.text((x + 5, 6), f'u={u:.1f}', fill=(0, 255, 220), font=font)

        v = i / 10.0
        y = int(round((1.0 - v) * h))  # v=0 bottom, v=1 top
        draw.line([(0, y), (w, y)], fill=(255, 220, 0), width=2)
        draw.rectangle((4, y + 3, 38, y + 19), fill=(0, 0, 0))
        draw.text((6, y + 5), f'v={v:.1f}', fill=(255, 220, 0), font=font)
    grid.save(out_path, 'JPEG', quality=90)


for name, (src_path, size) in SOURCES.items():
    with Image.open(src_path) as im:
        fitted = fit_crop_resize(im, size)
    asset_out = os.path.join(ASSETS_DIR, f'{name}.jpg')
    if os.path.abspath(src_path) != os.path.abspath(asset_out) or fitted.size != size:
        fitted.save(asset_out, 'JPEG', quality=88)
    grid_out = os.path.join(SCRATCH_DIR, f'grid-{name}.jpg')
    draw_uv_grid(fitted, grid_out)
    print(f'{name}: asset={asset_out} ({fitted.size}), grid={grid_out}')
