#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tiny pixel painter used to author the cross-stitch patterns."""
import math

class Canvas:
    def __init__(self, w, h, fill='.'):
        self.w, self.h = w, h
        self.g = [[fill] * w for _ in range(h)]

    @classmethod
    def from_rows(cls, rows):
        w = len(rows[0])
        h = len(rows)
        c = cls(w, h)
        for y, r in enumerate(rows):
            assert len(r) == w, (y, len(r), r)
            for x, ch in enumerate(r):
                c.g[y][x] = ch
        return c

    # -- primitives ------------------------------------------------------
    def set(self, x, y, c):
        if 0 <= x < self.w and 0 <= y < self.h:
            self.g[int(y)][int(x)] = c

    def get(self, x, y):
        if 0 <= x < self.w and 0 <= y < self.h:
            return self.g[int(y)][int(x)]
        return '.'

    def rect(self, x0, y0, x1, y1, c):
        for y in range(int(y0), int(y1) + 1):
            for x in range(int(x0), int(x1) + 1):
                self.set(x, y, c)

    def hline(self, x0, x1, y, c):
        for x in range(int(x0), int(x1) + 1):
            self.set(x, y, c)

    def vline(self, x, y0, y1, c):
        for y in range(int(y0), int(y1) + 1):
            self.set(x, y, c)

    def ellipse(self, cx, cy, rx, ry, c, ymin=None, ymax=None):
        y0 = 0 if ymin is None else ymin
        y1 = self.h - 1 if ymax is None else ymax
        for y in range(int(max(0, y0)), int(min(self.h - 1, y1)) + 1):
            dy = (y - cy) / ry
            if abs(dy) > 1:
                continue
            hw = rx * math.sqrt(max(0.0, 1 - dy * dy))
            for x in range(int(round(cx - hw)), int(round(cx + hw)) + 1):
                self.set(x, y, c)

    def ring(self, cx, cy, rx, ry, c):
        """one-pixel ellipse outline"""
        prev = None
        pts = []
        n = 720
        for i in range(n + 1):
            a = 2 * math.pi * i / n
            x = cx + rx * math.cos(a)
            y = cy + ry * math.sin(a)
            pts.append((int(round(x)), int(round(y))))
        for p in pts:
            self.set(p[0], p[1], c)

    def tri(self, p1, p2, p3, c):
        xs = [p1[0], p2[0], p3[0]]
        ys = [p1[1], p2[1], p3[1]]
        for y in range(int(min(ys)), int(max(ys)) + 1):
            row = []
            for edge in ((p1, p2), (p2, p3), (p3, p1)):
                (x1, y1), (x2, y2) = edge
                if y1 == y2:
                    continue
                if min(y1, y2) <= y <= max(y1, y2):
                    t = (y - y1) / (y2 - y1)
                    row.append(x1 + t * (x2 - x1))
            if len(row) >= 2:
                row.sort()
                for x in range(int(round(row[0])), int(round(row[-1])) + 1):
                    self.set(x, y, c)

    def line(self, x0, y0, x1, y1, c, thick=1):
        steps = int(max(abs(x1 - x0), abs(y1 - y0)) * 2) + 1
        for i in range(steps + 1):
            t = i / steps
            x = int(round(x0 + (x1 - x0) * t))
            y = int(round(y0 + (y1 - y0) * t))
            if thick <= 1:
                self.set(x, y, c)
            else:
                for dy in range(thick):
                    for dx in range(thick):
                        self.set(x + dx - thick // 2, y + dy - thick // 2, c)

    def outline(self, out='o', src=None):
        """add a 1px outline around every non-empty cell (4-neighbour)"""
        src = set(src) if src else None
        targets = []
        for y in range(self.h):
            for x in range(self.w):
                if self.g[y][x] != '.':
                    continue
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    v = self.get(x + dx, y + dy)
                    if v != '.' and (src is None or v in src):
                        targets.append((x, y)); break
        for (x, y) in targets:
            self.set(x, y, out)

    def sym(self):
        """mirror the left half onto the right half (even widths)"""
        for y in range(self.h):
            for x in range(self.w // 2):
                self.g[y][self.w - 1 - x] = self.g[y][x]

    def rows(self):
        return [''.join(r) for r in self.g]

    def pack(self, colors):
        """Encode cells (which may be multi-character tokens) into a grid of
        single characters plus a matching palette keyed by those characters."""
        pool = '123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
        seen = []
        for row in self.g:
            for ch in row:
                if ch != '.' and ch not in seen:
                    seen.append(ch)
        unknown = [ch for ch in seen if ch not in colors]
        if unknown:
            raise ValueError('unknown colour tokens: %r' % (unknown,))
        order = [k for k in colors if k in seen]
        if len(order) > 35:
            raise ValueError('too many colours: %d' % len(order))
        mp = {k: pool[i] for i, k in enumerate(order)}
        rows = [''.join('.' if ch == '.' else mp[ch] for ch in row) for row in self.g]
        return {'grid': rows, 'colors': {mp[k]: colors[k] for k in order}}
