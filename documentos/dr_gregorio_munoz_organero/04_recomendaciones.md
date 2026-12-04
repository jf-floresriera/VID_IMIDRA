# 04 · Recomendaciones

## 1. Georreferenciación de la colección

- **Priorizar el plano de plantación.** Es la fuente más rápida y fiable. Con el listado de fila y cepa, y unas pocas coordenadas por fila, se sitúan todas las accesiones.
- **Levantar las cabeceras de fila con GNSS-RTK** (precisión de 2–3 cm). Las cepas intermedias se interpolan con el marco de plantación.
- **Marcar en campo cepas de control** (inicio, mitad y final de algunas filas) para comprobar la posición sobre la ortofoto y los ortomosaicos de dron.
- **Un solo sistema de referencia** para todo el proyecto: ETRS89 / UTM 30N (EPSG:25830), el mismo que el PNOA y el Catastro.

## 2. Vuelos de dron

La ortofoto pública (PNOA, 25 cm/píxel) muestra bien las filas, pero cada cepa ocupa solo 3–5 píxeles y se mezcla con el suelo. Para trabajar por accesión se recomiendan vuelos de dron.

| Parámetro | Recomendación |
|---|---|
| Resolución (GSD) | 1–2 cm/píxel (RGB) y 3–5 cm/píxel (multiespectral) |
| Altura de vuelo | Según la cámara; habitualmente entre 30 y 60 m |
| Solape | 80 % longitudinal y 70 % transversal |
| Hora | En torno al mediodía solar, para minimizar sombras entre filas |
| Calibración | Panel de reflectancia antes y después del vuelo, y sensor de luz incidente |
| Puntos de apoyo | 5–8 dianas medidas con GNSS-RTK, o dron con RTK/PPK |
| Sensores | RGB + multiespectral (con banda red-edge) como mínimo; térmico para estrés hídrico; hiperespectral si se busca discriminación varietal |

### Fechas fenológicas clave

1. **Brotación:** precocidad de cada accesión.
2. **Floración:** desarrollo vegetativo.
3. **Envero:** máximo desarrollo de copa; momento clave para NDVI/NDRE y térmico.
4. **Pre-vendimia:** estado hídrico y senescencia.
5. **Opcional, en invierno tras la poda:** estructura de la cepa y modelo del terreno sin hojas.

La operación debe cumplir la normativa vigente de AESA para drones y, en su caso, coordinarse con el responsable de la finca.

## 3. Extracción de variables por accesión

- Definir para cada accesión un **área de muestreo** (círculo o polígono alrededor de sus cepas) a partir de las posiciones.
- **Enmascarar el suelo** (por ejemplo con NDVI o altura de copa) antes de calcular estadísticas.
- Guardar por accesión y fecha: media, mediana y desviación de cada índice, en `data/espectral.csv` (`codigo; fecha; sensor; NDVI; NDRE; …`).
- Conservar los **procesos reproducibles** (scripts de QGIS o Python) en la carpeta `tools/` del repositorio.

## 4. Gestión de datos

- **Ortomosaicos pesados fuera de GitHub.** GitHub limita cada archivo a 100 MB. Los GeoTIFF originales deben ir a un almacenamiento institucional o a Zenodo; al visor se suben teselas ligeras (JPG/PNG).
- **Metadatos por vuelo:** fecha, sensor, altura, GSD, calibración y operador.
- **Licencias y atribución:** citar «PNOA © Instituto Geográfico Nacional» en las ortofotos, «Dirección General del Catastro» en los linderos e «IMIDRA» en las fichas.
- **Privacidad de las coordenadas:** si la ubicación exacta de las cepas es sensible, mantener `posiciones.csv` en un repositorio privado y publicar solo el visor con posiciones aproximadas.

## 5. Evolución del visor

- **Interpolación por filas:** marcar el inicio y el final de cada fila y calcular las cepas intermedias automáticamente.
- **Series temporales:** gráfico de la evolución del NDVI de cada accesión a lo largo de la campaña.
- **Comparación entre accesiones:** seleccionar varias y comparar sus variables.
- **Exportación:** descargar la selección filtrada en CSV para análisis estadístico.
- **Integración institucional:** si el IMIDRA lo considera útil, adaptar el visor al portal de la Comunidad de Madrid con su identidad corporativa autorizada.
