"""Split the lossless display into two pieces without changing any pixel colors."""
import json
from pathlib import Path
import numpy as np
from PIL import Image
root = Path(__file__).resolve().parents[1]
folder = root / 'map/lidar'
original = Image.open(folder / 'chm-2024-native.webp').convert('RGBA')
width, height = original.size
assert height % 2 == 0
names = []
for name, top, bottom in [('north', 0, height//2), ('south', height//2, height)]:
    target = folder / f'chm-2024-native-{name}.webp'
    piece = original.crop((0, top, width, bottom))
    piece.save(target, 'WEBP', lossless=True, method=4, exact=True)
    assert np.array_equal(np.asarray(piece), np.asarray(Image.open(target).convert('RGBA')))
    names.append(target.name)
    print(f'{target.name}: {target.stat().st_size} bytes; exact pixels verified', flush=True)
metadata_path = folder / 'processing-2024-native.json'
metadata = json.loads(metadata_path.read_text())
metadata['sources'][0]['display_files'] = names
metadata['sources'][0].pop('display_file', None)
metadata['sources'][0]['display_bytes'] = sum((folder / n).stat().st_size for n in names)
metadata['split_rows'] = height//2
metadata['verification']['split_pixels_identical'] = True
metadata_path.write_text(json.dumps(metadata, indent=2)+'\n')
