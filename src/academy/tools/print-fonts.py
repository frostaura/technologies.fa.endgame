"""
Writes the static print faces (src/theme/print-fonts/*.woff) from the variable fonts the site uses.

Chromium's PDF writer cannot embed a variable font: it draws every glyph of one as a Type 3 picture,
and a PDF reader then reads the text back in fragments ("Talk t / o a projec / t"), so search, copy
and screen readers get broken words. The print version is therefore set in static instances of the
same faces at the weights it uses, which Chromium embeds as real fonts with their text.

Run once when the fonts' versions change (fontTools 4.x; no brotli module is needed: the woff2
sources are unpacked with Node's own brotli):

    python3 tools/print-fonts.py
"""

import io
import subprocess
import sys
import types
from pathlib import Path

here = Path(__file__).resolve().parent
root = here.parent
fonts = root / "node_modules" / "@fontsource-variable"
out = root / "src" / "theme" / "print-fonts"

# fontTools reads woff2 through a `brotli` module; Node's zlib has brotli built in.
shim = types.ModuleType("brotli")
shim.decompress = lambda data: subprocess.run(
    ["node", "-e", "process.stdout.write(require('node:zlib').brotliDecompressSync(require('node:fs').readFileSync(0)))"],
    input=data, capture_output=True, check=True).stdout
sys.modules["brotli"] = shim

from fontTools.ttLib import TTFont  # noqa: E402
from fontTools.varLib import instancer  # noqa: E402

WEIGHT = {400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold"}

FACES = [
    ("inter", "Inter", "inter/files/inter-latin-wght-normal.woff2", [400, 500, 600, 700]),
    ("inter-italic", "Inter", "inter/files/inter-latin-wght-italic.woff2", [400, 600]),
    ("space-grotesk", "SpaceGrotesk", "space-grotesk/files/space-grotesk-latin-wght-normal.woff2", [500, 600, 700]),
]

out.mkdir(parents=True, exist_ok=True)
for name, family, src, weights in FACES:
    for w in weights:
        font = TTFont(fonts / src)
        static = instancer.instantiateVariableFont(font, {"wght": w}, updateFontNames=False)
        # The instance's own name, so a PDF's font list says what it embeds ("Inter-SemiBold").
        style = WEIGHT[w] + ("Italic" if "italic" in name else "")
        static["name"].setName(f"{family}-{style}".replace("RegularItalic", "Italic"), 6, 3, 1, 0x409)
        static.flavor = "woff"
        target = out / f"{name}-{w}.woff"
        buf = io.BytesIO()
        static.save(buf)
        target.write_bytes(buf.getvalue())
        print(f"{target.relative_to(root)}: {len(buf.getvalue()) // 1024} kB")
