"""Export the rendered Data page as one portable HTML file for review or a demo.

Run `quarto render data.qmd` first, then:
  python3 scripts/export_data_preview.py /path/to/Konza_Data_Preview.html

Requires lxml. Map images, geometry, styles and scripts are embedded so map
interaction works offline. Links to other website pages and source downloads
still require an internet connection. This does not publish the website.
"""
import argparse
import base64
import json
import mimetypes
import re
from pathlib import Path

from lxml import html

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("output", type=Path)
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
document = html.fromstring((root / "_site/data.html").read_text())
head = document.find("head")
body = document.find("body")


def embedded(path):
    mime = mimetypes.guess_type(str(path))[0] or "application/octet-stream"
    return "data:" + mime + ";base64," + base64.b64encode(path.read_bytes()).decode()


# Use the same styles and map code as the website; the preview adds no new map.
for element in document.xpath('//script | //link[@rel="stylesheet"]'):
    element.getparent().remove(element)
for name in ("styles.css", "map/vendor/leaflet.css", "map/map.css"):
    style = html.Element("style")
    style.text = (root / name).read_text()
    head.append(style)

for link in document.xpath('//a[@href]'):
    href = link.get("href")
    if href == "data.html":
        link.set("href", "#konza-map")
        link.set("aria-current", "page")
    elif re.match(r"^[\w-]+\.html$", href):
        link.set("href", "https://resil-lab.com/" + href)
        link.set("target", "_blank")
        link.set("rel", "noopener noreferrer")

assets = {key: embedded(root / path) for key, path in {
    "landcover": "map/landcover.png", "hillshade": "map/hillshade.webp",
    "aerial": "map/naip-2023.webp", "canopyNorth": "map/lidar/chm-2024-native-north.webp",
    "canopySouth": "map/lidar/chm-2024-native-south.webp"}.items()}
code = "\n".join((root / name).read_text() for name in ("gallery.js", "map/vendor/leaflet.js", "map/data.js"))
code += "\nwindow.KONZA_ASSETS = " + json.dumps(assets) + ";\n"
code += (root / "map/map.js").read_text()
script = html.Element("script")
script.text = code.replace("</script", "<\\/script")
body.append(script)
document.find("head/title").text = "Private 2024 LiDAR Map Preview | Grassland Resilience Lab"
args.output.parent.mkdir(parents=True, exist_ok=True)
args.output.write_text("<!DOCTYPE html>\n" + html.tostring(document, encoding="unicode", method="html"), encoding="utf-8")
print(f"Created {args.output.name}: {args.output.stat().st_size / 1e6:.1f} MB")
