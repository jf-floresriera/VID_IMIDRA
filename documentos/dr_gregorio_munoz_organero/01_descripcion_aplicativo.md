# 01 · Descripción del aplicativo

## Objetivo

Disponer de un **mapa interactivo de la Colección de Variedades de Vid de El Encín** en el que cada accesión aparezca en su lugar de la finca. Al pinchar sobre ella se consulta su ficha completa. El objetivo a medio plazo es cruzar esa información con datos de teledetección (dron, multiespectral, hiperespectral, térmico) para estudiar cada accesión en campo.

## Qué hace hoy

| Función | Descripción |
|---|---|
| Mapa de la finca | Ortofoto PNOA del IGN, linderos de Catastro y las parcelas 5 y 15 del polígono 10 |
| Accesiones en el mapa | 3.517 puntos, coloreables por uso/tipo, color de baya, fase de caracterización o parcela |
| Ficha de cada accesión | Pestañas de Resumen (identificación, pasaporte, caracterización y sinonimias), Morfología, Microsatélites, Documentación y Teledetección, con enlace a la ficha oficial del IMIDRA |
| Búsqueda y filtros | Por código, nombre principal, nombre local o sinonimia; filtros por parcela, uso, color de baya, fase, país, imagen y microsatélites |
| Comparación de imágenes | Cortinilla para comparar dos imágenes (PNOA máxima actualidad, PNOA anual 2006–2024, satélite e imágenes propias como vuelos de dron), con los metadatos de cada una en el punto consultado: vuelo, fotograma, pasada, fecha, resolución, sensor y enlace al fotograma original, además del historial de vuelos fotogramétricos sobre la finca desde 1952 |
| Mapeo manual | Permite colocar cada accesión sobre la ortofoto con un clic, anotar fila y cepa y exportar el resultado a CSV |
| Enlace por accesión | Cada accesión tiene una dirección propia, por ejemplo `…/VID_IMIDRA/#ESP080-BGVCAM0806` |

## Origen de los datos

| Dato | Fuente | Observaciones |
|---|---|---|
| Fichas de accesiones | Buscador público de la Colección de Variedades de Vid de El Encín (comunidad.madrid) | Descarga automatizada de las 3.517 fichas publicadas, con 95 campos cada una |
| Linderos de parcela | Dirección General del Catastro, servicio INSPIRE | Parcelas 28005A01000005 (10,1 ha) y 28005A01000015 (9,4 ha) |
| Ortofotos | PNOA © IGN (CC BY 4.0) | Máxima actualidad 2023/2024 a 25 cm; serie histórica desde 2004 |
| Posiciones en campo | Pendiente | Ver [02 · Pasos a seguir](02_pasos_a_seguir.md) |

### Cifras de la colección según las fichas publicadas

| Concepto | Accesiones |
|---|---|
| Total | 3.517 |
| *Vitis vinifera* subsp. *vinifera* | 1.857 |
| Híbridos portainjertos | 838 |
| *Vitis vinifera* subsp. *sylvestris* | 648 |
| Híbridos productores directos | 71 |
| Otras especies de *Vitis* y géneros afines | 103 |
| Caracterizadas / en curso / sin caracterizar | 992 / 945 / 1.580 |
| Con perfil de microsatélites (6 loci) | 860 |
| Con descriptores morfológicos | 867 |
| Con imagen en la ficha | 434 |
| Con documentación fotográfica de 1956 | 678 |

## Reparto entre parcelas (provisional)

Sin el plano de plantación, el reparto se ha hecho con este criterio:

- **Parcela 5 (uva de mesa y variedades extranjeras):** *V. vinifera* de uso mesa o pasas, y *V. vinifera* de vino con país de procedencia distinto de España. Son **905 accesiones**.
- **Parcela 15 (uva de vino, portainjertos, silvestres y variedades comerciales):** el resto. Son **2.612 accesiones**.

Este criterio es una interpretación y **debe validarse con el IMIDRA**.

## Cómo está construido

- **Web estática** (HTML, CSS y JavaScript con la librería Leaflet). No requiere servidor ni base de datos y se publica gratis con GitHub Pages.
- **Estilo visual** según la guía de estilo web del portal de la Comunidad de Madrid (rojo `#d10002`, blanco y grises, tipografía Montserrat). **No incluye logotipos institucionales**, que requieren autorización.
- **Datos en archivos abiertos** (CSV, JSON y GeoJSON) en la carpeta `data/`, editables sin programar:
  - `posiciones.csv`: posición de cada accesión (código, parcela, fila, cepa, latitud, longitud).
  - `espectral.csv`: índices por accesión (NDVI, NDRE, temperatura…), que aparecen en la pestaña *Teledetección*.
  - `capas.json`: ortomosaicos de dron u otras imágenes para superponer y comparar.
- **Código abierto y versionado** en GitHub. Cada cambio queda registrado y puede revertirse.

## Limitaciones actuales

1. **Posiciones provisionales:** las accesiones no están aún en su cepa real.
2. **Resolución de la imagen:** la ortofoto pública es de 25 cm/píxel. Distingue filas, pero no cepas individuales ni su respuesta espectral.
3. **Información no validada:** en las accesiones «sin caracterizar» o «en curso», el propio buscador del IMIDRA advierte de que la información no está validada.
4. **Fichas publicadas frente a colección total:** la web del IMIDRA habla de unas 3.900 accesiones, y el buscador público ofrece 3.517.
5. **Repositorio público:** todo lo que se suba es visible. Conviene decidir antes si las coordenadas de cada cepa pueden ser públicas.
