"""
Gera os assets PNG do app.
Saídas: icon.png, adaptive-icon.png, splash.png, favicon.png
Executar:  python assets/generate_assets.py
"""
from PIL import Image, ImageDraw, ImageFont
import os

OUT = os.path.dirname(os.path.abspath(__file__))
GREEN_LIGHT = (56, 189, 248)
GREEN_DARK = (2, 132, 199)
SS = 3  # supersampling
RESAMPLE = Image.Resampling.LANCZOS


def gradient_rounded(size, radius, c1, c2):
    """Retângulo arredondado com gradiente diagonal (feito em baixa resolução e ampliado)."""
    small = 128
    grad = Image.new("RGBA", (small, small))
    px = grad.load()
    for y in range(small):
        for x in range(small):
            t = (x + y) / (2 * small)
            px[x, y] = tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(3)) + (255,)
    grad = grad.resize((size, size), RESAMPLE)

    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, size - 1, size - 1], radius=radius, fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(grad, (0, 0), mask)
    return out


def draw_cross(draw, cx, cy, arm, thick, color=(255, 255, 255, 255)):
    draw.rounded_rectangle([cx - thick / 2, cy - arm, cx + thick / 2, cy + arm], radius=thick / 2, fill=color)
    draw.rounded_rectangle([cx - arm, cy - thick / 2, cx + arm, cy + thick / 2], radius=thick / 2, fill=color)


def draw_syringe(draw, cx, cy, s, color=(255, 255, 255, 255)):
    """Seringa estilizada: agulha, corpo, êmbolo e anel de dedo."""

    def rect(x1, y1, x2, y2, r=0):
        box = [cx + x1 * s, cy + y1 * s, cx + x2 * s, cy + y2 * s]
        if r:
            draw.rounded_rectangle(box, radius=max(1, r * s), fill=color)
        else:
            draw.rectangle(box, fill=color)

    rect(-0.62, -0.035, -0.34, 0.035, 0.03)   # agulha
    rect(-0.36, -0.13, 0.22, 0.13, 0.05)      # corpo
    rect(0.22, -0.05, 0.52, 0.05, 0.03)       # haste
    rect(0.50, -0.17, 0.60, 0.17, 0.04)       # êmbolo
    rect(0.58, -0.24, 0.66, 0.24, 0.04)       # anel
    for i, x in enumerate((-0.20, -0.06, 0.08)):
        rect(x, -0.12, x + 0.035, -0.02 + i * 0.03)  # marcas de dose


def draw_brand(d, big, transparent_bg):
    # brilho suave
    d.ellipse([big * 0.32, big * 0.18, big * 0.68, big * 0.54], fill=(255, 255, 255, 51))
    draw_cross(d, big * 0.5, big * 0.355, big * 0.105, big * 0.042)
    d.ellipse([big * 0.415, big * 0.575, big * 0.585, big * 0.745], fill=(255, 255, 255, 66))
    draw_syringe(d, big * 0.5, big * 0.66, big * 0.24)


def build_icon(size=1024, transparent_bg=False):
    big = size * SS
    base = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    if not transparent_bg:
        base = gradient_rounded(big, int(big * 0.195), GREEN_LIGHT, GREEN_DARK)

    overlay = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    draw_brand(ImageDraw.Draw(overlay), big, transparent_bg)
    return Image.alpha_composite(base, overlay).resize((size, size), RESAMPLE)


def build_splash(size=1024):
    big = size * SS
    base = Image.new("RGBA", (big, big), (0, 0, 0, 0))

    icon = build_icon(1024).resize((int(big * 0.42), int(big * 0.42)), RESAMPLE)
    x = (big - icon.width) // 2
    y = int(big * 0.28)
    base.alpha_composite(icon, (x, y))

    d = ImageDraw.Draw(base)
    try:
        font = ImageFont.truetype("arialbd.ttf", int(big * 0.085))
    except Exception:
        font = ImageFont.load_default()
    text = "Shotsy"
    bbox = d.textbbox((0, 0), text, font=font)
    d.text(((big - (bbox[2] - bbox[0])) / 2, y + icon.height + big * 0.055), text, font=font, fill=(255, 255, 255, 255))

    return base.resize((size, size), RESAMPLE)


if __name__ == "__main__":
    for name, img in {
        "icon.png": build_icon(1024, False),
        "adaptive-icon.png": build_icon(1024, True),
        "splash.png": build_splash(1024),
        "favicon.png": build_icon(64, False),
    }.items():
        img.save(os.path.join(OUT, name), "PNG", optimize=True)
        print(f"ok  {name}  {img.size[0]}x{img.size[1]}")
