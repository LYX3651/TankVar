"""生成应用图标（纯标准库）: python tools/make_icon.py <size> <out.png>"""
import struct
import sys
import zlib


def rect(px, x0, y0, x1, y1, color, size):
    for y in range(int(y0 * size), int(y1 * size)):
        for x in range(int(x0 * size), int(x1 * size)):
            px[y][x] = color


def circle(px, cx, cy, r, color, size):
    for y in range(int((cy - r) * size), int((cy + r) * size) + 1):
        for x in range(int((cx - r) * size), int((cx + r) * size) + 1):
            if (x + 0.5 - cx * size) ** 2 + (y + 0.5 - cy * size) ** 2 <= (r * size) ** 2:
                px[y][x] = color


def main(size, out):
    bg, dark, body, light = (238, 241, 245), (30, 36, 48), (21, 101, 216), (130, 180, 245)
    px = [[bg] * size for _ in range(size)]
    rect(px, .14, .20, .76, .34, dark, size)
    rect(px, .14, .66, .76, .80, dark, size)
    rect(px, .19, .30, .71, .70, body, size)
    rect(px, .45, .445, .90, .555, dark, size)
    circle(px, .45, .50, .155, dark, size)
    circle(px, .45, .50, .12, body, size)
    circle(px, .45, .50, .05, light, size)

    def chunk(tag, data):
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data))

    raw = b''.join(b'\x00' + bytes(v for p in row for v in p) for row in px)
    with open(out, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 2, 0, 0, 0))
                + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))


if __name__ == '__main__':
    main(int(sys.argv[1]), sys.argv[2])
