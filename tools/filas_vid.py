"""Detecta las filas de vid en una ortofoto y propone posiciones sobre ellas.

Para cada bloque de viña de data/bloques_vid.geojson:
  1. Calcula la orientación dominante de las filas (tensor de estructura).
  2. Localiza cada fila con el perfil de vegetación perpendicular a ellas
     (las cepas son más oscuras que el suelo).
  3. Recorre cada fila cada 0,5 m y se queda con los puntos con vegetación.

Salida: data/filas_detectadas.json con los puntos candidatos de cada parcela,
en orden de bloque, fila y posición. tools/preparar_datos.py reparte sobre
ellos las accesiones que aún no tienen posición real.

Uso:
  python tools/filas_vid.py ortofotos/fuente/PNOA_MA_OF_ETRS89_HU30_h25_0535_4_EL_ENCIN.tif

Requiere: rasterio, numpy, scipy, scikit-image, pyproj
"""

import json
import os
import sys

import numpy as np
import rasterio
from pyproj import Transformer
from scipy import ndimage as ndi
from scipy.signal import find_peaks
from skimage.draw import polygon as dibujar_poligono

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PASO_M = 0.5          # muestreo a lo largo de la fila
PERCENTIL_VEG = 40    # puntos con vegetación por encima de este percentil del bloque


def orientacion(lum, mascara):
    g = ndi.gaussian_filter(lum, 1.0)
    gx, gy = ndi.sobel(g, 1), ndi.sobel(g, 0)
    jxx, jyy, jxy = (gx * gx)[mascara].sum(), (gy * gy)[mascara].sum(), (gx * gy)[mascara].sum()
    return 0.5 * np.arctan2(2 * jxy, jxx - jyy) + np.pi / 2


def main(ruta_tif):
    bloques = json.load(open(os.path.join(RAIZ, "data", "bloques_vid.geojson"), encoding="utf-8"))
    ds = rasterio.open(ruta_tif)
    if ds.crs.to_epsg() != 25830:
        sys.exit("La ortofoto debe estar en ETRS89 / UTM 30N (EPSG:25830)")
    a = ds.read().astype(float)
    lum = a[:3].mean(axis=0)
    res = ds.res[0]
    a_wgs = Transformer.from_crs(25830, 4326, always_xy=True)
    salida, resumen = {}, []

    for f in bloques["features"]:
        pid, nombre = f["properties"]["parcela"], f["properties"]["bloque"]
        filas_px = [ds.index(x, y) for x, y in f["properties"]["utm"]]
        m = np.zeros(lum.shape, bool)
        rr, cc = dibujar_poligono([p[0] for p in filas_px], [p[1] for p in filas_px], lum.shape)
        m[rr, cc] = True

        ang = orientacion(lum, m)
        rows, cols = np.nonzero(m)
        r0, c0 = rows.mean(), cols.mean()
        ux, uy = np.cos(ang), np.sin(ang)
        vx, vy = -uy, ux
        u = (cols - c0) * ux + (rows - r0) * uy
        v = (cols - c0) * vx + (rows - r0) * vy
        L = lum[rows, cols]
        veg = (np.percentile(L, 70) - L).clip(0)

        vb = np.round(v).astype(int)
        vmin = vb.min()
        perfil = np.bincount(vb - vmin, weights=veg) / np.maximum(np.bincount(vb - vmin), 1)
        perfil = ndi.gaussian_filter1d(perfil, 1.5)
        picos, _ = find_peaks(perfil, distance=max(3, int(1.75 / res)), prominence=perfil.std() * 0.3)

        vegimg = np.zeros(lum.shape)
        vegimg[rows, cols] = veg
        vegimg = ndi.gaussian_filter(vegimg, 2)

        pts = []
        paso = PASO_M / res
        for p in picos:
            vv = p + vmin
            sel = np.abs(v - vv) < 1.0
            if sel.sum() < 10:
                continue
            us = np.sort(u[sel])
            for uu in np.arange(us[0] + 4, us[-1] - 4, paso):
                c, r = c0 + uu * ux + vv * vx, r0 + uu * uy + vv * vy
                ri, ci = int(round(r)), int(round(c))
                if 0 <= ri < lum.shape[0] and 0 <= ci < lum.shape[1] and m[ri, ci]:
                    pts.append((r, c, vegimg[ri, ci]))
        pts = np.array(pts)
        pts = pts[pts[:, 2] > np.percentile(pts[:, 2], PERCENTIL_VEG)]
        for r, c, _ in pts:
            x, y = ds.xy(r, c)
            lon, lat = a_wgs.transform(x, y)
            salida.setdefault(pid, []).append([round(lat, 7), round(lon, 7)])
        sep = float(np.median(np.diff(picos)) * res) if len(picos) > 2 else None
        resumen.append({"bloque": nombre, "filas": int(len(picos)), "orientacion_grados": round(float(np.degrees(ang) % 180), 1),
                        "separacion_filas_m": round(sep, 2) if sep else None, "puntos_con_vid": int(len(pts))})
        print(resumen[-1])

    destino = os.path.join(RAIZ, "data", "filas_detectadas.json")
    with open(destino, "w", encoding="utf-8") as fh:
        json.dump({"fuente": os.path.basename(ruta_tif), "bloques": resumen, "puntos": salida}, fh, separators=(",", ":"))
    print("Guardado", destino)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    main(sys.argv[1])
