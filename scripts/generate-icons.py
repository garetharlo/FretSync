"""Draws the FretSync icon: the three-strings mark, dark, on the hot-orange tile of the Play key.

    python scripts/generate-icons.py        (run from the project folder; needs Pillow)

Writes the web icons in public/icons and, when the android folder exists, the Android launcher icons.
Colours are the skin's own: --accent-hot-start, --accent-hot-end and --accent-hot-text in src/fresh.css.
"""
from pathlib import Path
from PIL import Image, ImageDraw

ORANGE_START, ORANGE_END, DARK = (0xFF, 0x8A, 0x2B), (0xFF, 0x4D, 0x1A), (0x09, 0x0C, 0x18)
SUPER = 4  # draw big, shrink for smooth edges
ROWS = [[(25, 43), (50, 35), (78, 41), (103, 33)], [(25, 65), (50, 57), (78, 63), (103, 55)], [(25, 87), (50, 79), (78, 85), (103, 77)]]


def tile(size):
    """The orange tile: top-left to bottom-right gradient."""
    im = Image.new('RGB', (size, size))
    px = im.load()
    for y in range(size):
        for x in range(size):
            t = (x + y) / (2 * size - 2)
            px[x, y] = tuple(round(ORANGE_START[i] + (ORANGE_END[i] - ORANGE_START[i]) * t) for i in range(3))
    return im


def strings(size, scale=1.0):
    """The three strings as a mask, centred, on a 128-unit grid; scale shrinks them about the centre."""
    mask = Image.new('L', (size, size), 0)
    d = ImageDraw.Draw(mask)
    k = size / 128
    for row in ROWS:
        pts = [((64 + (x - 64) * scale) * k, (64 + (y - 60) * scale) * k) for x, y in row]
        w = max(2, round(5.6 * scale * k))
        d.line(pts, fill=255, width=w, joint='curve')
        for p in (pts[0], pts[-1]):
            d.ellipse((p[0] - w / 2, p[1] - w / 2, p[0] + w / 2, p[1] + w / 2), fill=255)
    return mask


def full_icon(size, scale=1.0):
    big = size * SUPER
    im = tile(big)
    im.paste(Image.new('RGB', (big, big), DARK), (0, 0), strings(big, scale))
    return im.resize((size, size), Image.LANCZOS)


def shaped(im, radius=None):
    """Rounded square (radius as a share of the side) or a circle (radius None)."""
    size = im.size[0]
    big = size * SUPER
    mask = Image.new('L', (big, big), 0)
    d = ImageDraw.Draw(mask)
    if radius is None:
        d.ellipse((0, 0, big - 1, big - 1), fill=255)
    else:
        d.rounded_rectangle((0, 0, big - 1, big - 1), radius=int(big * radius), fill=255)
    out = im.convert('RGBA')
    out.putalpha(mask.resize((size, size), Image.LANCZOS))
    return out


def web():
    folder = Path('public/icons')
    folder.mkdir(parents=True, exist_ok=True)
    full_icon(192).save(folder / 'icon-192.png')
    full_icon(512).save(folder / 'icon-512.png')
    full_icon(512, scale=0.82).save(folder / 'maskable-512.png')  # keeps the mark inside the maskable safe zone
    full_icon(180).save(folder / 'apple-touch-icon.png')
    paths = ''.join('<path d="M' + ' '.join(f'{x} {y}' for x, y in row) + '"/>' for row in ROWS)
    (folder / 'icon.svg').write_text(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">'
        '<stop offset="0" stop-color="#FF8A2B"/><stop offset="1" stop-color="#FF4D1A"/></linearGradient></defs>'
        '<rect width="128" height="128" rx="27" fill="url(#g)"/>'
        '<g fill="none" stroke="#090C18" stroke-width="5.6" stroke-linecap="round" stroke-linejoin="round" transform="translate(0 4)">' + paths + '</g></svg>',
        encoding='utf-8')


def android():
    res = Path('android/app/src/main/res')
    if not res.is_dir():
        return
    # Adaptive icon: a 108dp canvas of which the launcher shows the middle 72dp or so. The strings are drawn at two thirds
    # of the full-tile size so they fill the visible part the way they fill the web icon.
    for name, dp in (('mdpi', 1), ('hdpi', 1.5), ('xhdpi', 2), ('xxhdpi', 3), ('xxxhdpi', 4)):
        folder = res / f'mipmap-{name}'
        folder.mkdir(parents=True, exist_ok=True)
        canvas = round(108 * dp)
        big = canvas * SUPER
        fg = Image.new('RGBA', (big, big), (0, 0, 0, 0))
        fg.paste(Image.new('RGBA', (big, big), DARK + (255,)), (0, 0), strings(big, scale=0.667))
        fg.resize((canvas, canvas), Image.LANCZOS).save(folder / 'ic_launcher_foreground.png')
        legacy = round(48 * dp)  # launchers older than Android 8
        shaped(full_icon(legacy), radius=0.22).save(folder / 'ic_launcher.png')
        shaped(full_icon(legacy)).save(folder / 'ic_launcher_round.png')


web()
android()
print('icons written')
