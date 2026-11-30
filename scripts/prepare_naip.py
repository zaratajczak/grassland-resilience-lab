"""Prepare the 2023 NAIP display image. Requires GDAL command-line tools.

Run: python3 scripts/prepare_naip.py /path/to/kpbs_naip_tiles_2023_mosaic.tif
The full source stays outside the website repository.
"""
import argparse
import json
import subprocess
import tempfile
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("source", type=Path)
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
data = json.loads((root / "map/data.js").read_text().split("=", 1)[1].strip().rstrip(";"))
(south, west), (north, east) = data["bounds"]
# Leaflet uses Web Mercator: warp before creating its rectangular image overlay.
# Bilinear resampling is appropriate for continuous RGB imagery, not categorical cover.
with tempfile.TemporaryDirectory() as temporary:
    crop = str(Path(temporary) / "crop.tif")
    subprocess.run([
        "gdalwarp", "-overwrite", "-t_srs", "EPSG:3857",
        "-te_srs", "EPSG:4326", "-te", str(west), str(south), str(east), str(north),
        "-ts", "3600", "0", "-r", "bilinear", "-co", "COMPRESS=LZW",
        str(args.source), crop
    ], check=True)
    subprocess.run([
        "gdal_translate", "-of", "WEBP", "-co", "QUALITY=85",
        crop, str(root / "map/naip-2023.webp")
    ], check=True)
