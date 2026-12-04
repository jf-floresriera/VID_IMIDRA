"""Recorta una ortofoto PNOA (hoja completa) a la finca de El Encín, sin QGIS.

Uso (desde la carpeta del repositorio):
  python tools/recortar_ortofoto.py ORTOFOTO_HOJA.tif ortofotos/fuente/NOMBRE_EL_ENCIN.tif

Usa la misma extensión que el primer recorte (EPSG:25830):
  474750-475725 E, 4485780-4486520 N
"""

import sys

import rasterio
from rasterio.windows import from_bounds

EXTENSION = (474750, 4485780, 475725, 4486520)   # xmin, ymin, xmax, ymax


def main(entrada, salida):
    with rasterio.open(entrada) as src:
        if src.crs.to_epsg() != 25830:
            sys.exit(f"La ortofoto está en {src.crs}, se esperaba EPSG:25830")
        win = from_bounds(*EXTENSION, transform=src.transform).round_offsets().round_lengths()
        datos = src.read(window=win)
        perfil = src.profile.copy()
        perfil.update(driver="GTiff", width=win.width, height=win.height, transform=src.window_transform(win),
                      compress="deflate", predictor=2, tiled=True, blockxsize=256, blockysize=256)
        perfil.pop("photometric", None)
        with rasterio.open(salida, "w", **perfil) as dst:
            dst.write(datos)
    print(f"Guardado {salida}: {win.width} x {win.height} píxeles, {datos.shape[0]} bandas")


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
