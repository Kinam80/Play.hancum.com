#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Render pattern previews (flat pixel art) to PNG for visual review."""
import os, sys
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import patterns as PS

OUT = os.path.join(HERE, 'preview')
os.makedirs(OUT, exist_ok=True)


def render(p, path, scale=14, grid=True, bg=(238, 231, 218)):
    rows, colors = p['grid'], p['colors']
    h, w = len(rows), len(rows[0])
    img = Image.new('RGB', (w * scale, h * scale), bg)
    d = ImageDraw.Draw(img)
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch == '.' or ch not in colors:
                continue
            hexv = colors[ch][0]
            col = tuple(int(hexv[i:i + 2], 16) for i in (1, 3, 5))
            d.rectangle([x * scale, y * scale, (x + 1) * scale - 1, (y + 1) * scale - 1], fill=col)
    if grid:
        for x in range(w + 1):
            d.line([(x * scale, 0), (x * scale, h * scale)], fill=(224, 216, 202))
        for y in range(h + 1):
            d.line([(0, y * scale), (w * scale, y * scale)], fill=(224, 216, 202))
    img.save(path)
    return img


def sheet(patterns, path, cols=4, cell=240):
    pad, label_h = 16, 26
    rows = (len(patterns) + cols - 1) // cols
    W = cols * cell + (cols + 1) * pad
    H = rows * (cell + label_h) + (rows + 1) * pad
    img = Image.new('RGB', (W, H), (232, 226, 214))
    d = ImageDraw.Draw(img)
    fonts = ['/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
             '/usr/share/fonts/truetype/nanum/NanumGothic.ttf']
    font = None
    for f in fonts:
        if os.path.exists(f):
            font = ImageFont.truetype(f, 15); break
    if font is None:
        font = ImageFont.load_default()
    for i, p in enumerate(patterns):
        cx = pad + (i % cols) * (cell + pad)
        cy = pad + (i // cols) * (cell + label_h + pad)
        h, w = len(p['grid']), len(p['grid'][0])
        s = max(1, (cell - 6) // max(w, h))
        tmp = os.path.join(OUT, f"_{p['id']}.png")
        im = render(p, tmp, scale=s, grid=False)
        img.paste(im, (cx + (cell - im.width) // 2, cy + (cell - im.height) // 2))
        d.rectangle([cx - 1, cy - 1, cx + cell, cy + cell], outline=(205, 195, 180))
        d.text((cx + 4, cy + cell + 5), f"{p['emoji']} {p['id']} {w}x{h}", fill=(60, 48, 38), font=font)
    img.save(path)


if __name__ == '__main__':
    plist = [getattr(PS, fn)() for fn in sys.argv[1:]] if len(sys.argv) > 1 else [
        PS.cat(), PS.tulip(), PS.strawberry(), PS.butterfly(), PS.sunflower()]
    for p in plist:
        render(p, os.path.join(OUT, f"{p['id']}.png"))
    sheet(plist, os.path.join(OUT, 'sheet.png'))
    print('rendered', [p['id'] for p in plist])
