"""Calcula índices y métricas a partir del LiDAR PNOA (.laz) para el visor.

Se ejecuta en tu ordenador con los ficheros completos (todo el contexto de la
finca) y solo se suben a la nube los resultados.

Uso (desde la carpeta del repositorio):
  pip install "laspy[lazrs]" rasterio scipy
  python tools/procesar_lidar.py CARPETA_CON_LOS_LAZ [carpeta_salida]

Ejemplo en Windows:
  python tools\\procesar_lidar.py C:\\Users\\bioco\\Downloads lidar\\productos

Con 4 ficheros de 1 km² puede tardar entre 5 y 20 minutos y usar 2-4 GB de memoria.

Genera dos juegos de GeoTIFF comprimidos (ETRS89 / UTM 30N):
  - completos, con todo el contexto, en CARPETA_CON_LOS_LAZ/productos_lidar_completos (se quedan en tu PC)
  - recortados a la finca con 100 m de margen, en la carpeta de salida (son los que se suben)
Cada juego tiene cuatro carpetas:
  terreno/     MDT, pendiente, orientación, sombreado, TPI, rugosidad (0,5 m)
  superficie/  altura de la vegetación (MDS - MDT), densidad e intensidad (0,5 m)
  espectral/   índices de vegetación con R, G, B e infrarrojo de los puntos (0,5 m)
  estructura/  percentiles de altura, cobertura y estratos de vegetación (1 m)
y además capas.csv (qué es cada capa, unidades y factor de escala) y resumen.txt.

Los valores enteros llevan un factor: valor_real = valor_guardado / factor
(ver capas.csv). El valor -32768 (o 0 en uint16) indica «sin dato».
"""

import csv
import glob
import os
import sys
from datetime import datetime

import laspy
import numpy as np
import rasterio
from rasterio.transform import from_origin
from scipy import ndimage as ndi

# Lo que se sube a la nube se recorta a la finca con 100 m de margen (EPSG:25830).
RECORTE_NUBE = (474650, 475825, 4485680, 4486620)
RES = 0.5           # resolución de terreno, superficie y espectral (m)
RES_EST = 1.0       # resolución de estructura (m): necesita varios puntos por celda
RUIDO = [7, 18]
SUELO = 2
UMBRAL_VEG = 0.30   # m sobre el suelo para considerar vegetación
ND = -32768

CAPAS = []          # (carpeta, archivo, nombre, unidades, factor, resolución, descripción)


def listar(carpeta):
    """Ficheros PNOA*.laz de la carpeta; si una hoja está repetida (.LAZ y .copc.laz), usa solo una."""
    f = sorted(x for x in glob.glob(os.path.join(carpeta, "*"))
               if os.path.basename(x).upper().startswith("PNOA") and x.lower().endswith((".laz", ".las")))
    if not f:
        sys.exit(f"No hay ficheros PNOA*.laz en {carpeta}")
    vistos, unicos = set(), []
    for x in f:
        clave = os.path.basename(x).upper().split(".")[0]
        if clave in vistos:
            print(f"  (se omite {os.path.basename(x)}: misma hoja que otro fichero)")
            continue
        vistos.add(clave)
        unicos.append(x)
    return unicos


class Rejilla:
    def __init__(self, xmin, ymax, res, ancho, alto):
        self.xmin, self.ymax, self.res, self.ancho, self.alto = xmin, ymax, res, ancho, alto
        self.n = ancho * alto

    def celda(self, x, y):
        c = np.clip(((x - self.xmin) / self.res).astype(np.int64), 0, self.ancho - 1)
        r = np.clip(((self.ymax - y) / self.res).astype(np.int64), 0, self.alto - 1)
        return r * self.ancho + c

    def forma(self):
        return (self.alto, self.ancho)


def max_por_celda(acum, celda, v):
    o = np.argsort(v, kind="stable")
    t = np.full_like(acum, -np.inf)
    t[celda[o]] = v[o]
    np.maximum(acum, t, out=acum)


def min_por_celda(acum, celda, v):
    o = np.argsort(v, kind="stable")[::-1]
    t = np.full_like(acum, np.inf)
    t[celda[o]] = v[o]
    np.minimum(acum, t, out=acum)


def main(carpeta, salida):
    ficheros = listar(carpeta)
    mins, maxs, crs, dims = [], [], None, set()
    for f in ficheros:
        with laspy.open(f) as l:
            mins.append(l.header.mins[:2]); maxs.append(l.header.maxs[:2])
            crs = crs or l.header.parse_crs()
            dims = set(l.header.point_format.dimension_names)
    xmin, ymin = np.floor(np.min(mins, axis=0))
    xmax, ymax = np.ceil(np.max(maxs, axis=0))
    g = Rejilla(xmin, ymax, RES, int(round((xmax - xmin) / RES)), int(round((ymax - ymin) / RES)))
    ge = Rejilla(xmin, ymax, RES_EST, int(round((xmax - xmin) / RES_EST)), int(round((ymax - ymin) / RES_EST)))
    color = {"red", "green", "blue"} <= dims
    nir = "nir" in dims
    print(f"Extensión {xmin:.0f}-{xmax:.0f} E, {ymin:.0f}-{ymax:.0f} N · {g.ancho} x {g.alto} celdas de {RES} m")
    print(f"Bandas: RGB {'sí' if color else 'no'} · infrarrojo {'sí' if nir else 'no'}")

    # ---------------- pasada 1: superficie, terreno, color e intensidad ----------------
    mds = np.full(g.n, -np.inf, np.float32)
    mdt = np.full(g.n, np.inf, np.float32)
    zmin = np.full(g.n, np.inf, np.float32)
    npt = np.zeros(g.n, np.float64)
    sum_i = np.zeros(g.n)
    bandas = {b: np.zeros(g.n) for b in (["red", "green", "blue"] if color else []) + (["nir"] if nir else [])}
    total, por_clase = 0, {}
    for f in ficheros:
        with laspy.open(f) as l:
            for t in l.chunk_iterator(3_000_000):
                cl = np.asarray(t.classification)
                ok = ~np.isin(cl, RUIDO)
                x, y = np.asarray(t.x)[ok], np.asarray(t.y)[ok]
                z = np.asarray(t.z, np.float32)[ok]
                cl = cl[ok]
                c = g.celda(x, y)
                max_por_celda(mds, c, z)
                min_por_celda(zmin, c, z)
                s = cl == SUELO
                if s.any():
                    min_por_celda(mdt, c[s], z[s])
                npt += np.bincount(c, minlength=g.n)
                sum_i += np.bincount(c, weights=np.asarray(t.intensity, float)[ok], minlength=g.n)
                for b in bandas:
                    bandas[b] += np.bincount(c, weights=np.asarray(getattr(t, b), float)[ok] / 65535.0, minlength=g.n)
                for k, n in zip(*np.unique(cl, return_counts=True)):
                    por_clase[int(k)] = por_clase.get(int(k), 0) + int(n)
                total += len(z)
        print(f"  pasada 1 · {os.path.basename(f)}")

    F = g.forma()
    mds, mdt, zmin = mds.reshape(F), mdt.reshape(F), zmin.reshape(F)
    if not np.isfinite(mdt).any():
        print("AVISO: sin puntos de suelo clasificados; el MDT se aproxima con el mínimo por celda")
        mdt = zmin
    hueco = ~np.isfinite(mdt)
    if hueco.any():
        idx = ndi.distance_transform_edt(hueco, return_distances=False, return_indices=True)
        mdt = mdt[tuple(idx)]
    mdt = ndi.median_filter(mdt, size=3).astype(np.float32)
    sin_dato = ~np.isfinite(mds)
    mds = np.where(sin_dato, mdt, mds).astype(np.float32)
    chm = np.clip(mds - mdt, 0, 60).astype(np.float32)
    del zmin

    # ---------------- pasada 2: alturas normalizadas (estructura y NDVI de la copa) ----------------
    E = ge.forma()
    est = {k: np.full(ge.n, np.nan, np.float32) for k in
           ("media", "desv", "p25", "p50", "p75", "p90", "p95", "max")}
    cnt_e = np.zeros(ge.n); cnt_veg = np.zeros(ge.n); cnt_prim = np.zeros(ge.n); cnt_prim_veg = np.zeros(ge.n)
    estratos = {k: np.zeros(ge.n) for k in ("0_3_1m", "1_2m", "2_5m", "mas_5m")}
    veg_nir = np.zeros(g.n, np.float32); veg_red = np.zeros(g.n, np.float32); veg_n = np.zeros(g.n, np.float32)
    mdt_flat = mdt.ravel()
    tiene_ret = {"return_number", "number_of_returns"} <= dims
    for f in ficheros:
        las = laspy.read(f)
        cl = np.asarray(las.classification)
        ok = ~np.isin(cl, RUIDO)
        x, y, z = np.asarray(las.x)[ok], np.asarray(las.y)[ok], np.asarray(las.z, np.float32)[ok]
        hn = z - mdt_flat[g.celda(x, y)]
        ce = ge.celda(x, y)
        cnt_e += np.bincount(ce, minlength=ge.n)
        veg = hn > UMBRAL_VEG
        cnt_veg += np.bincount(ce[veg], minlength=ge.n)
        if tiene_ret:
            prim = np.asarray(las.return_number)[ok] == 1
            cnt_prim += np.bincount(ce[prim], minlength=ge.n)
            cnt_prim_veg += np.bincount(ce[prim & veg], minlength=ge.n)
        for k, (a, b) in {"0_3_1m": (UMBRAL_VEG, 1), "1_2m": (1, 2), "2_5m": (2, 5), "mas_5m": (5, 1e9)}.items():
            m = (hn > a) & (hn <= b)
            estratos[k] += np.bincount(ce[m], minlength=ge.n)
        # percentiles de altura de la vegetación (puntos > umbral) por celda de 1 m
        hv, cv = hn[veg], ce[veg]
        if hv.size:
            o = np.lexsort((hv, cv))
            hs, cs = hv[o], cv[o]
            u, ini, n = np.unique(cs, return_index=True, return_counts=True)
            for k, p in (("p25", .25), ("p50", .50), ("p75", .75), ("p90", .90), ("p95", .95)):
                est[k][u] = hs[ini + np.floor(p * (n - 1)).astype(np.int64)]
            est["max"][u] = hs[ini + n - 1]
            s1 = np.bincount(cs, weights=hs, minlength=ge.n)[u]
            s2 = np.bincount(cs, weights=hs * hs, minlength=ge.n)[u]
            est["media"][u] = s1 / n
            est["desv"][u] = np.sqrt(np.maximum(s2 / n - (s1 / n) ** 2, 0))
        if nir and color:
            c05 = g.celda(x[veg], y[veg])
            veg_nir += np.bincount(c05, weights=np.asarray(las.nir, float)[ok][veg], minlength=g.n)
            veg_red += np.bincount(c05, weights=np.asarray(las.red, float)[ok][veg], minlength=g.n)
            veg_n += np.bincount(c05, minlength=g.n)
        del las
        print(f"  pasada 2 · {os.path.basename(f)}")

    # ---------------- escritura ----------------
    def guardar(sub, nombre, arr, dtype, factor, unidades, desc, grid, titulo):
        # versión completa (todo el contexto) en tu PC y recorte de la finca para la nube
        guardar_en(completa, sub, nombre, arr, dtype, factor, unidades, desc, grid, titulo, False)
        x0, x1, y0, y1 = RECORTE_NUBE
        c0, c1 = int((x0 - grid.xmin) / grid.res), int((x1 - grid.xmin) / grid.res)
        r0, r1 = int((grid.ymax - y1) / grid.res), int((grid.ymax - y0) / grid.res)
        c0, r0 = max(c0, 0), max(r0, 0)
        c1, r1 = min(c1, grid.ancho), min(r1, grid.alto)
        if c1 > c0 and r1 > r0:
            sub_g = Rejilla(grid.xmin + c0 * grid.res, grid.ymax - r0 * grid.res, grid.res, c1 - c0, r1 - r0)
            guardar_en(salida, sub, nombre, np.asarray(arr)[r0:r1, c0:c1], dtype, factor, unidades, desc, sub_g, titulo, True)

    def guardar_en(raiz, sub, nombre, arr, dtype, factor, unidades, desc, grid, titulo, registrar):
        ruta = os.path.join(raiz, sub)
        os.makedirs(ruta, exist_ok=True)
        if dtype == "float32":
            datos, nodata, pred = arr.astype(np.float32), None, 3
        else:
            arr = np.asarray(arr, np.float32)
            datos = np.where(np.isfinite(arr), np.round(arr * factor), ND if dtype == "int16" else 0)
            lim = (-32767, 32767) if dtype == "int16" else (1, 65535)
            datos = np.where(datos == (ND if dtype == "int16" else 0), datos, np.clip(datos, *lim)).astype(dtype)
            nodata, pred = (ND if dtype == "int16" else 0), 2
        perfil = dict(driver="GTiff", height=grid.alto, width=grid.ancho, count=1, crs=crs or "EPSG:25830",
                      transform=from_origin(grid.xmin, grid.ymax, grid.res, grid.res), dtype=dtype,
                      compress="deflate", zlevel=9, predictor=pred, tiled=True, blockxsize=256, blockysize=256)
        if nodata is not None:
            perfil["nodata"] = nodata
        with rasterio.open(os.path.join(ruta, nombre), "w", **perfil) as d:
            d.write(datos, 1)
            d.update_tags(1, nombre=titulo, unidades=unidades, factor=str(factor), descripcion=desc)
        if registrar:
            CAPAS.append((sub, nombre, titulo, unidades, factor, grid.res, desc,
                          round(os.path.getsize(os.path.join(ruta, nombre)) / 1e6, 2)))
            print(f"  {sub}/{nombre}")

    completa = os.path.join(carpeta, "productos_lidar_completos")
    print(f"Escribiendo capas: completas en {completa} y recortadas a la finca en {salida}")
    # terreno
    guardar("terreno", "mdt.tif", mdt, "float32", 1, "m", "Modelo digital del terreno (puntos de suelo, clase 2)", g, "MDT")
    dzdy, dzdx = np.gradient(mdt, RES)
    pend = np.degrees(np.arctan(np.hypot(dzdx, dzdy)))
    orient = (np.degrees(np.arctan2(-dzdx, dzdy)) + 360) % 360
    guardar("terreno", "pendiente.tif", pend, "int16", 10, "grados", "Pendiente del terreno", g, "Pendiente")
    guardar("terreno", "orientacion.tif", orient, "int16", 1, "grados desde el norte", "Orientación de la ladera (0 = norte, 90 = este)", g, "Orientación")
    az, alt = np.radians(315), np.radians(45)
    som = np.sin(alt) * np.cos(np.radians(pend)) + np.cos(alt) * np.sin(np.radians(pend)) * np.cos(az - np.radians(orient))
    guardar("terreno", "sombreado.tif", np.clip(som, 0, 1) * 254 + 1, "uint16", 1, "1-255", "Sombreado del relieve (luz del noroeste a 45°)", g, "Sombreado")
    tpi = mdt - ndi.uniform_filter(mdt, size=int(10 / RES) * 2 + 1)
    guardar("terreno", "tpi_10m.tif", tpi, "int16", 100, "m", "Índice de posición topográfica: MDT menos la media en 10 m (positivo = loma, negativo = vaguada)", g, "TPI")
    rug = ndi.generic_filter(mdt, np.std, size=3) if g.n < 4e6 else np.sqrt(np.maximum(ndi.uniform_filter(mdt.astype(float) ** 2, 3) - ndi.uniform_filter(mdt.astype(float), 3) ** 2, 0))
    guardar("terreno", "rugosidad.tif", rug, "int16", 100, "m", "Rugosidad: desviación típica del MDT en 3 x 3 celdas", g, "Rugosidad")
    # superficie
    chm_g = np.where(sin_dato, np.nan, chm)
    guardar("superficie", "altura_vegetacion.tif", chm_g, "int16", 100, "m", "Altura sobre el suelo (MDS - MDT); en viña, altura de la espaldera/copa", g, "Altura de la vegetación")
    dens = npt.reshape(F) / (RES * RES)
    guardar("superficie", "densidad_puntos.tif", np.where(dens > 0, dens, np.nan), "int16", 10, "puntos/m²", "Densidad de puntos LiDAR", g, "Densidad")
    inten = np.where(npt > 0, sum_i / np.maximum(npt, 1), np.nan).reshape(F)
    guardar("superficie", "intensidad.tif", np.where(np.isfinite(inten), inten, np.nan), "uint16", 0.1, "0-65535 (guardado / 0,1)", "Intensidad media del retorno láser", g, "Intensidad")
    # espectral
    if bandas:
        m = {b: (np.where(npt > 0, v / np.maximum(npt, 1), np.nan).reshape(F)).astype(np.float32) for b, v in bandas.items()}
        bandas.clear()
        R, G_, B = m.get("red"), m.get("green"), m.get("blue")
        N = m.get("nir")
        formulas = []
        if N is not None:
            formulas += [
                ("ndvi", lambda: (N - R) / (N + R), "NDVI = (NIR - R) / (NIR + R). Vigor y biomasa verde"),
                ("gndvi", lambda: (N - G_) / (N + G_), "GNDVI = (NIR - G) / (NIR + G). Más sensible a la clorofila"),
                ("savi", lambda: 1.5 * (N - R) / (N + R + 0.5), "SAVI = 1,5 (NIR - R) / (NIR + R + 0,5). Corrige el efecto del suelo de las calles"),
                ("msavi2", lambda: (2 * N + 1 - np.sqrt((2 * N + 1) ** 2 - 8 * (N - R))) / 2, "MSAVI2. Ajuste automático al suelo"),
                ("evi2", lambda: 2.5 * (N - R) / (N + 2.4 * R + 1), "EVI2 = 2,5 (NIR - R) / (NIR + 2,4 R + 1). No se satura con mucha vegetación"),
                ("ndwi", lambda: (G_ - N) / (G_ + N), "NDWI (McFeeters) = (G - NIR) / (G + NIR). Agua superficial y humedad"),
                ("nir", lambda: N, "Reflectancia infrarroja media (0-1)"),
            ]
        if R is not None:
            formulas += [
                ("vari", lambda: (G_ - R) / (G_ + R - B), "VARI = (G - R) / (G + R - B). Fracción verde con solo RGB"),
                ("exg", lambda: (2 * G_ - R - B) / (R + G_ + B), "ExG = 2g - r - b (coordenadas cromáticas). Exceso de verde"),
                ("gli", lambda: (2 * G_ - R - B) / (2 * G_ + R + B), "GLI = (2G - R - B) / (2G + R + B). Índice de hoja verde"),
            ]
        for k, fn, d in formulas:          # de uno en uno para no gastar memoria
            with np.errstate(divide="ignore", invalid="ignore"):
                v = fn()
            v = np.where(np.isfinite(v), np.clip(v, -3, 3), np.nan).astype(np.float32)
            guardar("espectral", f"{k}.tif", v, "int16", 100, "adimensional", d, g, k.upper())
            del v
        del m, R, G_, B, N
        if nir and color:
            nd_veg = np.where(veg_n > 0, (veg_nir - veg_red) / np.maximum(veg_nir + veg_red, 1), np.nan).reshape(F)
            guardar("espectral", "ndvi_copa.tif", nd_veg, "int16", 100, "adimensional",
                    f"NDVI solo de los puntos a más de {UMBRAL_VEG} m del suelo: vigor de la copa sin mezcla con el suelo de las calles", g, "NDVI de la copa")
    # estructura (1 m)
    for k, v in est.items():
        guardar("estructura", f"altura_{k}.tif", v.reshape(E), "int16", 100, "m",
                f"Altura de la vegetación ({k}) de los puntos a más de {UMBRAL_VEG} m, en celdas de {RES_EST} m", ge, f"Altura {k}")
    with np.errstate(divide="ignore", invalid="ignore"):
        cob = np.where(cnt_prim > 0, cnt_prim_veg / cnt_prim, cnt_veg / np.maximum(cnt_e, 1)) if tiene_ret else cnt_veg / np.maximum(cnt_e, 1)
        guardar("estructura", "cobertura.tif", np.where(cnt_e > 0, cob, np.nan).reshape(E), "int16", 100, "fracción 0-1",
                f"Cobertura de copa: fracción de primeros retornos a más de {UMBRAL_VEG} m", ge, "Cobertura")
        for k, v in estratos.items():
            guardar("estructura", f"estrato_{k}.tif", np.where(cnt_e > 0, v / np.maximum(cnt_e, 1), np.nan).reshape(E), "int16", 100,
                    "fracción 0-1", f"Fracción de puntos en el estrato {k.replace('_', ' ').replace('mas', 'más de')}", ge, f"Estrato {k}")
        guardar("estructura", "puntos_por_m2.tif", np.where(cnt_e > 0, cnt_e / RES_EST ** 2, np.nan).reshape(E), "int16", 10, "puntos/m²",
                "Densidad de puntos (sin ruido) en celdas de 1 m", ge, "Densidad 1 m")

    with open(os.path.join(salida, "capas.csv"), "w", newline="", encoding="utf-8-sig") as fh:
        w = csv.writer(fh, delimiter=";")
        w.writerow(["carpeta", "archivo", "nombre", "unidades", "factor", "resolucion_m", "descripcion", "MB"])
        w.writerows(CAPAS)
    with open(os.path.join(salida, "resumen.txt"), "w", encoding="utf-8") as fh:
        fh.write(f"Procesado: {datetime.now():%d/%m/%Y %H:%M}\n")
        fh.write("Ficheros:\n" + "".join(f"  {os.path.basename(f)}\n" for f in ficheros))
        fh.write(f"Puntos usados (sin ruido): {total:,}\n")
        fh.write("Puntos por clase LAS: " + ", ".join(f"{k}: {v:,}" for k, v in sorted(por_clase.items())) + "\n")
        fh.write(f"Extensión (EPSG:25830): {xmin:.1f}, {ymin:.1f}, {xmax:.1f}, {ymax:.1f}\n")
        fh.write(f"Densidad media: {total / ((xmax - xmin) * (ymax - ymin)):.1f} puntos/m2\n")
        fh.write(f"Bandas de color: RGB {'sí' if color else 'no'}, infrarrojo {'sí' if nir else 'no'}\n")
        fh.write(f"Capas generadas: {len(CAPAS)} · {sum(c[-1] for c in CAPAS):.1f} MB\n")
        fh.write("Fuente: Obra derivada de LiDAR-PNOA-cob3 2022-2025 CC-BY 4.0 scne.es\n")
    print(f"Hecho: {len(CAPAS)} capas, {sum(c[-1] for c in CAPAS):.1f} MB para subir en {salida}")
    print(f"Las capas completas (todo el contexto, no se suben) están en {completa}")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else os.path.join("lidar", "productos"))
