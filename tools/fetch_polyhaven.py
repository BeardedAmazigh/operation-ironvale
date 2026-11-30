#!/usr/bin/env python3
"""Download the CC0 Poly Haven textures used by the mini game and shrink them for the web.

Run from the repo root:  python3 tools/fetch_polyhaven.py
Writes textures/ph/<name>_diff.jpg (1024 px) and <name>_nor.jpg (512 px, OpenGL normal map).
All textures: Poly Haven (polyhaven.com), CC0.
"""
import io, json, os, sys, urllib.request
from PIL import Image

ASSETS = [
    # terrain layers
    'leafy_grass', 'grass_ground', 'brown_mud_02', 'aerial_rocks_02', 'forest_ground_04',
    'sand_01', 'dry_ground_rocks', 'mud_cracked_dry_03', 'sandstone_cracks', 'gravelly_sand', 'dry_ground_01',
    'snow_02', 'snow_01', 'snow_03', 'rock_face_03',
    # city: cobbled streets, paved sidewalks and squares, worn concrete yards
    'cobblestone_floor_04', 'pavement_02', 'concrete_floor_worn_001',
    # props
    'rock_boulder_dry', 'cliff_side', 'white_plaster_02', 'red_brick_03', 'clay_roof_tiles_02', 'clay_plaster', 'rustic_stone_wall_02', 'wood_planks',
]
UA = {'User-Agent': 'TankIntel-OperationIronvale/1.0 (texture fetch script)'}
OUT = os.path.join('textures', 'ph')


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90) as r:
        return r.read()


def main():
    os.makedirs(OUT, exist_ok=True)
    for name in ASSETS:
        files = json.loads(get(f'https://api.polyhaven.com/files/{name}'))
        for kind, key, size, q in (('diff', 'Diffuse', 1024, 82), ('nor', 'nor_gl', 512, 88)):
            dst = os.path.join(OUT, f'{name}_{kind}.jpg')
            if os.path.exists(dst):
                continue
            url = files[key]['1k']['jpg']['url']
            im = Image.open(io.BytesIO(get(url))).convert('RGB')
            if im.size[0] != size:
                im = im.resize((size, size), Image.LANCZOS)
            im.save(dst, quality=q, optimize=True, progressive=True)
            print(f'{dst}  {os.path.getsize(dst) // 1024} KB')


if __name__ == '__main__':
    sys.exit(main())
