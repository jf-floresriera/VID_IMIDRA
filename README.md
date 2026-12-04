# VID_IMIDRA · Visor de la Colección de Variedades de Vid de El Encín

**Visor publicado:** https://jf-floresriera.github.io/VID_IMIDRA/

**Documentación del proyecto:** carpeta [`documentos/`](documentos/) (incluye la propuesta de trabajo para el Dr. Gregorio Muñoz Organero).

Mapa web interactivo de las 3.517 accesiones de vid de la finca El Encín (IMIDRA, Alcalá de Henares). Al pinchar una cepa del mapa aparece su ficha: identificación, datos pasaporte, morfología, microsatélites, documentación y teledetección.

- **Parcela 5** (polígono 10): uva de mesa y variedades extranjeras
- **Parcela 15** (polígono 10): uva de vino, portainjertos, vides silvestres y variedades comerciales

Es una web estática (HTML + JavaScript + Leaflet): no necesita servidor ni base de datos y se publica gratis con GitHub Pages.

---

## 1. Publicarlo en GitHub (si se replica en otro repositorio)

1. Crea una cuenta en https://github.com (si no la tienes).
2. Arriba a la derecha, **+ → New repository**.
   - *Repository name*: `VID_IMIDRA`
   - Marca **Public** (GitHub Pages gratis necesita repositorio público).
   - No marques «Add a README» (ya viene uno).
   - Pulsa **Create repository**.
3. En la página del repositorio vacío, pulsa el enlace **uploading an existing file**.
4. Descomprime el zip y **arrastra el contenido de la carpeta** del proyecto (no la carpeta en sí): `index.html`, `README.md` y las carpetas `css`, `js`, `data` y `tools`. Chrome y Edge permiten arrastrar carpetas.
5. Abajo, en *Commit changes*, escribe «Primera versión del visor» y pulsa **Commit changes**.
6. Ve a **Settings → Pages**. En *Build and deployment*: *Source* = **Deploy from a branch**, *Branch* = **main** y carpeta **/ (root)**. Pulsa **Save**.
7. En uno o dos minutos aparecerá arriba la dirección: `https://jf-floresriera.github.io/VID_IMIDRA/`.

Cada accesión tiene su propio enlace: `https://jf-floresriera.github.io/VID_IMIDRA/#ESP080-BGVCAM0806`.

> Ten en cuenta que todo lo que subas a un repositorio público (incluidas las posiciones de las cepas) queda a la vista de cualquiera. Si el IMIDRA prefiere que las coordenadas no sean públicas, decidlo antes de subir `data/posiciones.csv`.

## 2. Mapear a mano la posición de cada accesión

En el panel lateral, abre **Mapeo manual de posiciones**:

1. Pulsa **Activar mapeo manual** (el mapa se enmarca en rojo y el cursor pasa a ser una cruz).
2. Elige una accesión: búscala por nombre o código, o pulsa **Siguiente sin posición**.
3. Acerca el mapa al máximo y **pincha sobre su cepa** en la ortofoto. El punto se mueve allí y queda marcado con borde negro.
4. Si conoces la fila y la cepa, escríbelas en el recuadro rojo de la ficha.
5. Con «Pasar a la siguiente al colocar» activado, el visor salta solo a la siguiente accesión sin posición (en orden de parcela, tipo y código). **Deshacer** revierte el último cambio.
6. «Ocultar las posiciones provisionales» deja en el mapa solo lo que ya está situado.

Lo que mapeas se guarda **en tu navegador** (no se pierde al cerrar la página). Para que lo vea todo el mundo:

1. Pulsa **Descargar CSV** (o **Copiar CSV**). Se genera `posiciones.csv` con las 3.517 accesiones y las columnas `codigo;nombre;parcela;fila;cepa;lat;lon;origen`.
2. En GitHub, entra en la carpeta `data` → **Add file → Upload files** → arrastra `posiciones.csv` → **Commit changes**. Si ya existía, se sustituye.
3. En un minuto la web publicada ya muestra esas posiciones. Recarga con Ctrl+F5 si no lo ves.

Para seguir otro día o en otro ordenador: **Importar CSV** carga un `posiciones.csv` en el navegador. El visor siempre lee automáticamente el `data/posiciones.csv` del repositorio y encima aplica tus cambios locales.

Si el IMIDRA os da el plano con fila/cepa o GPS, basta con rellenar ese mismo CSV y subirlo.

**Consejo práctico.** Con 3.517 accesiones, colocar una a una lleva tiempo. Si tenéis la fila y la cepa de cada accesión, basta con mapear el principio y el final de cada fila: el resto se puede calcular repartiendo las cepas a lo largo de la fila. Es una mejora fácil de añadir.

## 3. Comparar ortofotos_ disponibles

En **Comparar ortofotos**, activa la cortinilla:

- **A la izquierda** se ve el fondo activo, que eliges con el botón de capas del mapa (arriba a la derecha): Ortofoto PNOA, Satélite Esri, OpenStreetMap…
- **A la derecha** se ve la imagen elegida en el desplegable.
- Arrastra el círculo rojo (o usa las flechas del teclado) para mover el corte.

### Añadir la ortofoto de la Comunidad de Madrid (2022, 20 cm o 2023, 25 cm)

La Comunidad de Madrid publica sus ortofotos con licencia CC BY 4.0 en el catálogo de la IDEM: https://idem.comunidad.madrid/catalogocartografia (busca «vuelo 2023» o «vuelo 2022»).

1. Descarga la hoja que cubra El Encín (coordenadas aproximadas 40,526 N, 3,292 O).
2. En **QGIS** (gratis), ábrela y recórtala a la finca: *Ráster → Extracción → Cortar ráster por extensión*.
3. Genera las teselas: *Caja de herramientas de procesos → Generar teselas XYZ (directorio)*, zoom mínimo 16 y máximo 21, formato PNG o JPG, carpeta de salida `teselas/ortofoto_cm_2023`.
4. Sube la carpeta `teselas` a la raíz del repositorio (si son muchos archivos, usa GitHub Desktop; ver punto 5).
5. Copia `data/capas.ejemplo.json` como `data/capas.json`, deja la primera entrada (ya apunta a `teselas/ortofoto_cm_2023/{z}/{x}/{y}.png`) y borra las demás si no las usas.

La nueva imagen aparecerá en el botón de capas y en el desplegable de la cortinilla (`"comparar": true`).

El mismo procedimiento sirve para un **ortomosaico de dron** (RGB, NDVI, etc.).

## 4. Ortofoto propia y detección de filas de vid

- `ortofotos/fuente/` guarda los GeoTIFF recortados a la finca (por ahora, PNOA máxima actualidad, hoja 0535-4, julio de 2024, 25 cm).
- `teselas/pnoa_ma_2024/` son las teselas que usa el visor. Se generan con:
  ```bash
  python tools/teselas.py ortofotos/fuente/ORTOFOTO.tif teselas/NOMBRE 15 19
  ```
  y se declaran en `data/capas.json`, con sus metadatos, para que aparezcan en el botón de capas y en la cortinilla.
- `tools/filas_vid.py` detecta las filas de vid dentro de los bloques de viña (`data/bloques_vid.geojson`) y guarda puntos sobre ellas en `data/filas_detectadas.json`. Después, `tools/preparar_datos.py` reparte ahí las accesiones que aún no tienen posición real:
  ```bash
  pip install rasterio scipy scikit-image pyproj pillow
  python tools/filas_vid.py ortofotos/fuente/ORTOFOTO.tif
  python tools/preparar_datos.py
  ```
  Conviene usar la ortofoto en la que las cepas se distingan mejor (más vigor, verano).

## 5. Datos espectrales por accesión

Rellena `data/espectral_plantilla.csv` (`codigo;fecha;sensor;NDVI;NDRE;…`), guárdalo como `data/espectral.csv` y ejecuta `python tools/preparar_datos.py`. Cualquier columna aparece en la pestaña **Teledetección** de la ficha.

## 6. Seguir mejorando la herramienta

Para cambios frecuentes es más cómodo trabajar con copia local:

1. Instala **GitHub Desktop** (https://desktop.github.com) y **Visual Studio Code**.
2. En GitHub Desktop: *File → Clone repository* → elige `VID_IMIDRA`.
3. Edita los archivos con VS Code. Para probar en local, desde la carpeta del proyecto:
   ```bash
   python -m http.server 8000
   ```
   y abre http://localhost:8000. Abrir `index.html` con doble clic no funciona porque el navegador bloquea la lectura de los datos.
4. En GitHub Desktop escribe un resumen del cambio → **Commit to main** → **Push origin**. La web se actualiza sola en un minuto.

Ideas y errores se pueden apuntar en la pestaña **Issues** del repositorio.

### Qué hay en cada archivo

```
index.html                    estructura de la página
css/app.css                   estilos (guía web de la Comunidad de Madrid)
js/app.js                     mapa, filtros, buscador, ficha, cortinilla y mapeo manual
data/coleccion_vid.csv        resultado de la minería de fichas del IMIDRA
data/parcelas.geojson         linderos de las parcelas 5 y 15 (Catastro INSPIRE)
data/accesiones.json          lo que lee el visor (se genera con el script)
data/posiciones.csv           (opcional) posición real de cada accesión
data/posiciones_plantilla.csv plantilla vacía con los 3.517 códigos
data/espectral_plantilla.csv  plantilla de índices espectrales
data/capas.ejemplo.json       ejemplo de capas de ortofoto, dron o WMS
tools/preparar_datos.py       regenera data/accesiones.json
```

### Actualizar los datos de las fichas

Si repites la minería, sustituye `data/coleccion_vid.csv` y ejecuta:

```bash
python tools/preparar_datos.py
```

No necesita librerías externas. La regla que asigna cada accesión a una parcela está en `asignar_parcela()`: uva de mesa o pasas y vinifera de vino de fuera de España → parcela 5; el resto → parcela 15. Una parcela indicada en `posiciones.csv` tiene prioridad sobre la regla.

## Estilo visual

Sigue la guía de estilo web del portal de la Comunidad de Madrid: rojo `#d10002`, blanco y grises (`#333`, `#4a4848`, `#e4e4e4`, `#f5f5f5`), tipografía Montserrat, botones con radio de 8 px, altura de 50 px y texto en mayúsculas, pestañas activas en blanco sobre rojo, acordeones grises y pie rojo.

**Logotipos.** El visor no incluye el símbolo de la Comunidad de Madrid ni el logotipo del IMIDRA. Según el Manual de Identidad Corporativa, su uso en webs requiere la aprobación de la Dirección General de Medios de Comunicación. Cuando esté aprobado, pon los archivos en `img/` y añádelos dentro de `<div class="logos" id="logos">` en `index.html`, por ejemplo `<img src="img/logo-imidra.svg" alt="IMIDRA">`. Entonces podréis cambiar también el aviso del pie.

## Fuentes

- Fichas: Colección de Variedades de Vid de El Encín (IMIDRA, Comunidad de Madrid). https://www.comunidad.madrid/investigacion-agraria/coleccion-variedades-vid
- Parcelas: Dirección General del Catastro, servicio INSPIRE de parcelas catastrales (refs. 28005A01000005 y 28005A01000015).
- Ortofoto: PNOA © Instituto Geográfico Nacional (CC BY 4.0). Imagen satélite: © Esri, Maxar, Earthstar Geographics.
- En las accesiones «sin caracterizar» o «en curso» la información aún no está validada por el IMIDRA.
