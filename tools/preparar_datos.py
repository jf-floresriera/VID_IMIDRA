"""Prepara los datos del visor a partir de la minería de fichas del IMIDRA.

Entrada:
  data/coleccion_vid.csv     CSV generado por generar_excel.py (separador ';')
  data/parcelas.geojson      Parcelas SIGPAC/Catastro de El Encín
  data/posiciones.csv        (OPCIONAL) posición real de cada accesión en campo.
                             Columnas admitidas (separador ';' o ','):
                               codigo;lat;lon            -> coordenadas GPS (WGS84)
                               codigo;parcela;fila;cepa  -> se guarda para la ficha
                             Puede tener ambas cosas a la vez.
  data/filas_detectadas.json (OPCIONAL) puntos sobre las filas de vid detectadas en la
                             ortofoto con tools/filas_vid.py; las posiciones provisionales
                             se reparten sobre ellos en vez de en rejilla.
  data/espectral.csv         (OPCIONAL) índices por accesión: codigo;NDVI;NDRE;...
                             Cualquier columna extra aparece en la ficha
                             en la sección "Teledetección".

Salida:
  data/accesiones.json       Lo que lee el visor (index.html)

Uso:
  python tools/preparar_datos.py
"""

import csv
import json
import math
import os
import sys
from datetime import date

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(RAIZ, "data")

# ---------------------------------------------------------------------------
# Regla de asignación a parcela (según el documento SIGPAC de la colección):
#   Parcela 5  -> uva de mesa y variedades extranjeras
#   Parcela 15 -> uva de vino, portainjertos, silvestres y variedades comerciales
# Interpretación usada (ajústala aquí si el criterio real es otro):
#   - Vitis vinifera vinifera cuyo uso incluye "uva de mesa" o "pasas" -> P5
#   - Vitis vinifera vinifera de vino con país de procedencia distinto de España -> P5
#   - Todo lo demás (vino español o sin país, portainjertos, silvestres,
#     híbridos productores directos, otras Vitis spp.) -> P15
# ---------------------------------------------------------------------------


def asignar_parcela(fila):
    especie = (fila.get("Especie") or "").lower()
    uso = (fila.get("Utilización") or "").lower()
    pais = (fila.get("Pais de procedencia [Identificación]") or "").strip()
    if "subsp. vinifera" in especie:
        if "mesa" in uso or "pasas" in uso:
            return "P5"
        if pais and not pais.startswith("España"):
            return "P5"
    return "P15"


def categoria(fila):
    especie = (fila.get("Especie") or "").lower()
    uso = (fila.get("Utilización") or "").lower()
    if "sylvestris" in especie:
        return "Silvestre"
    if "portainjerto" in especie or (uso == "portainjerto"):
        return "Portainjerto"
    if "productor directo" in especie:
        return "Híbrido productor directo"
    if "mesa" in uso and "vino" in uso:
        return "Mesa y vino"
    if "mesa" in uso or "pasas" in uso:
        return "Uva de mesa"
    if "vino" in uso:
        return "Uva de vino"
    return "Otras Vitis spp."


# --------------------------- geometría ------------------------------------
LAT0 = 40.5256
MX = 111320 * math.cos(math.radians(LAT0))
MY = 110574


def a_metros(lon, lat):
    return (lon * MX, lat * MY)


def a_grados(x, y):
    return (x / MX, y / MY)


def dentro(pt, poli):
    x, y = pt
    res = False
    for (x1, y1), (x2, y2) in zip(poli, poli[1:] + poli[:1]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            res = not res
    return res


def dist_borde(pt, poli):
    px, py = pt
    best = 1e18
    for (x1, y1), (x2, y2) in zip(poli, poli[1:] + poli[:1]):
        dx, dy = x2 - x1, y2 - y1
        t = max(0, min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy or 1)))
        best = min(best, math.hypot(px - x1 - t * dx, py - y1 - t * dy))
    return best


def rejilla(poli_lonlat, n, margen=4.0):
    """Puntos en filas paralelas al eje largo de la parcela (posición provisional)."""
    poli = [a_metros(*p) for p in poli_lonlat[:-1]]
    cx = sum(p[0] for p in poli) / len(poli)
    cy = sum(p[1] for p in poli) / len(poli)
    # eje principal (PCA)
    sxx = sum((p[0] - cx) ** 2 for p in poli)
    syy = sum((p[1] - cy) ** 2 for p in poli)
    sxy = sum((p[0] - cx) * (p[1] - cy) for p in poli)
    ang = 0.5 * math.atan2(2 * sxy, sxx - syy)
    ca, sa = math.cos(-ang), math.sin(-ang)
    rot = [((x - cx) * ca - (y - cy) * sa, (x - cx) * sa + (y - cy) * ca) for x, y in poli]
    xmin, xmax = min(p[0] for p in rot), max(p[0] for p in rot)
    ymin, ymax = min(p[1] for p in rot), max(p[1] for p in rot)

    def generar(paso):
        pts = []
        fila_sep = paso * 2.0  # filas más separadas que las cepas, como en un viñedo
        y = ymin + margen
        nfila = 0
        while y <= ymax - margen:
            nfila += 1
            x = xmin + margen
            ncepa = 0
            while x <= xmax - margen:
                if dentro((x, y), rot) and dist_borde((x, y), rot) >= margen:
                    ncepa += 1
                    pts.append((x, y, nfila, ncepa))
                x += paso
            y += fila_sep
        return pts

    lo, hi = 0.5, 20.0
    for _ in range(40):
        mid = (lo + hi) / 2
        if len(generar(mid)) >= n:
            lo = mid
        else:
            hi = mid
    pts = generar(lo)[:n]
    ca, sa = math.cos(ang), math.sin(ang)
    out = []
    for x, y, f, c in pts:
        gx, gy = x * ca - y * sa + cx, x * sa + y * ca + cy
        lon, lat = a_grados(gx, gy)
        out.append((round(lat, 7), round(lon, 7)))
    return out, lo


def leer_csv(ruta):
    with open(ruta, encoding="utf-8-sig", newline="") as f:
        muestra = f.read(4096)
        f.seek(0)
        sep = ";" if muestra.count(";") >= muestra.count(",") else ","
        return list(csv.DictReader(f, delimiter=sep))


def main():
    filas = leer_csv(os.path.join(DATA, "coleccion_vid.csv"))
    columnas = list(filas[0].keys())
    parcelas = json.load(open(os.path.join(DATA, "parcelas.geojson"), encoding="utf-8"))
    geom = {f["properties"]["id"]: f["geometry"]["coordinates"][0] for f in parcelas["features"]}

    posiciones = {}
    ruta_pos = os.path.join(DATA, "posiciones.csv")
    if os.path.exists(ruta_pos):
        for p in leer_csv(ruta_pos):
            cod = (p.get("codigo") or p.get("Nº Accesión") or "").strip().upper()
            if cod:
                posiciones[cod] = p
        print(f"posiciones.csv: {len(posiciones)} accesiones con posición de campo")

    espectral, cols_esp = {}, []
    ruta_esp = os.path.join(DATA, "espectral.csv")
    if os.path.exists(ruta_esp):
        datos = leer_csv(ruta_esp)
        cols_esp = [c for c in datos[0].keys() if c.lower() not in ("codigo", "nº accesión")]
        for p in datos:
            cod = (p.get("codigo") or p.get("Nº Accesión") or "").strip().upper()
            espectral[cod] = [p.get(c, "") for c in cols_esp]
        print(f"espectral.csv: {len(espectral)} accesiones, columnas {cols_esp}")

    # Asignación y posiciones provisionales
    por_parcela = {}
    for f in filas:
        f["_parcela"] = asignar_parcela(f)
        f["_cat"] = categoria(f)
        por_parcela.setdefault(f["_parcela"], []).append(f)

    # Si existen filas de vid detectadas en la ortofoto (tools/filas_vid.py), las
    # posiciones provisionales se reparten sobre ellas; si no, en rejilla por parcela.
    filas_vid = {}
    ruta_filas = os.path.join(DATA, "filas_detectadas.json")
    if os.path.exists(ruta_filas):
        filas_vid = json.load(open(ruta_filas, encoding="utf-8")).get("puntos", {})

    for pid, lista in por_parcela.items():
        # Orden: categoría y luego código, para que cada grupo quede junto en el mapa
        lista.sort(key=lambda r: (r["_cat"], r["Nº Accesión"]))
        if len(filas_vid.get(pid, [])) >= len(lista):
            cand = filas_vid[pid]
            idx = [round(i * (len(cand) - 1) / max(len(lista) - 1, 1)) for i in range(len(lista))]
            pts = [tuple(cand[i]) for i in idx]
            print(f"{pid}: {len(lista)} accesiones repartidas sobre {len(cand)} puntos de filas de vid detectadas")
        else:
            pts, paso = rejilla(geom[pid], len(lista))
            print(f"{pid}: {len(lista)} accesiones, rejilla provisional ~{paso:.1f} m")
        for f, (lat, lon) in zip(lista, pts):
            f["_lat"], f["_lon"], f["_real"] = lat, lon, 0

    for f in filas:
        p = posiciones.get(f["Nº Accesión"].upper())
        if p:
            try:
                f["_lat"], f["_lon"] = float(p["lat"]), float(p["lon"])
                f["_real"] = 1
            except (KeyError, TypeError, ValueError):
                pass
            num = "".join(ch for ch in (p.get("parcela") or "") if ch.isdigit())
            if num:
                f["_parcela"] = "P" + str(int(num))
            f["_campo"] = " · ".join(
                f"{k.capitalize()} {p[k]}" for k in ("fila", "cepa") if p.get(k))

    # Salida compacta: lista de columnas + filas como listas (vacíos -> "")
    meta_cols = ["_parcela", "_cat", "_lat", "_lon", "_real", "_campo"]
    salida = {
        "fecha": date.today().strftime("%d/%m/%Y"),
        "columnas": columnas,
        "meta": meta_cols,
        "espectral_cols": cols_esp,
        "filas": [
            [f.get(c, "") for c in columnas]
            + [f.get(m, "") for m in meta_cols]
            + [espectral.get(f["Nº Accesión"].upper(), [])]
            for f in filas
        ],
    }
    ruta = os.path.join(DATA, "accesiones.json")
    with open(ruta, "w", encoding="utf-8") as fh:
        json.dump(salida, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"Guardado {ruta}: {len(filas)} accesiones, {os.path.getsize(ruta)/1e6:.1f} MB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
