#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Small flat-vector drawing engine for the cross-stitch library patterns.

Design coordinates are normalized 0..100 in a square.  Line widths are given in
*stitch cells* so a subject keeps the same visual weight whether it is turned
into a 22x22 or a 46x46 pattern.
"""
import math
from PIL import Image, ImageDraw, ImageFilter

BG = (247, 241, 230)          # aida cloth cream — removed by the pipeline
INK = (58, 43, 34)            # warm dark contour
OW_DEFAULT = 3.2              # default contour width in design units


# ----------------------------------------------------------------- palette
def hx(s):
    s = s.lstrip('#')
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16))


def mix(c1, c2, t):
    return tuple(int(round(c1[i] + (c2[i] - c1[i]) * t)) for i in range(3))


def light(c, t=0.3):
    return mix(c, (255, 255, 255), t)


def dark(c, t=0.28):
    return mix(c, (46, 32, 24), t)


def sat(c, k=0.12):
    """push a colour slightly away from grey (keeps flat art from looking muddy)"""
    g = sum(c) / 3.0
    return tuple(int(max(0, min(255, round(g + (v - g) * (1 + k))))) for v in c)


# warm, friendly palette used across the whole library
C = {
    'ink': INK,
    'cream': (255, 249, 238),
    'white': (255, 255, 255),
    'paper': (250, 244, 232),
    'red': hx('#d9453f'), 'deepred': hx('#a82c2c'), 'coral': hx('#ef6f5b'),
    'pink': hx('#f2a0b5'), 'rose': hx('#e2678a'), 'blush': hx('#f7c3cd'),
    'orange': hx('#ef8b2c'), 'peach': hx('#f6b57a'), 'amber': hx('#e9a33a'),
    'yellow': hx('#f4c93f'), 'lemon': hx('#f7e07a'), 'butter': hx('#fbe9ad'),
    'olive': hx('#9aa63c'), 'lime': hx('#a8c65a'), 'green': hx('#5aa04a'),
    'forest': hx('#2f6b3f'), 'mint': hx('#8fc7a2'), 'sage': hx('#b5c7a1'),
    'teal': hx('#3f8f8c'), 'aqua': hx('#7cc4c7'), 'sky': hx('#8fc4e8'),
    'blue': hx('#4a7fc1'), 'navy': hx('#2b4a78'), 'denim': hx('#5f7fa8'),
    'lavender': hx('#a99ad6'), 'violet': hx('#7b5ea7'), 'plum': hx('#5d3f6b'),
    'brown': hx('#9a6b43'), 'tan': hx('#c99a63'), 'beige': hx('#e5c9a0'),
    'cocoa': hx('#5f4230'), 'grey': hx('#9aa0a6'), 'slate': hx('#5c6670'),
    'silver': hx('#c8ccd2'),
}


# ------------------------------------------------------------ geometry
def catmull(pts, closed=True, steps=14, tension=1.0):
    """Catmull-Rom spline through pts -> densely sampled polygon."""
    p = list(pts)
    if len(p) < 3:
        return p
    if closed:
        p = [p[-1]] + p + [p[0], p[1]]
        rng = range(1, len(p) - 2)
    else:
        p = [p[0]] + p + [p[-1]]
        rng = range(1, len(p) - 1)
    out = []
    for i in rng:
        p0, p1, p2, p3 = p[i - 1], p[i], p[i + 1], p[i + 2]
        for s in range(steps):
            t = s / float(steps)
            t2, t3 = t * t, t * t * t
            x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t +
                       (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
                       (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3)
            y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t +
                       (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
                       (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
            out.append((x, y))
    if not closed:
        out.append(p[-2])
    return out


def mirror(pts, axis=50.0):
    return [(2 * axis - x, y) for (x, y) in pts]


def _area(pts):
    s = 0.0
    for i in range(len(pts)):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % len(pts)]
        s += x1 * y2 - x2 * y1
    return s * 0.5


def inset(pts, d):
    """offset a closed polygon inward by d units (contour ring of even width)"""
    n = len(pts)
    if n < 3 or d <= 0:
        return list(pts)
    sign = 1.0 if _area(pts) > 0 else -1.0
    out = []
    for i in range(n):
        p0, p1, p2 = pts[i - 1], pts[i], pts[(i + 1) % n]
        e1 = (p1[0] - p0[0], p1[1] - p0[1])
        e2 = (p2[0] - p1[0], p2[1] - p1[1])
        l1 = math.hypot(*e1) or 1.0
        l2 = math.hypot(*e2) or 1.0
        n1 = (-e1[1] / l1 * sign, e1[0] / l1 * sign)
        n2 = (-e2[1] / l2 * sign, e2[0] / l2 * sign)
        nx, ny = n1[0] + n2[0], n1[1] + n2[1]
        ln = math.hypot(nx, ny)
        if ln < 1e-6:
            nx, ny = n1
            ln = 1.0
        nx, ny = nx / ln, ny / ln
        # keep the miter length sane
        m = min(2.2, 1.0 / max(0.35, (nx * n1[0] + ny * n1[1])))
        out.append((p1[0] + nx * d * m, p1[1] + ny * d * m))
    if abs(_area(out)) > abs(_area(pts)):
        return list(pts)
    return out


def rot(pts, cx, cy, deg):
    a = math.radians(deg)
    ca, sa = math.cos(a), math.sin(a)
    return [(cx + (x - cx) * ca - (y - cy) * sa,
             cy + (x - cx) * sa + (y - cy) * ca) for (x, y) in pts]


# --------------------------------------------------------------- canvas
class Art:
    def __init__(self, n=32, ss=3, px=14):
        self.n = n                    # target cells — sets the line weight
        self.ss = ss
        self.px = px * ss             # render pixels per cell
        self.S = int(round(n * self.px))
        self.u = self.S / 100.0
        self.img = Image.new('RGB', (self.S, self.S), BG)
        self.d = ImageDraw.Draw(self.img)

    # px helpers -----------------------------------------------------
    def _pt(self, p):
        return (p[0] * self.u, p[1] * self.u)

    def _lw(self, u, floor=0.92):
        """line width: u is in design units, never thinner than ~1 stitch cell"""
        return max(1, int(round(max(u * self.u, floor * self.px))))

    # shapes ---------------------------------------------------------
    def poly(self, pts, fill=None, line=None, lw=1.0, closed=True):
        P = [self._pt(p) for p in pts]
        if fill is not None:
            self.d.polygon(P, fill=fill)
        if line is not None:
            Q = P + [P[0]] if closed else P
            self.d.line(Q, fill=line, width=self._lw(lw), joint='curve')
            r = self._lw(lw) / 2.0
            for q in (Q[0], Q[-1]) if not closed else []:
                self.d.ellipse([q[0] - r, q[1] - r, q[0] + r, q[1] + r], fill=line)

    def curve(self, pts, fill=None, line=None, lw=1.0, closed=True, steps=12):
        self.poly(catmull(pts, closed, steps), fill=fill, line=line, lw=lw, closed=closed)

    def ell(self, cx, cy, rx, ry, fill=None, line=None, lw=1.0, deg=0.0):
        if deg:
            pts = [(cx + rx * math.cos(math.radians(a)), cy + ry * math.sin(math.radians(a)))
                   for a in range(0, 360, 8)]
            self.poly(rot(pts, cx, cy, deg), fill=fill, line=line, lw=lw)
            return
        box = [self._pt((cx - rx, cy - ry)), self._pt((cx + rx, cy + ry))]
        if fill is not None:
            self.d.ellipse(box, fill=fill)
        if line is not None:
            self.d.ellipse(box, outline=line, width=self._lw(lw))

    def stroke(self, pts, color=INK, lw=1.0, smooth=True, steps=10):
        P = [self._pt(p) for p in (catmull(pts, False, steps) if smooth else pts)]
        w = self._lw(lw)
        self.d.line(P, fill=color, width=w, joint='curve')
        r = w / 2.0
        for q in (P[0], P[-1]):
            self.d.ellipse([q[0] - r, q[1] - r, q[0] + r, q[1] + r], fill=color)

    def dot(self, cx, cy, r, fill=INK, line=None, lw=0.7):
        self.ell(cx, cy, r, r, fill=fill, line=line, lw=lw)

    def disc(self, cx, cy, rx, ry, color, ink=OW_DEFAULT, line=INK, shade=0.0, hi=0.22):
        """circle/ellipse with an even inside contour"""
        ring = max(ink, 0.96 * (100.0 / self.n))
        if line is not None:
            self.ell(cx, cy, rx, ry, fill=line)
        ix, iy = max(0.6, rx - ring), max(0.6, ry - ring)
        self.ell(cx, cy, ix, iy, fill=color)
        if shade:
            pts = [(cx + ix * math.cos(math.radians(t)), cy + iy * math.sin(math.radians(t)))
                   for t in range(0, 360, 12)]
            self.shade(pts, color, shade, hi)

    def ring(self, cx, cy, r, color=INK, lw=1.0):
        self.ell(cx, cy, r, r, fill=None, line=color, lw=lw)

    def shadow_ell(self, cx, cy, rx, ry, color=(226, 210, 188)):
        self.ell(cx, cy, rx, ry, fill=color)

    # grouped drawing (pyramid body + belly, etc.) -------------------
    def _mask(self, pts):
        from PIL import ImageChops
        m = Image.new('L', (self.S, self.S), 0)
        ImageDraw.Draw(m).polygon([self._pt(p) for p in pts], fill=255)
        return m

    def clip_fill(self, base_pts, inner_pts, color, smooth=True, steps=10):
        """fill inner shape only where it overlaps base shape (soft shading)"""
        b = self._mask(base_pts)
        ipts = catmull(inner_pts, True, steps) if smooth else inner_pts
        i = self._mask(ipts)
        from PIL import ImageChops
        m = ImageChops.multiply(b, i)
        col = Image.new('RGB', (self.S, self.S), color)
        self.img.paste(col, (0, 0), m)
        self.d = ImageDraw.Draw(self.img)

    def shade(self, base_pts, color, t=0.34, hi=0.26, smooth=True):
        """three-tone shading inside a silhouette: shadow low, light high-left"""
        pts = catmull(base_pts, True) if smooth else base_pts
        xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
        x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
        w, h = max(1e-3, x1 - x0), max(1e-3, y1 - y0)
        # shadow: the lower band of the shape
        sh = [(x0 - w, y1 - h * t), (x1 + w, y1 - h * t), (x1 + w, y1 + h), (x0 - w, y1 + h)]
        self.clip_fill(pts, sh, dark(color, 0.16), smooth=False)
        # light: upper-left corner
        lh = [(x0 - w, y0 - h), (x0 + w * hi, y0 - h), (x0 + w * 0.02, y1 + h), (x0 - w, y1 + h)]
        self.clip_fill(pts, lh, light(color, 0.20), smooth=False)

    def blob(self, pts, color, ink=OW_DEFAULT, line=INK, shade=0.34, hi=0.26, smooth=True):
        """silhouette with a ring contour and soft three-tone fill (ring is even, inside)"""
        P = catmull(pts, True) if smooth else pts
        ring = max(ink, 0.16 * (100.0 / self.n) * 6.0)
        if line is not None:
            self.poly(P, fill=line)
            inner = inset(P, ring)
        else:
            inner = P
        self.poly(inner, fill=color)
        if shade:
            self.shade(inner, color, shade, hi)

    def body(self, pts, fill, lw=1.1, line=INK, shade=0.14, hi=0.0):
        """filled blob with contour, a soft shade on the lower-right and optional top light"""
        self.curve(pts, fill=fill, line=line, lw=lw)
        if shade:
            sh = [(x, y + 0.8) for (x, y) in pts]
            sh = [(x * 0.94 + 3, y * 0.9 + 7) for (x, y) in sh]
            self.curve(sh, fill=dark(fill, shade))
        if hi:
            self.curve([(x * 0.8 + 4, y * 0.68 + 2) for (x, y) in pts], fill=light(fill, hi))

    # mirrored shorthand --------------------------------------------
    def psym(self, pts, fill=None, line=None, lw=1.0):
        self.poly(pts, fill=fill, line=line, lw=lw)
        self.poly(mirror(pts), fill=fill, line=line, lw=lw)

    def csym(self, pts, fill=None, line=None, lw=1.0, steps=12):
        self.curve(pts, fill=fill, line=line, lw=lw, steps=steps)
        self.curve(mirror(pts), fill=fill, line=line, lw=lw, steps=steps)

    # finish ---------------------------------------------------------
    def out(self, blur=0.6):
        im = self.img.resize((int(self.S / self.ss), int(self.S / self.ss)), Image.LANCZOS)
        if blur:
            im = im.filter(ImageFilter.GaussianBlur(blur * 0.5))
        return im


def render(fn, n, ss=3, px=14):
    a = Art(n=n, ss=ss, px=px)
    fn(a)
    return a.out()
