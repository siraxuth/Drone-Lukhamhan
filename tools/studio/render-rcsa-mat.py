"""Align the original printed RCSA mat to the measured Studio layout."""
import json
from pathlib import Path
import subprocess
from PIL import Image, ImageFilter

root = Path(__file__).resolve().parents[2]
layout = json.loads(subprocess.check_output([
    "bun", "-e", "import {rcsa2027} from './src/field/rcsa-2027'; console.log(JSON.stringify(rcsa2027))",
], cwd=root, text=True))
artwork = Image.open(root / "public/field/duel.png").convert("RGB")
size = 4096
width, height = artwork.size
field = layout["field"]
border = layout["mission"] / 2
spacing = layout["laneSpacing"]
team = layout["teamX"]

def x(world):
    return round(size * (0.5 + world / field))

def y(world):
    return x(-world)

# Align the original printed station centres and white border. The original
# badges, orange tracks, centre logo and prints remain part of this texture.
columns = [
    (0, 0), (76, x(-border)), (160, x(-team - spacing)), (280, x(-team)),
    (400, x(-team + spacing)), (480, x(0)), (560, x(team - spacing)),
    (680, x(team)), (800, x(team + spacing)), (884, x(border)), (960, size),
]
rows = [(0, 0), (76, y(border))] + [
    (old, y(layout["rows"][role]))
    for old, role in [(160, "takeoff"), (260, "arch"), (360, "checkpoint"),
                      (480, "circle"), (640, "reload"), (800, "target")]
] + [(884, y(-border)), (960, size)]

# One continuous resample along each axis keeps neighbouring cells seamless.
def resample_x(image, stops, axis_size):
    result = Image.new("RGB", (size, image.height))
    for (a, start), (b, end) in zip(stops, stops[1:]):
        box = (a / 960 * axis_size, 0, b / 960 * axis_size, image.height)
        strip = image.resize((end - start, image.height), Image.Resampling.LANCZOS, box=box)
        result.paste(strip, (start, 0))
    return result

mat = resample_x(artwork, columns, width).transpose(Image.Transpose.TRANSPOSE)
mat = resample_x(mat, rows, height).transpose(Image.Transpose.TRANSPOSE)
mat = mat.filter(ImageFilter.UnsharpMask(radius=2, percent=130, threshold=3))
mat.save(root / "public/field/duel-2027.webp", quality=94, method=6)
