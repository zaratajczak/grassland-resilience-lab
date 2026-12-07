"""Make the 2024 canopy-height display at native ground resolution with a 0–5 m viridis scale.

Requires Python with GDAL, NumPy and Pillow. Run from any directory:
  python3 scripts/prepare_lidar_2024_native.py /path/to/neon_2024_lidar_canht.tif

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
parser.add_argument("source_2024", type=Path)
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
output = root / "map/lidar"
output.mkdir(exist_ok=True)
data = json.loads((root / "map/data.js").read_text().split("=", 1)[1].strip().rstrip(";"))
(south, west), (north, east) = data["bounds"]

# Retain the map extent while keeping display pixels no coarser than 1 m
# on the ground. Web Mercator metres are enlarged at this latitude.
def mercator(lon, lat):
    return (6378137 * math.radians(lon),
            6378137 * math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)))

xmin, ymin = mercator(west, south)
xmax, ymax = mercator(east, north)
ground_pixel_m = 1.0
mercator_pixel_m = ground_pixel_m / math.cos(math.radians(south))
width = math.ceil((xmax - xmin) / mercator_pixel_m)
height = math.ceil((ymax - ymin) / mercator_pixel_m)

# Use dark purple for short vegetation and bright yellow for tall vegetation.
# Values above 5 m retain their source values but share the upper display color.
stops = np.linspace(0, 5, 256).tolist()
colors = json.loads((output / "viridis-colors.json").read_text())
rgb = np.array([[int(c[i:i + 2], 16) for i in (1, 3, 5)] for c in colors])
metadata = {"bounds": data["bounds"], "width": width, "height": height,
            "display_crs": "EPSG:3857", "resampling": "nearest-neighbor", "target_ground_pixel_m": ground_pixel_m,
            "display_encoding": "WebP, lossless",
            "height_units": "m", "color_stops_m": stops, "colors": colors,
            "sources": []}

for year, path in [(2024, args.source_2024)]:
    source = gdal.Open(str(path))
    # Reprojection changes the grid alignment. Nearest-neighbor selects an
    # original cell value without blending neighboring canopy heights.
    warped = gdal.Warp("", source, format="MEM", dstSRS="EPSG:3857",
                       outputBounds=(xmin, ymin, xmax, ymax), width=width,
                       height=height, resampleAlg="near", srcNodata="nan",
                       dstNodata=-9999, outputType=gdal.GDT_Float32, errorThreshold=0)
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
    display = np.where(valid, np.clip(values, 0, 5), 0)
    rgba = np.empty((height, width, 4), dtype=np.uint8)
    for channel in range(3):
        rgba[:, :, channel] = np.interp(display, stops, rgb[:, channel]).round().astype(np.uint8)
    rgba[:, :, 3] = valid.astype(np.uint8) * 255
    # Lossless encoding preserves mapped colors exactly. Colors still encode
    # the capped display scale, not the full numeric height measurements.
    target = output / f"chm-{year}-native.webp"
    Image.fromarray(rgba, "RGBA").save(target, format="WEBP", lossless=True, method=4, exact=True)
    # Independently map display-cell centers back to the source grid and check
    # that GDAL selected original heights, including values close to boundaries.
    from osgeo import osr
    display_crs = osr.SpatialReference(); display_crs.ImportFromEPSG(3857)
    source_crs = osr.SpatialReference(); source_crs.ImportFromWkt(source.GetProjection())
    for crs in (display_crs, source_crs):
        crs.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
    inverse = osr.CoordinateTransformation(display_crs, source_crs)
    rng = np.random.default_rng(20261207)
    rows = rng.integers(0, height, 10000)
    cols = rng.integers(0, width, 10000)
    points = inverse.TransformPoints(list(zip(
        xmin + (cols + 0.5) * (xmax - xmin) / width,
        ymax - (rows + 0.5) * (ymax - ymin) / height)))
    source_transform = source.GetGeoTransform()
    matched = checked = 0
    for row, col, (x, y, _) in zip(rows, cols, points):
        sx = math.floor((x - source_transform[0]) / source_transform[1])
        sy = math.floor((y - source_transform[3]) / source_transform[5])
        if valid[row, col] and 0 <= sx < source.RasterXSize and 0 <= sy < source.RasterYSize:
            original = source.ReadAsArray(sx, sy, 1, 1)[0, 0]
            checked += 1
            matched += int(values[row, col] == original)
    assert matched == checked and checked > 8000, (matched, checked)
    decoded = np.asarray(Image.open(target).convert("RGBA"))
    assert np.array_equal(decoded[valid], rgba[valid]), "Lossless colors changed"
    metadata["verification"] = {"source_cell_samples_checked": checked,
                                "source_cell_samples_matched": matched,
                                "opaque_colors_lossless": True}
    print(f"Verified {matched}/{checked} sampled source values and all opaque colors", flush=True)
    del decoded
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(8 * 1024 * 1024), b""):
            digest.update(block)
    metadata["sources"].append({
        "year": year, "filename": path.name, "bytes": path.stat().st_size,
        "sha256": digest.hexdigest(), "source_size": [source.RasterXSize, source.RasterYSize],
        "source_geotransform": source.GetGeoTransform(), "source_crs_wkt": source.GetProjection(),
        "display_file": f"chm-{year}-native.webp", "display_bytes": target.stat().st_size,
        "display_valid_percent": round(float(valid.mean() * 100), 3),
        "unverified_zero_tiles_utm14n": excluded_tiles,
        "display_height_quantiles_m": np.quantile(values[valid], [0, .5, .95, .99, 1]).tolist()
    })
    print(f"{year}: {width} x {height}; {target.stat().st_size / 1e6:.2f} MB; {valid.mean():.1%} valid coverage")
    source = warped = None

(output / "processing-2024-native.json").write_text(json.dumps(metadata, indent=2) + "\n")
