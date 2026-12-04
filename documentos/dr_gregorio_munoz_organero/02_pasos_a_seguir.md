# 02 · Pasos a seguir

Hoja de ruta propuesta. Cada fase deja algo utilizable aunque las siguientes se retrasen.

## Fase 1 · Validación del visor (corto plazo)

**Objetivo:** que el contenido actual sea correcto y aprobado por el IMIDRA.

- [ ] Revisar el visor con el equipo de la colección: https://jf-floresriera.github.io/VID_IMIDRA/
- [ ] Validar o corregir el criterio de reparto entre parcela 5 y parcela 15.
- [ ] Confirmar si existen accesiones fuera de estas dos parcelas (otras parcelas, duplicados de seguridad, invernadero).
- [ ] Decidir si el repositorio y las coordenadas pueden ser públicos, o si conviene un repositorio privado.
- [ ] Consultar el uso de logotipos del IMIDRA y de la Comunidad de Madrid (requiere autorización de la Dirección General de Medios de Comunicación).

**Necesario del IMIDRA:** revisión del visor y criterio de organización de la colección en campo.

## Fase 2 · Georreferenciación de cada accesión

**Objetivo:** que cada punto del mapa esté en su cepa real. Es el paso que da valor a todo lo demás.

Hay tres vías, de menor a mayor esfuerzo:

1. **Plano de plantación existente.** Si el IMIDRA tiene un listado con parcela, fila y cepa de cada accesión, se carga directamente en `data/posiciones.csv`. Basta con levantar con GPS el inicio y el final de cada fila: las cepas intermedias se calculan con el marco de plantación.
2. **Levantamiento GNSS-RTK en campo.** Se toman las cabeceras de fila (o las cepas de referencia) con precisión centimétrica y se combinan con el listado de fila/cepa.
3. **Mapeo manual sobre ortofoto.** El visor ya lo permite. Con la ortofoto de 25 cm es viable a nivel de fila, pero lento y menos preciso a nivel de cepa.

**Necesario del IMIDRA:** plano o listado de plantación (formato libre: Excel, PDF o papel escaneado), marco de plantación y sentido de numeración de filas y cepas.

## Fase 3 · Imagen de alta resolución

**Objetivo:** disponer de imágenes donde cada cepa sea identificable.

- [x] Ortofoto PNOA máxima actualidad (25 cm) recortada a la finca. En las parcelas procede del vuelo PNOA_2024_CLM_N (julio de 2024).
- [x] Metadatos de vuelo en el visor: fotograma, pasada, fecha e historial de vuelos sobre la finca (Fototeca del CNIG).
- [ ] Ortofoto PNOA en falso color infrarrojo (25 cm) de la misma fecha.
- [ ] Serie histórica PNOA (2009–2024) para ver la evolución de la colección.
- [ ] **Vuelos de dron (1–3 cm/píxel)** del proyecto Agricultura 6.0, si existen sobre las parcelas 5 y 15. Ver [03 · Solicitud de datos](03_solicitud_datos_agricultura_6_0.md).
- [ ] Si no existen, planificar vuelos específicos en fechas fenológicas clave. Ver [04 · Recomendaciones](04_recomendaciones.md).

## Fase 4 · Variables por accesión

**Objetivo:** asociar a cada accesión medidas objetivas obtenidas de las imágenes y los sensores.

Con las posiciones (fase 2) y los ortomosaicos (fase 3) se extraen, para cada cepa o grupo de cepas de una accesión:

| Variable | Fuente | Interés |
|---|---|---|
| NDVI, NDRE, GNDVI | Multiespectral | Vigor y estado nutricional |
| Temperatura de dosel, CWSI | Térmico | Estado hídrico, tolerancia a sequía |
| Altura, volumen y superficie de copa | Fotogrametría RGB / LiDAR | Arquitectura de la planta |
| Firma espectral | Hiperespectral | Discriminación varietal, pigmentos |
| Fechas de brotación, floración, envero | Series temporales | Fenología, adaptación al cambio climático |

Los valores se guardan en `data/espectral.csv` y aparecen en la pestaña *Teledetección* de cada ficha.

## Fase 5 · Análisis y difusión

- Relacionar las variables de teledetección con la caracterización morfológica, los microsatélites y la fenología ya registrados en la colección.
- Identificar accesiones de interés (tolerancia a calor o sequía, ciclo corto o largo).
- Publicar resultados (congreso, artículo) y, si el IMIDRA lo considera, integrar el visor en la web institucional.

## Calendario orientativo

| Fase | Duración estimada | Depende de |
|---|---|---|
| 1 · Validación | 2–4 semanas | Revisión del IMIDRA |
| 2 · Georreferenciación | 1–3 meses | Plano de plantación o campaña GNSS |
| 3 · Imagen de alta resolución | Una campaña (primavera–verano) | Datos de Agricultura 6.0 o vuelos nuevos |
| 4 · Variables por accesión | 1–2 meses tras cada vuelo | Fases 2 y 3 |
| 5 · Análisis y difusión | Continuo | Fase 4 |
