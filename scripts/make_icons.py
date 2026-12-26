"""Generate local PWA icons for Ops Companion (zero downloads, Pillow only).

Writes public/icons/{icon-192,icon-512,icon-maskable-512,apple-touch-icon}.png.

Run:  python3 scripts/make_icons.py
"""

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "icons"
OUT.mkdir(parents=True, exist_ok=True)

BG = (11, 15, 20, 255)  # #0B0F14 cold-boot background
TILE = (20, 28, 39, 255)  # #141C27 surface
ACCENT = (249, 140, 46, 255)  # #F98C2E accent orange
ACCENT_DIM = (249, 140, 46, 90)

SS = 4  # supersample factor for anti-aliasing


def draw_glyph(draw: ImageDraw.ImageDraw, size: int, safe: float) -> None:
    """Draw a simple P&ID-style node/line glyph inside `safe` fraction of the canvas."""
    c = size / 2
    span = size * safe / 2

    # connecting line between two nodes
    a = (c - span * 0.62, c + span * 0.62)
    b = (c + span * 0.62, c - span * 0.62)
    draw.line([a, b], fill=ACCENT, width=max(2, int(size * 0.055)))

    # hollow instrument bubble (bottom-left node)
    r = size * 0.115
    draw.ellipse([a[0] - r, a[1] - r, a[0] + r, a[1] + r], fill=TILE, outline=ACCENT, width=max(2, int(size * 0.045)))

    # filled valve/equipment node (top-right)
    r2 = size * 0.075
    draw.ellipse([b[0] - r2, b[1] - r2, b[0] + r2, b[1] + r2], fill=ACCENT)

    # halo ring around the filled node
    r3 = size * 0.135
    draw.ellipse([b[0] - r3, b[1] - r3, b[0] + r3, b[1] + r3], outline=ACCENT_DIM, width=max(2, int(size * 0.028)))


def render(size: int, *, maskable: bool, rounded: bool) -> Image.Image:
    big = size * SS
    img = Image.new("RGBA", (big, big), BG if maskable else (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    if not maskable:
        radius = int(big * 0.22) if rounded else 0
        draw.rounded_rectangle([0, 0, big - 1, big - 1], radius=radius, fill=BG, outline=(42, 54, 68, 255), width=max(2, int(big * 0.012)))
        # subtle inner tile
        inset = int(big * 0.075)
        draw.rounded_rectangle(
            [inset, inset, big - 1 - inset, big - 1 - inset],
            radius=int(big * 0.17),
            fill=TILE,
        )

    # maskable icons keep the glyph inside the 80% safe zone
    draw_glyph(draw, big, safe=0.52 if maskable else 0.76)
    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    render(192, maskable=False, rounded=True).save(OUT / "icon-192.png")
    render(512, maskable=False, rounded=True).save(OUT / "icon-512.png")
    render(512, maskable=True, rounded=False).save(OUT / "icon-maskable-512.png")
    render(180, maskable=False, rounded=True).convert("RGB").save(OUT / "apple-touch-icon.png")
    print(f"wrote icons to {OUT}")


if __name__ == "__main__":
    main()
