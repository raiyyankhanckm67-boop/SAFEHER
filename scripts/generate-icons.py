#!/usr/bin/env python3
"""Generate crisp SafeHer PWA PNG icons using only Python stdlib (no Pillow required)."""
import math
import os
import struct
import zlib

OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "public", "icons")
os.makedirs(OUT_DIR, exist_ok=True)


def clamp(v, lo=0.0, hi=1.0):
    return lo if v < lo else (hi if v > hi else v)


def blend(dst, src_rgb, alpha):
    a = clamp(alpha)
    return (
        dst[0] * (1 - a) + src_rgb[0] * a,
        dst[1] * (1 - a) + src_rgb[1] * a,
        dst[2] * (1 - a) + src_rgb[2] * a,
    )


def dist_point_to_segment(px, py, ax, ay, bx, by):
    vx, vy = bx - ax, by - ay
    wx, wy = px - ax, py - ay
    c1 = wx * vx + wy * vy
    if c1 <= 0:
        return math.hypot(px - ax, py - ay)
    c2 = vx * vx + vy * vy
    if c2 <= c1:
        return math.hypot(px - bx, py - by)
    b = c1 / c2
    return math.hypot(px - (ax + b * vx), py - (ay + b * vy))


def shield_sdf(x, y, scale=1.0):
    """Signed-ish distance field for a symmetric shield centered around (0.5, 0.52)."""
    nx = abs((x - 0.5) / scale)
    ny = (y - 0.5) / scale
    # Top edge at ny = -0.32, shoulder at (0.27, -0.22), straight side to ny = 0.0, curve to (0, 0.34)
    pts = [
        (0.0, -0.33),
        (0.27, -0.22),
        (0.27, 0.0),
        (0.23, 0.13),
        (0.14, 0.24),
        (0.0, 0.33),
    ]
    # Point-in-polygon ray test on right half
    inside = False
    for i in range(len(pts)):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % len(pts)]
        if (y1 > ny) != (y2 > ny):
            ix = x1 + (ny - y1) * (x2 - x1) / (y2 - y1)
            if nx < ix:
                inside = not inside
    min_d = 10.0
    for i in range(len(pts) - 1):
        d = dist_point_to_segment(nx, ny, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1])
        if d < min_d:
            min_d = d
    return -min_d if inside else min_d


def heart_sdf(x, y, scale=1.0):
    """Smooth heart SDF centered near (0.5, 0.48)."""
    px = ((x - 0.5) / (0.14 * scale))
    py = -((y - 0.48) / (0.14 * scale))
    # Classic implicit heart curve approximated for clean rendering
    a = px * px + py * py - 0.65
    v = a * a * a - px * px * py * py * py * 1.15
    return v


def rounded_rect_sdf(x, y, radius):
    dx = max(abs(x - 0.5) - (0.5 - radius), 0.0)
    dy = max(abs(y - 0.5) - (0.5 - radius), 0.0)
    return math.hypot(dx, dy) - radius


def write_png(path, width, height, rgb_rows):
    def chunk(ctype, data):
        c = ctype + data
        return struct.pack(">I", len(data)) + c + struct.pack(">I", zlib.crc32(c) & 0xFFFFFFFF)

    raw = bytearray()
    for row in rgb_rows:
        raw.append(0)
        raw.extend(row)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    idat = zlib.compress(bytes(raw), 9)
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n")
        f.write(chunk(b"IHDR", ihdr))
        f.write(chunk(b"IDAT", idat))
        f.write(chunk(b"IEND", b""))


def render_icon(size, maskable=False):
    rows = []
    aa = 1.5 / size
    shield_scale = 0.78 if maskable else 1.0
    for py in range(size):
        y = (py + 0.5) / size
        row = bytearray()
        for px in range(size):
            x = (px + 0.5) / size
            t = clamp(0.55 * x + 0.45 * y)
            # Deep crimson gradient background
            bg = (
                220 * (1 - t) + 153 * t,
                38 * (1 - t) + 27 * t,
                38 * (1 - t) + 27 * t,
            )
            col = bg

            # Outer subtle ring for rounded non-maskable icon aesthetic
            if not maskable:
                rr = rounded_rect_sdf(x, y, 0.22)
                if rr > 0:
                    # Solid crimson edge for crisp install rendering without jagged black corners
                    col = (153, 27, 27)

            # Outer white shield
            sd = shield_sdf(x, y, scale=shield_scale)
            col = blend(col, (255, 255, 255), clamp(0.5 - sd / aa))

            # Inner soft blush shield
            sd_in = shield_sdf(x, y, scale=shield_scale * 0.68)
            col = blend(col, (254, 242, 242), clamp(0.5 - sd_in / aa))

            # Heart emblem inside shield
            hs = heart_sdf(x, y + 0.02 * shield_scale, scale=shield_scale * 0.78)
            if hs < 0.08:
                col = blend(col, (185, 28, 28), clamp((0.08 - hs) / 0.12))

            # Small anchor dot below heart
            dc = math.hypot(x - 0.5, y - (0.5 + 0.13 * shield_scale)) - 0.022 * shield_scale
            col = blend(col, (185, 28, 28), clamp(0.5 - dc / aa))

            row.extend((int(clamp(col[0], 0, 255)), int(clamp(col[1], 0, 255)), int(clamp(col[2], 0, 255))))
        rows.append(row)
    return rows


for fname, sz, mask in [
    ("apple-touch-icon.png", 180, True),
    ("icon-192.png", 192, False),
    ("icon-512.png", 512, False),
    ("icon-maskable-512.png", 512, True),
]:
    out_path = os.path.join(OUT_DIR, fname)
    write_png(out_path, sz, sz, render_icon(sz, maskable=mask))
    print(f"Generated {out_path} ({sz}x{sz})")
