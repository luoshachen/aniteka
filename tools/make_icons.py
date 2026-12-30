"""Рисует значки приложения для экрана «Домой»."""
from pathlib import Path
from PIL import Image, ImageDraw
import math
S = 2048
img = Image.new("RGB", (S, S), "#17141f")
grad = Image.new("RGB", (S, S))
px = ImageDraw.Draw(grad)
a, b = (183, 156, 240), (107, 118, 201)
for y in range(S):
    t = y / S
    px.line([(0, y), (S, y)], fill=tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3)))
mask = Image.new("L", (S, S), 0)
d = ImageDraw.Draw(mask)
l, r, top, bot = 604, 1444, 420, 1640
d.rounded_rectangle([l, top, r, bot], 150, fill=255)
d.rectangle([l, 1300, r, bot], fill=255)
d.polygon([(l, bot + 2), (S // 2, 1370), (r, bot + 2)], fill=0)
cx, cy, R, q = S // 2, 860, 270, 118
d.polygon([(cx + (R if i % 2 == 0 else q) * math.sin(i * math.pi / 5), cy - (R if i % 2 == 0 else q) * math.cos(i * math.pi / 5)) for i in range(10)], fill=0)
img.paste(grad, (0, 0), mask)
out = Path(__file__).resolve().parent.parent / "app" / "icons"
for n in (180, 192, 512):
    img.resize((n, n), Image.LANCZOS).save(out / f"icon-{n}.png", optimize=True)
