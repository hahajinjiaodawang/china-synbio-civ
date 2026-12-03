"""Geometry helpers, adapted from usaciv (MIT, Andrej Karpathy) pipeline/core/geo.py and hexgrid.py.

Map space is "map km": an Albers equal-area projection of China, shifted so the top-left of the map is (0, 0)
and y points down. web/js/hex.js mirrors the hex grid exactly.
"""
from __future__ import annotations

import math
from collections import defaultdict

R_EARTH_KM = 6371.0088
SQRT3 = math.sqrt(3)


class Albers:
    """Albers equal-area conic with standard parallels for China (25N, 47N), centred on 105E."""

    def __init__(self, lat1=25.0, lat2=47.0, lat0=35.0, lon0=105.0):
        p1, p2, p0 = map(math.radians, (lat1, lat2, lat0))
        self.lon0 = math.radians(lon0)
        self.n = (math.sin(p1) + math.sin(p2)) / 2
        self.c = math.cos(p1) ** 2 + 2 * self.n * math.sin(p1)
        self.rho0 = R_EARTH_KM * math.sqrt(self.c - 2 * self.n * math.sin(p0)) / self.n

    def __call__(self, lon, lat):
        rho = R_EARTH_KM * math.sqrt(self.c - 2 * self.n * math.sin(math.radians(lat))) / self.n
        theta = self.n * (math.radians(lon) - self.lon0)
        return rho * math.sin(theta), self.rho0 - rho * math.cos(theta)

    def inverse(self, x, y):
        dy = self.rho0 - y
        rho = math.hypot(x, dy)
        theta = math.atan2(x, dy)
        s = (self.c - (rho * self.n / R_EARTH_KM) ** 2) / (2 * self.n)
        return math.degrees(self.lon0 + theta / self.n), math.degrees(math.asin(max(-1.0, min(1.0, s))))


class MapProjection:
    def __init__(self, min_x, max_y, margin):
        self.min_x, self.max_y, self.margin = min_x, max_y, margin
        self.a = Albers()

    def __call__(self, lon, lat):
        x, y = self.a(lon, lat)
        return x - self.min_x + self.margin, self.max_y - y + self.margin

    def inverse(self, x, y):
        return self.a.inverse(x + self.min_x - self.margin, self.max_y + self.margin - y)


_NEIGHBOURS = (
    ((1, 0), (0, 1), (-1, 1), (-1, 0), (-1, -1), (0, -1)),
    ((1, 0), (1, 1), (0, 1), (-1, 0), (0, -1), (1, -1)),
)


class HexGrid:
    """Pointy-top hex grid, odd-r offset layout (odd rows shifted right). Same maths as usaciv."""

    def __init__(self, radius, cols, rows):
        self.radius, self.cols, self.rows = radius, cols, rows

    @classmethod
    def covering(cls, width, height, radius):
        return cls(radius, math.ceil(width / (SQRT3 * radius)) + 1, math.ceil(height / (1.5 * radius)) + 1)

    @property
    def size(self):
        return self.cols * self.rows

    def center_i(self, i):
        col, row = i % self.cols, i // self.cols
        return SQRT3 * self.radius * (col + 0.5 * (row & 1)), 1.5 * self.radius * row

    def cell_at(self, x, y):
        q = (SQRT3 / 3 * x - y / 3) / self.radius
        r = (2 / 3 * y) / self.radius
        cx, cz = q, r
        cy = -cx - cz
        rx, ry, rz = math.floor(cx + 0.5), math.floor(cy + 0.5), math.floor(cz + 0.5)
        dx, dy, dz = abs(rx - cx), abs(ry - cy), abs(rz - cz)
        if dx > dy and dx > dz:
            rx = -ry - rz
        elif dy <= dz:
            rz = -rx - ry
        row = rz
        col = rx + (row - (row & 1)) // 2
        if 0 <= col < self.cols and 0 <= row < self.rows:
            return row * self.cols + col
        return -1

    def neighbours(self, i):
        col, row = i % self.cols, i // self.cols
        out = []
        for dc, dr in _NEIGHBOURS[row & 1]:
            c, r = col + dc, row + dr
            if 0 <= c < self.cols and 0 <= r < self.rows:
                out.append(r * self.cols + c)
        return out

    def cells_near(self, x, y, dist):
        """Indices of cells whose centre lies within `dist` km of (x, y)."""
        h, w = 1.5 * self.radius, SQRT3 * self.radius
        r0, r1 = max(0, int((y - dist) / h) - 1), min(self.rows - 1, int((y + dist) / h) + 1)
        c0, c1 = max(0, int((x - dist) / w) - 1), min(self.cols - 1, int((x + dist) / w) + 1)
        d2 = dist * dist
        for r in range(r0, r1 + 1):
            for c in range(c0, c1 + 1):
                i = r * self.cols + c
                cx, cy = self.center_i(i)
                if (cx - x) ** 2 + (cy - y) ** 2 <= d2:
                    yield i, math.sqrt((cx - x) ** 2 + (cy - y) ** 2)


def ring_contains(ring, x, y):
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


class Shape:
    def __init__(self, rings):
        self.rings = [r for r in rings if len(r) >= 3]
        xs = [p[0] for r in self.rings for p in r] or [0]
        ys = [p[1] for r in self.rings for p in r] or [0]
        self.bbox = (min(xs), min(ys), max(xs), max(ys))

    def contains(self, x, y):
        x0, y0, x1, y1 = self.bbox
        if x < x0 or x > x1 or y < y0 or y > y1:
            return False
        inside = False
        for r in self.rings:
            if ring_contains(r, x, y):
                inside = not inside
        return inside


class ShapeIndex:
    def __init__(self, shapes, cell_km=100.0):
        self.shapes, self.cell = shapes, cell_km
        self.buckets = defaultdict(list)
        for k, s in enumerate(shapes):
            x0, y0, x1, y1 = s.bbox
            for gx in range(int(x0 // cell_km), int(x1 // cell_km) + 1):
                for gy in range(int(y0 // cell_km), int(y1 // cell_km) + 1):
                    self.buckets[(gx, gy)].append(k)

    def locate(self, x, y):
        for k in self.buckets.get((int(x // self.cell), int(y // self.cell)), ()):
            if self.shapes[k].contains(x, y):
                return k
        return -1


def geojson_rings(geom):
    t, c = geom["type"], geom["coordinates"]
    polys = [c] if t == "Polygon" else c if t == "MultiPolygon" else []
    return [[(x, y) for x, y, *_ in ring] for poly in polys for ring in poly]


def geojson_lines(geom):
    t, c = geom["type"], geom["coordinates"]
    lines = [c] if t == "LineString" else c if t == "MultiLineString" else []
    return [[(x, y) for x, y, *_ in line] for line in lines]
