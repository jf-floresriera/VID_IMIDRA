# 03 · Solicitud de datos al proyecto Agricultura 6.0

*Borrador de correo. Adaptar tratamiento, firma y datos de contacto antes de enviar.*

---

**Asunto:** Consulta sobre datos de dron y sensores en las parcelas de la Colección de Vid de El Encín

Estimado Dr. Muñoz Organero:

Le escribo en relación con el visor georreferenciado de la Colección de Variedades de Vid de El Encín que estoy desarrollando a partir de las fichas públicas de la colección (https://jf-floresriera.github.io/VID_IMIDRA/). El visor reúne en un mapa las 3.517 accesiones publicadas, con sus datos de identificación, caracterización, morfología y microsatélites, sobre las parcelas 5 y 15 del polígono 10.

Me consta que el IMIDRA desarrolla en El Encín el proyecto Agricultura 6.0, con drones y sensores. Para avanzar hacia el estudio de cada accesión en campo, le agradecería que me indicara si es posible acceder, o a quién debo dirigirme, para los siguientes datos.

**1. Posición de las accesiones**

- Plano o listado de plantación de la colección: parcela, fila y cepa de cada accesión.
- Marco de plantación, sentido de numeración de filas y cepas, y coordenadas de referencia si las hubiera.

**2. Vuelos de dron sobre las parcelas 5 y 15**

- Ortomosaicos RGB, multiespectrales, térmicos o hiperespectrales.
- Modelos digitales de superficie o nubes de puntos.
- Para cada vuelo: fecha y hora, sensor, altura de vuelo, resolución (cm/píxel), sistema de referencia, puntos de apoyo y método de calibración radiométrica.

**3. Sensores y otras variables**

- Sensores de suelo (humedad, temperatura, pH, nutrientes) y su ubicación.
- Datos de la estación meteorológica de la finca.
- Registros fenológicos (brotación, floración, envero, maduración) y de producción por accesión.
- Información del gemelo digital u otras capas que puedan relacionarse con las accesiones.

**4. Condiciones de uso**

- Licencia o condiciones de uso de los datos y forma de citar al IMIDRA.
- Si las coordenadas de las cepas pueden publicarse o deben mantenerse en un repositorio privado.

Si no existieran vuelos sobre estas parcelas, me gustaría proponerle planificar uno o varios en fechas fenológicas clave. Adjunto una propuesta en el documento de recomendaciones (`04_recomendaciones.md`).

Quedo a su disposición para presentarle el visor cuando le resulte conveniente.

Reciba un cordial saludo,

______________________________
Nombre y apellidos
Correo electrónico · Teléfono

---

### Formato preferido de entrega (para facilitar la integración)

| Dato | Formato | Sistema de referencia |
|---|---|---|
| Ortomosaicos | GeoTIFF (preferible COG) | ETRS89 / UTM 30N (EPSG:25830) |
| Plano de plantación | Excel o CSV (`codigo; parcela; fila; cepa`) | — |
| Coordenadas de cepas o cabeceras | CSV o shapefile | EPSG:25830 o WGS84 |
| Sensores y meteorología | CSV con fecha y hora | Coordenadas del sensor |
