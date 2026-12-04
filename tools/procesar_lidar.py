"""Convierte los LiDAR PNOA (.laz) en rasters de índices y métricas para el visor.

Se ejecuta en tu ordenador con los ficheros completos (todo el contexto de la
finca) y solo se suben a la nube los resultados, que pesan poco.

Uso (desde la carpeta del repositorio):
  pip install "laspy[lazrs]" rasterio scipy
  python tools/procesar_lidar.py CARPETA_CON_LOS_LAZ [carpeta_salida] [resolucion_m]

Ejemplo en Windows:
  python tools\\procesar_lidar.py C:\\Users\\bioco\\Downloads lidar\\productos 0.5

Genera en la carpeta de salida (GeoTIFF, ETRS89 / UTM 30N, comprimidos):
  mdt.tif                Modelo digital del terreno (m)         float32
  mds.tif                Modelo digital de superficie (m)       float32
  altura_vegetacion.tif  Altura sobre el suelo, MDS - MDT (cm)  int16
  ndvi.tif               NDVI x 1000 a partir de la banda NIR   int16
  densidad.tif           Puntos por celda                       uint16
  resumen.txt            Ficheros, puntos, extensión y bandas usadas
"""

import glob
import os
import sys
from datetime import datetime

import laspy
import numpy as np
import rasterio
from rasterio.transform import from_origin
from scipy import ndimage as ndi

RUIDO = {7, 18}     # clases LAS de ruido
SUELO = 2


def listar(carpeta):
    f = sorted(x for x in glob.glob(os.path.join(carpeta, "*"))
               if os.path.basename(x).upper().startswith("PNOA") and x.lower().endswith((".laz", ".las")))
    if not f:
        sys.exit(f"No hay ficheros PNOA*.laz en {carpeta}")
    return f


def main(carpeta, salida, res):
    ficheros = listar(carpeta)
    mins, maxs, crs = [], [], None
    for f in ficheros:
        with laspy.open(f) as l:
            mins.append(l.header.mins[:2]); maxs.append(l.header.maxs[:2])
            crs = crs or l.header.parse_crs()
            dims = set(l.header.point_format.dimension_names)
    xmin, ymin = np.floor(np.min(mins, axis=0) / res) * res
    xmax, ymax = np.ceil(np.max(maxs, axis=0) / res) * res
    ancho, alto = int(round((xmax - xmin) / res)), int(round((ymax - ymin) / res))
    print(f"Extensión {xmin:.0f}-{xmax:.0f} E, {ymin:.0f}-{ymax:.0f} N · rejilla {ancho} x {alto} celdas de {res} m")
    tiene_nir = "nir" in dims
    if not tiene_nir:
        print("AVISO: los ficheros no tienen banda NIR; no se calculará NDVI")

    mds = np.full(alto * ancho, -np.inf, np.float32)
    mdt = np.full(alto * ancho, np.inf, np.float32)
    zmin_todo = np.full(alto * ancho, np.inf, np.float32)
    n_pts = np.zeros(alto * ancho, np.uint32)
    ndvi_suma = np.zeros(alto * ancho, np.float64)
    ndvi_n = np.zeros(alto * ancho, np.uint32)
    total, por_clase = 0, {}

    for f in ficheros:
        with laspy.open(f) as l:
            for t in l.chunk_iterator(3_000_000):
                x, y, z = np.asarray(t.x), np.asarray(t.y), np.asarray(t.z, np.float32)
                cl = np.asarray(t.classification)
                ok = ~np.isin(cl, list(RUIDO))
                x, y, z, cl = x[ok], y[ok], z[ok], cl[ok]
                c = np.clip(((x - xmin) / res).astype(np.int64), 0, ancho - 1)
                r = np.clip(((ymax - y) / res).astype(np.int64), 0, alto - 1)
                celda = r * ancho + c
                # máximo por celda: asignar ordenado por z (gana el último)
                o = np.argsort(z, kind="stable")
                tmp = np.full_like(mds, -np.inf); tmp[celda[o]] = z[o]; np.maximum(mds, tmp, out=mds)
                o = o[::-1]
                tmp = np.full_like(mdt, np.inf); tmp[celda[o]] = z[o]; np.minimum(zmin_todo, tmp, out=zmin_todo)
                s = cl == SUELO
                if s.any():
                    os_ = np.argsort(z[s], kind="stable")[::-1]
                    tmp = np.full_like(mdt, np.inf); tmp[celda[s][os_]] = z[s][os_]; np.minimum(mdt, tmp, out=mdt)
                n_pts += np.bincount(celda, minlength=n_pts.size).astype(np.uint32)
                if tiene_nir:
                    rojo = np.asarray(t.red, np.float64)[ok]; nir = np.asarray(t.nir, np.float64)[ok]
                    v = (nir - rojo) / np.maximum(nir + rojo, 1)
                    ndvi_suma += np.bincount(celda, weights=v, minlength=n_pts.size)
                    ndvi_n += np.bincount(celda, minlength=n_pts.size).astype(np.uint32)
                for k, n in zip(*np.unique(cl, return_counts=True)):
                    por_clase[int(k)] = por_clase.get(int(k), 0) + int(n)
                total += len(z)
        print(f"  {os.path.basename(f)}: leído")

    forma = (alto, ancho)
    mds, mdt, zmin_todo = mds.reshape(forma), mdt.reshape(forma), zmin_todo.reshape(forma)
    if not np.isfinite(mdt).any():           # sin clasificación de suelo: mínimo por celda
        print("AVISO: sin puntos de suelo clasificados; el MDT se aproxima con el mínimo por celda")
        mdt = zmin_todo
    # rellenar huecos del MDT con el valor más cercano y suavizar
    hueco = ~np.isfinite(mdt)
    if hueco.any():
        idx = ndi.distance_transform_edt(hueco, return_distances=False, return_indices=True)
        mdt = mdt[tuple(idx)]
    mdt = ndi.median_filter(mdt, size=3).astype(np.float32)
    sin_dato = ~np.isfinite(mds)
    mds = np.where(sin_dato, mdt, mds).astype(np.float32)
    altura = np.clip(mds - mdt, 0, 60)
    altura_cm = np.round(altura * 100).astype(np.int16)
    altura_cm[sin_dato] = -32768
    ndvi = None
    if tiene_nir:
        nd = (ndvi_suma / np.maximum(ndvi_n, 1)).reshape(forma)
        ndvi = np.round(nd * 1000).astype(np.int16)
        ndvi[ndvi_n.reshape(forma) == 0] = -32768

    os.makedirs(salida, exist_ok=True)
    tr = from_origin(xmin, ymax, res, res)
    base = dict(driver="GTiff", height=alto, width=ancho, count=1, crs=crs or "EPSG:25830", transform=tr,
                compress="deflate", tiled=True, blockxsize=256, blockysize=256)

    def guardar(nombre, arr, dtype, nodata=None, pred=2):
        p = dict(base, dtype=dtype, predictor=pred)
        if nodata is not None:
            p["nodata"] = nodata
        with rasterio.open(os.path.join(salida, nombre), "w", **p) as d:
            d.write(arr.astype(dtype), 1)
        print(f"  {nombre}: {os.path.getsize(os.path.join(salida, nombre)) / 1e6:.1f} MB")

    guardar("mdt.tif", mdt, "float32", pred=3)
    guardar("mds.tif", mds, "float32", pred=3)
    guardar("altura_vegetacion.tif", altura_cm, "int16", -32768)
    if ndvi is not None:
        guardar("ndvi.tif", ndvi, "int16", -32768)
    guardar("densidad.tif", np.minimum(n_pts.reshape(forma), 65535), "uint16")

    with open(os.path.join(salida, "resumen.txt"), "w", encoding="utf-8") as fh:
        fh.write(f"Procesado: {datetime.now():%d/%m/%Y %H:%M}\n")
        fh.write("Ficheros:\n" + "".join(f"  {os.path.basename(f)}\n" for f in ficheros))
        fh.write(f"Puntos usados (sin ruido): {total:,}\n")
        fh.write("Puntos por clase LAS: " + ", ".join(f"{k}: {v:,}" for k, v in sorted(por_clase.items())) + "\n")
        fh.write(f"Extensión (EPSG:25830): {xmin:.1f}, {ymin:.1f}, {xmax:.1f}, {ymax:.1f}\n")
        fh.write(f"Resolución: {res} m · rejilla {ancho} x {alto}\n")
        fh.write(f"Densidad media: {total / ((xmax - xmin) * (ymax - ymin)):.1f} puntos/m2\n")
        fh.write(f"NDVI: {'sí, a partir de las bandas NIR y rojo de cada punto' if tiene_nir else 'no (sin banda NIR)'}\n")
        fh.write("Fuente: LiDAR-PNOA-cob3 2022-2025 CC-BY 4.0 scne.es (obra derivada)\n")
    print(f"Hecho. Resultados en {salida}")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    a = sys.argv
    main(a[1], a[2] if len(a) > 2 else os.path.join("lidar", "productos"), float(a[3]) if len(a) > 3 else 0.5)
