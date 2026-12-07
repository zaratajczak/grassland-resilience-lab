# Konza canopy-height comparison

The viewer uses the owner's existing NEON CHM mosaics, not a fresh NEON API download:

- `neon_2020_lidar_canht.tif`
- `neon_2024_lidar_canht.tif`

Both were retrieved from the `neon_lidar_canopy_heights` subfolder of the shared Konza data folder on December 2, 2026. Direct source links are in `data.qmd`. The originals remain outside this repository and can be downloaded from those links.

## Reproduction

Run `scripts/prepare_lidar.py` with the two original GeoTIFF paths. It requires GDAL's Python bindings, NumPy and Pillow. `processing.json` records original file hashes, source geometry, display geometry, color stops and display statistics. The source rasters both declare WGS 84 / UTM zone 14N (EPSG:32614) and 1 m pixels. No acquisition-day or release-version information is embedded in their inspected metadata, so the viewer identifies the years from the supplied filenames without assigning a release DOI.

The script crops both years to the existing land-cover map extent, uses the same Web Mercator grid, and applies bilinear resampling to the continuous height values. Height is in metres. Missing and negative cells become transparent; zero is a valid height. Values above 20 m use the upper legend color. Display images use WebP at quality 90; they are compressed color renderings, not quantitative raster downloads.

The shared coordinate system and display grid support visual comparison. They do not establish equal acquisition conditions or processing methods. No difference raster or ecological-change estimate is generated. Users should consult the original rasters and NEON documentation for analysis.

For a portable meeting preview, first render `data.qmd`, then run `python3 scripts/export_data_preview.py /path/to/Konza_Data_Preview.html` (requires lxml). The resulting single HTML file embeds both map viewers and works offline; original-data downloads and links to other website pages still require internet access.

The 2024 mosaic includes complete 1 km blocks containing only zero values along its eastern edge. Four intersect the watershed geometry: their upper-left UTM 14N coordinates are (712000, 4335000), (712000, 4334000), (712000, 4333000), and (712000, 4332000). The script scans whole 1 km blocks and conservatively omits all-zero blocks as **unverified coverage**, not asserted to be confirmed nodata. All excluded blocks, including those outside the displayed extent, are recorded in `processing.json`. Zero-height pixels outside these blocks remain valid. This display decision is disclosed beside the viewer; it does not modify the downloadable source TIFF.

## Main map: native-resolution 2024 layer (December 2026)

The main map uses `chm-2024-native-north.webp` and `chm-2024-native-south.webp`, separately from the retained, paused two-year comparison images. Reproduce it with `scripts/prepare_lidar_2024_native.py` and the original 2024 TIFF, followed by `python3 scripts/split_native_canopy.py`. The split is at the center image row and changes no pixel values. The native layer uses approximately 1 m ground pixels, exact-coordinate nearest-neighbor reprojection, lossless WebP encoding, and pixelated browser enlargement. No neighboring height values are averaged. Reprojection changes grid alignment; this is not the original UTM grid.

The 256-color viridis table is in `viridis-colors.json`. Heights are mapped from 0 to 5 m; 5 m and taller share bright yellow. Source values are unchanged. The earlier unverified all-zero tile mask is retained. `processing-2024-native.json` records provenance, scale, dimensions, and validation: 9,300 sampled values matched the original TIFF cells, and all visible pixel colors survived encoding exactly.

Land cover and its texture are linked, land-cover transparency is fixed at 30%, and boundaries remain visible. LiDAR and NAIP start off. The LiDAR image is loaded when selected.
