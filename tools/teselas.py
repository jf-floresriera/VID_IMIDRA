"""Genera teselas XYZ (WebP con transparencia) de una ortofoto para el visor.

Uso:
  python tools/teselas.py ORTOFOTO.tif teselas/NOMBRE [zoom_min] [zoom_max]

Por defecto genera los zoom 15 a 19 (a 25 cm/píxel, el 19 ya es la resolución
nativa; el visor amplía a partir de ahí). Requiere: rasterio, numpy, pillow.
"""

import math
import os
import sys

import numpy as np
import rasterio
from PIL import Image
from rasterio.enums import Resampling
from rasterio.transform import from_bounds
from rasterio.warp import reproject, transform_bounds

R = 6378137.0


def tesela_a_merc(x, y, z):
    n = 2 ** z
    tam = 2 * math.pi * R / n
    xmin = -math.pi * R + x * tam
    ymax = math.pi * R - y * tam
    return xmin, ymax - tam, xmin + tam, ymax


def merc_a_tesela(mx, my, z):
    n = 2 ** z
    tam = 2 * math.pi * R / n
    return int((mx + math.pi * R) // tam), int((math.pi * R - my) // tam)


def main(entrada, salida, zmin=15, zmax=19):
    total = 0
    with rasterio.open(entrada) as src:
        b = transform_bounds(src.crs, "EPSG:3857", *src.bounds)
        datos = src.read([1, 2, 3])
        alfa_src = src.read(4) if src.count >= 4 else None     # transparencia propia (capas coloreadas)
        for z in range(zmin, zmax + 1):
            x0, y0 = merc_a_tesela(b[0], b[3], z)
            x1, y1 = merc_a_tesela(b[2], b[1], z)
            for x in range(x0, x1 + 1):
                for y in range(y0, y1 + 1):
                    destino = np.zeros((3, 256, 256), np.uint8)
                    alfa = np.zeros((1, 256, 256), np.uint8)
                    t = from_bounds(*tesela_a_merc(x, y, z), 256, 256)
                    reproject(datos, destino, src_transform=src.transform, src_crs=src.crs, dst_transform=t,
                              dst_crs="EPSG:3857", resampling=Resampling.bilinear)
                    reproject(alfa_src[None] if alfa_src is not None else np.full((1,) + datos.shape[1:], 255, np.uint8), alfa, src_transform=src.transform,
                              src_crs=src.crs, dst_transform=t, dst_crs="EPSG:3857", resampling=Resampling.nearest)
                    if alfa.max() == 0:
                        continue
                    img = Image.fromarray(np.moveaxis(np.concatenate([destino, alfa]), 0, -1), "RGBA")
                    ruta = os.path.join(salida, str(z), str(x))
                    os.makedirs(ruta, exist_ok=True)
                    img.save(os.path.join(ruta, f"{y}.webp"), "WEBP", quality=82, method=6)
                    total += 1
            print(f"zoom {z}: hecho")
    print(f"{total} teselas en {salida}")


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    a = sys.argv
    main(a[1], a[2], int(a[3]) if len(a) > 3 else 15, int(a[4]) if len(a) > 4 else 19)
