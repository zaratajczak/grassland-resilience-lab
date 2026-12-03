"""Make the two canopy-height display images from the supplied CHM GeoTIFFs.

Requires Python with GDAL, NumPy and Pillow. Run from any directory:
  python3 scripts/prepare_lidar.py /path/to/neon_2020_lidar_canht.tif /path/to/neon_2024_lidar_canht.tif

The original georeferenced rasters stay outside the website repository. These
images are for viewing; they are not a height-change analysis or new CHMs.
"""
import argparse
import hashlib
import json
import math
from pathlib import Path

import numpy as np
from osgeo import gdal
from PIL import Image

gdal.UseExceptions()
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("source_2020", type=Path)
parser.add_argument("source_2024", type=Path)
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
output = root / "map/lidar"
output.mkdir(exist_ok=True)
data = json.loads((root / "map/data.js").read_text().split("=", 1)[1].strip().rstrip(";"))
(south, west), (north, east) = data["bounds"]

# Both years use exactly the same Web Mercator extent and output dimensions.
def mercator(lon, lat):
    return (6378137 * math.radians(lon),
            6378137 * math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)))

xmin, ymin = mercator(west, south)
xmax, ymax = mercator(east, north)
width = 3600
height = round(width * (ymax - ymin) / (xmax - xmin))

# The same continuous color scale applies to both years. Values above 20 m
# retain their source values but share the upper display color (20+ m).
stops = [0, 1, 3, 6, 10, 20]
colors = ["#f1efda", "#d8e7b6", "#94c996", "#368d88", "#244e70", "#322347"]
rgb = np.array([[int(c[i:i + 2], 16) for i in (1, 3, 5)] for c in colors])
metadata = {"bounds": data["bounds"], "width": width, "height": height,
            "display_crs": "EPSG:3857", "resampling": "bilinear",
            "display_encoding": "WebP, quality 90",
            "height_units": "m", "color_stops_m": stops, "colors": colors,
            "sources": []}

for year, path in [(2020, args.source_2020), (2024, args.source_2024)]:
    source = gdal.Open(str(path))
    # The supplied 2020 mosaic has NaN cells without a declared nodata value.
    # Preserve missing coverage as transparent; zero height remains valid.
    warped = gdal.Warp("", source, format="MEM", dstSRS="EPSG:3857",
                       outputBounds=(xmin, ymin, xmax, ymax), width=width,
                       height=height, resampleAlg="bilinear", srcNodata="nan",
                       dstNodata=-9999, outputType=gdal.GDT_Float32)
    values = warped.ReadAsArray()
    valid = np.isfinite(values) & (values >= 0)
    excluded_tiles = []
    if year == 2024:
        # Complete 1 km blocks at the eastern edge contain only zeros.
        # Their coverage is unverified. Omit all-zero blocks from this display,
        # rather than presenting them as evidence of vegetation loss. Keep
        # zero-height pixels everywhere else; never change the original TIFF.
        transform = source.GetGeoTransform()
        tile_columns = math.ceil(source.RasterXSize / 1000)
        tile_rows = math.ceil(source.RasterYSize / 1000)
        coverage = np.ones((tile_rows, tile_columns), dtype=np.uint8)
        for tile_row in range(source.RasterYSize // 1000):
            for tile_col in range(source.RasterXSize // 1000):
                block = source.ReadAsArray(tile_col * 1000, tile_row * 1000, 1000, 1000)
                if np.all(block == 0):
                    coverage[tile_row, tile_col] = 0
                    excluded_tiles.append({"west": transform[0] + tile_col * 1000,
                                           "north": transform[3] - tile_row * 1000,
                                           "size_m": 1000})
        mask = gdal.GetDriverByName("MEM").Create("", tile_columns, tile_rows, 1, gdal.GDT_Byte)
        mask.SetProjection(source.GetProjection())
        mask.SetGeoTransform((transform[0], 1000, 0, transform[3], 0, -1000))
        mask.GetRasterBand(1).WriteArray(coverage)
        display_mask = gdal.Warp("", mask, format="MEM", dstSRS="EPSG:3857",
                                 outputBounds=(xmin, ymin, xmax, ymax), width=width,
                                 height=height, resampleAlg="near", dstNodata=0)
        valid &= display_mask.ReadAsArray() == 1
    display = np.where(valid, np.clip(values, 0, 20), 0)
    rgba = np.empty((height, width, 4), dtype=np.uint8)
    for channel in range(3):
        rgba[:, :, channel] = np.interp(display, stops, rgb[:, channel]).round().astype(np.uint8)
    rgba[:, :, 3] = valid.astype(np.uint8) * 255
    # A compressed color image keeps browser downloads small. Pixel colors are
    # a visual guide, not a substitute for the numeric GeoTIFF height values.
    target = output / f"chm-{year}.webp"
    Image.fromarray(rgba, "RGBA").save(target, format="WEBP", quality=90, method=6)
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(8 * 1024 * 1024), b""):
            digest.update(block)
    metadata["sources"].append({
        "year": year, "filename": path.name, "bytes": path.stat().st_size,
        "sha256": digest.hexdigest(), "source_size": [source.RasterXSize, source.RasterYSize],
        "source_geotransform": source.GetGeoTransform(), "source_crs_wkt": source.GetProjection(),
        "display_file": f"chm-{year}.webp", "display_bytes": target.stat().st_size,
        "display_valid_percent": round(float(valid.mean() * 100), 3),
        "unverified_zero_tiles_utm14n": excluded_tiles,
        "display_height_quantiles_m": np.quantile(values[valid], [0, .5, .95, .99, 1]).tolist()
    })
    print(f"{year}: {width} x {height}; {target.stat().st_size / 1e6:.2f} MB; {valid.mean():.1%} valid coverage")
    source = warped = None

(output / "processing.json").write_text(json.dumps(metadata, indent=2) + "\n")
