"""Une varios ficheros LiDAR (.laz/.las) y los recorta a la finca de El Encín.

Uso (desde la carpeta del repositorio):
  pip install "laspy[lazrs]"
  python tools/recortar_lidar.py CARPETA_CON_LOS_LAZ [salida.laz]

Ejemplo en Windows:
  python tools\\recortar_lidar.py C:\\Users\\bioco\\Downloads lidar\\fuente\\LIDAR_2024_EL_ENCIN.laz

Toma todos los .laz/.las de la carpeta cuyo nombre empiece por "PNOA" y se
queda con los puntos dentro de la extensión de las parcelas 5 y 15
(ETRS89 / UTM 30N, la misma del recorte de la ortofoto).
"""

import glob
import os
import sys

import laspy
import numpy as np

# xmin, xmax, ymin, ymax en EPSG:25830
EXTENSION = (474750, 475725, 4485780, 4486520)


def main(carpeta, salida):
    ficheros = sorted(
        f for f in glob.glob(os.path.join(carpeta, "*"))
        if os.path.basename(f).upper().startswith("PNOA") and f.lower().endswith((".laz", ".las"))
    )
    if not ficheros:
        sys.exit(f"No hay ficheros PNOA*.laz en {carpeta}")
    xmin, xmax, ymin, ymax = EXTENSION
    os.makedirs(os.path.dirname(os.path.abspath(salida)), exist_ok=True)

    with laspy.open(ficheros[0]) as primero:
        cab = laspy.LasHeader(point_format=primero.header.point_format, version=primero.header.version)
        cab.scales = primero.header.scales
        cab.offsets = np.array([xmin, ymin, 0.0])
        for vlr in primero.header.vlrs:          # conserva el sistema de referencia
            cab.vlrs.append(vlr)

    total = 0
    with laspy.open(salida, mode="w", header=cab) as esc:
        for f in ficheros:
            n = 0
            with laspy.open(f) as lec:
                h = lec.header
                if h.maxs[0] < xmin or h.mins[0] > xmax or h.maxs[1] < ymin or h.mins[1] > ymax:
                    print(f"  {os.path.basename(f)}: fuera de la finca, se omite")
                    continue
                if h.point_format.id != cab.point_format.id:
                    sys.exit(f"{f} tiene otro formato de punto ({h.point_format.id})")
                for trozo in lec.chunk_iterator(2_000_000):
                    x, y, z = np.asarray(trozo.x), np.asarray(trozo.y), np.asarray(trozo.z)
                    m = (x >= xmin) & (x <= xmax) & (y >= ymin) & (y <= ymax)
                    if not m.any():
                        continue
                    sub = trozo[m]
                    sub.change_scaling(scales=cab.scales, offsets=cab.offsets)
                    esc.write_points(sub)
                    n += int(m.sum())
            print(f"  {os.path.basename(f)}: {n:,} puntos dentro de la finca")
            total += n
    print(f"Guardado {salida}: {total:,} puntos, {os.path.getsize(salida) / 1e6:.1f} MB")
    if total == 0:
        print("AVISO: ningún punto dentro de la finca. ¿Son los ficheros correctos?")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else os.path.join("lidar", "fuente", "LIDAR_2024_EL_ENCIN.laz"))
