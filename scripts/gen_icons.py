"""gen_icons.py — generate solid-color PNG icon stubs for the extension."""
import struct
import zlib
import os

ROOT = os.path.dirname(os.path.abspath(__file__))


def make_png(size: int, path: str) -> None:
    """Solid-color RGBA PNG with a centered accent square."""
    r1, g1, b1, a1 = 0x1C, 0x1C, 0x24, 0xFF  # background navy
    r2, g2, b2, a2 = 0x3B, 0x71, 0xFF, 0xFF  # accent blue
    rows = bytearray()
    for y in range(size):
        rows.append(0)  # filter type
        for x in range(size):
            edge = max(1, size // 8)
            in_accent = (
                x < edge or x >= size - edge
                or y < edge or y >= size - edge
                or (size // 4 <= x <= 3 * size // 4 and size // 4 <= y <= 3 * size // 4)
            )
            rows.extend([r2, g2, b2, a2] if in_accent else [r1, g1, b1, a1])

    def chunk(t: bytes, d: bytes) -> bytes:
        return struct.pack('>I', len(d)) + t + d + struct.pack(
            '>I', zlib.crc32(t + d) & 0xFFFFFFFF
        )

    sig = b'\x89PNG\r\n\x1a\n'
    ihdr = struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(rows), 9)
    blob = sig + chunk(b'IHDR', ihdr) + chunk(b'IDAT', idat) + chunk(b'IEND', b'')
    with open(path, 'wb') as f:
        f.write(blob)


def main() -> None:
    out_dir = os.path.join(ROOT, '..', 'extension', 'icons')
    out_dir = os.path.abspath(out_dir)
    os.makedirs(out_dir, exist_ok=True)
    for s in (16, 32, 48, 128):
        path = os.path.join(out_dir, f'icon{s}.png')
        make_png(s, path)
        print(f'wrote {path} ({os.path.getsize(path)} bytes)')


if __name__ == '__main__':
    main()
