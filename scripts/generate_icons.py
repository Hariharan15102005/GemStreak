"""Generate crisp faceted gemstone PNG icons for GemStreak (pure Python stdlib, no Pillow needed)."""
import os
import struct
import zlib

OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "assets", "icons")
SIZES = [16, 32, 48, 128]


def write_png(path, width, height, rgba_bytes):
    def chunk(tag, data):
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    raw_rows = bytearray()
    stride = width * 4
    for y in range(height):
        raw_rows.append(0)
        raw_rows.extend(rgba_bytes[y * stride : (y + 1) * stride])

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    png = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(bytes(raw_rows), 9))
        + chunk(b"IEND", b"")
    )
    with open(path, "wb") as f:
        f.write(png)


def point_in_poly(x, y, poly):
    inside = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / (yj - yi + 1e-12) + xi):
            inside = not inside
        j = i
    return inside


def lerp_color(c1, c2, t):
    t = max(0.0, min(1.0, t))
    return tuple(int(round(c1[i] + (c2[i] - c1[i]) * t)) for i in range(4))


def render_icon(size):
    # Supersample 4x4 for crisp anti-aliased edges.
    samples = 4
    buf = bytearray(size * size * 4)

    # Dark rounded-square backdrop.
    bg_dark = (14, 17, 23, 255)
    bg_border = (38, 44, 56, 255)

    # Hexagonal gemstone silhouette representing Kryptonite (#14532D / #22A447) + subtle multi-gem facet accent.
    outer_hex = [
        (0.50, 0.12),
        (0.83, 0.31),
        (0.83, 0.69),
        (0.50, 0.88),
        (0.17, 0.69),
        (0.17, 0.31),
    ]
    inner_hex = [
        (0.50, 0.27),
        (0.70, 0.39),
        (0.70, 0.61),
        (0.50, 0.73),
        (0.30, 0.61),
        (0.30, 0.39),
    ]

    # Exact GemStreak palette colors.
    gold_p = (0x80, 0x60, 0x00, 255)
    gold_a = (0xD4, 0xAF, 0x37, 255)
    diam_p = (0x07, 0x54, 0x77, 255)
    diam_a = (0x16, 0x8A, 0xAD, 255)
    ruby_p = (0x78, 0x0D, 0x2D, 255)
    ruby_a = (0xB5, 0x16, 0x45, 255)
    kryp_p = (0x14, 0x53, 0x2D, 255)
    kryp_a = (0x22, 0xA4, 0x47, 255)

    # 6 outer facets: top-left gold, top-right diamond, mid-right diamond/kryptonite,
    # bottom-right kryptonite, bottom-left ruby, mid-left ruby/gold.
    facet_colors = [
        lerp_color(gold_p, gold_a, 0.45),   # top-left
        lerp_color(diam_p, diam_a, 0.55),   # top-right
        lerp_color(diam_p, diam_a, 0.25),   # right
        lerp_color(kryp_p, kryp_a, 0.55),   # bottom-right
        lerp_color(ruby_p, ruby_a, 0.45),   # bottom-left
        lerp_color(ruby_p, ruby_a, 0.20),   # left
    ]

    # Build facet triangles/quads connecting outer edges to inner table.
    center = (0.50, 0.50)
    facets = []
    for i in range(6):
        ni = (i + 1) % 6
        facets.append(([outer_hex[i], outer_hex[ni], center], facet_colors[i]))

    radius = 0.22
    border_w = max(0.03, 1.4 / size)

    def sample_pixel(u, v):
        # Rounded square SDF
        cx = abs(u - 0.5) - (0.5 - radius)
        cy = abs(v - 0.5) - (0.5 - radius)
        qx = max(cx, 0.0)
        qy = max(cy, 0.0)
        dist = (qx * qx + qy * qy) ** 0.5 + min(max(cx, cy), 0.0) - radius
        if dist > 0:
            return (0, 0, 0, 0)

        col = bg_dark
        if dist > -border_w:
            col = bg_border

        if point_in_poly(u, v, outer_hex):
            if point_in_poly(u, v, inner_hex):
                # Central glowing emerald-kryptonite table.
                t = max(0.0, min(1.0, (0.72 - v) / 0.45))
                col = lerp_color(kryp_p, kryp_a, 0.35 + 0.55 * t)
            else:
                for poly, fc in facets:
                    if point_in_poly(u, v, poly):
                        col = fc
                        break
            # Subtle inner highlight line on top table facet
            if point_in_poly(u, v, [(0.50, 0.27), (0.70, 0.39), (0.50, 0.48), (0.30, 0.39)]):
                col = lerp_color(col, (220, 255, 232, 255), 0.22)

        return col

    for y in range(size):
        for x in range(size):
            r_acc = g_acc = b_acc = a_acc = 0
            for sy in range(samples):
                for sx in range(samples):
                    u = (x + (sx + 0.5) / samples) / size
                    v = (y + (sy + 0.5) / samples) / size
                    r, g, b, a = sample_pixel(u, v)
                    r_acc += r * a
                    g_acc += g * a
                    b_acc += b * a
                    a_acc += a
            idx = (y * size + x) * 4
            if a_acc == 0:
                buf[idx : idx + 4] = b"\x00\x00\x00\x00"
            else:
                n = samples * samples
                buf[idx] = min(255, int(round(r_acc / a_acc)))
                buf[idx + 1] = min(255, int(round(g_acc / a_acc)))
                buf[idx + 2] = min(255, int(round(b_acc / a_acc)))
                buf[idx + 3] = min(255, int(round(a_acc / n)))

    return bytes(buf)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    for size in SIZES:
        out_path = os.path.join(OUT_DIR, f"icon{size}.png")
        write_png(out_path, size, size, render_icon(size))
        print(f"Generated {out_path}")


if __name__ == "__main__":
    main()
