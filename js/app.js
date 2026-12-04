/* Visor de la Colección de Variedades de Vid de El Encín (IMIDRA)
 * Lee data/accesiones.json (generado con tools/preparar_datos.py),
 * data/parcelas.geojson y, si existe, data/capas.json (capas de dron / satélite).
 */
{
  // ------------------------------------------------------------ utilidades
  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const fmt = (n) => n.toLocaleString("es-ES");
  const urlsDe = (v) => String(v || "").split("|").map((s) => s.trim()).filter((s) => /^https?:\/\//.test(s));

  // ------------------------------------------------------------ paletas
  const PALETAS = {
    _cat: {
      "Uva de vino": "#d10002", "Uva de mesa": "#e6a700", "Mesa y vino": "#cc0098",
      "Portainjerto": "#666632", "Silvestre": "#336601", "Híbrido productor directo": "#9900cc",
      "Otras Vitis spp.": "#567383",
    },
    "Color de la baya": {
      "Blanco": "#e6dc8c", "Negro": "#2b1b33", "Rojo": "#c0392b", "Rosado": "#f19bb0",
      "Gris": "#9a9a9a", "Negro-rojo": "#6d1a2a", "": "#c8c8c8",
    },
    "Fase de caracterización": { "caracterizada": "#018373", "en curso": "#e6a700", "sin caracterizar": "#999999" },
    _parcela: { "P5": "#155db3", "P15": "#018373" },
  };
  const EXTRA = ["#155db3", "#018373", "#560100", "#6734ff", "#016666", "#cc0098", "#666632", "#666666"];
  const colorDe = (campo, valor) => {
    const p = PALETAS[campo] || (PALETAS[campo] = {});
    if (!(valor in p)) p[valor] = EXTRA[Object.keys(p).length % EXTRA.length];
    return p[valor];
  };
  const etiqueta = (campo, v) => (campo === "_parcela" ? "Parcela " + v.slice(1) : v || "Sin dato");

  // ------------------------------------------------------------ estado
  let REG = [];             // registros
  let COLS = [];            // columnas originales
  let ESP_COLS = [];
  let FECHA = "";        // columnas de teledetección
  let colorPor = "_cat";
  const ocultos = new Set(); // valores ocultados desde la leyenda
  let seleccionado = null;

  // ------------------------------------------------------------ mapa
  const mapa = L.map("mapa", { preferCanvas: true, maxZoom: 22, zoomControl: true });
  const ortofoto = L.tileLayer.wms("https://www.ign.es/wms-inspire/pnoa-ma?", {
    layers: "OI.OrthoimageCoverage", format: "image/jpeg", maxZoom: 22,
    attribution: 'Ortofoto <a href="https://pnoa.ign.es/">PNOA</a> © IGN',
  });
  const osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 22, maxNativeZoom: 19, attribution: "© OpenStreetMap",
  });
  const esri = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 22, maxNativeZoom: 19, attribution: "Imagen satélite © Esri, Maxar, Earthstar Geographics",
  });
  const sinFondo = L.layerGroup();
  const catastro = L.tileLayer.wms("https://ovc.catastro.meh.es/Cartografia/WMS/ServidorWMS.aspx?", {
    layers: "Catastro", format: "image/png", transparent: true, maxZoom: 22, attribution: "© Catastro",
  });
  ortofoto.addTo(mapa);
  mapa.createPane("capas").style.zIndex = 300;   // capas temáticas por encima de cualquier fondo
  const capaAcc = L.layerGroup().addTo(mapa);
  const marcaSel = L.circleMarker([0, 0], { radius: 12, color: "#000", weight: 3, fill: false, interactive: false });
  const control = L.control.layers(
    { "Ortofoto PNOA (IGN)": ortofoto, "Satélite (Esri)": esri, "OpenStreetMap": osm, "Sin fondo": sinFondo },
    { "Accesiones": capaAcc, "Catastro (linderos)": catastro },
    { collapsed: true }
  );
  L.control.scale({ imperial: false }).addTo(mapa);
  mapa.setView([40.5257, -3.2922], 17);

  const radio = () => { const z = mapa.getZoom(); return z >= 21 ? 9 : z >= 20 ? 7 : z >= 19 ? 5 : z >= 18 ? 3.5 : 2.5; };
  mapa.on("zoomend", () => { const r = radio(); REG.forEach((r0) => r0.m.setRadius(r)); });

  // ------------------------------------------------------------ carga
  async function cargarJSON(url, alProgreso) {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(url + " → " + resp.status);
    if (!resp.body || !alProgreso) return resp.json();
    const lector = resp.body.getReader(); const trozos = []; let n = 0;
    for (;;) { const { done, value } = await lector.read(); if (done) break; trozos.push(value); n += value.length; alProgreso(n); }
    const todo = new Uint8Array(n); let o = 0; for (const t of trozos) { todo.set(t, o); o += t.length; }
    return JSON.parse(new TextDecoder().decode(todo));
  }

  async function iniciar() {
    const [datos, parcelas] = await Promise.all([
      cargarJSON("data/accesiones.json", (n) => { $("#cifras").innerHTML = `<li class="cargando">Cargando accesiones… ${(n / 1e6).toFixed(1)} MB</li>`; }),
      cargarJSON("data/parcelas.geojson"),
    ]);
    FECHA = datos.fecha || ""; COLS = datos.columnas; ESP_COLS = datos.espectral_cols || [];
    const nC = COLS.length;
    REG = datos.filas.map((f) => {
      const r = {}; COLS.forEach((c, i) => (r[c] = f[i] || ""));
      datos.meta.forEach((m, i) => (r[m] = f[nC + i]));
      r._esp = f[nC + datos.meta.length] || [];
      r._cod = r["Nº Accesión"];
      r._nombre = r["Nombre principal [Identificación]"] || r["Nombre local [Identificación]"] || r._cod;
      r._busca = norm([r._cod, r["Nombre principal [Identificación]"], r["Nombre local [Identificación]"], r["Sinonimias"]].join(" "));
      r._ssr = !!r["MD27"];
      return r;
    });

    // parcelas
    const capaParc = L.geoJSON(parcelas, {
      style: () => ({ color: "#d10002", weight: 3, fillOpacity: 0.03, dashArray: "8 5" }),
      onEachFeature: (f, l) => l.bindTooltip(`<b>${esc(f.properties.nombre)}</b><br>${esc(f.properties.contenido)}<br>${fmt(Math.round(f.properties.superficie_m2 / 100) / 100)} ha · Ref. ${esc(f.properties.refcat)}`, { sticky: true, className: "tt" }),
    }).addTo(mapa);
    capaParc.bringToBack();
    control.addOverlay(capaParc, "Parcelas de la colección");
    SUPER.push({ id: "parcelas", nombre: "Parcelas 5 y 15", capa: capaParc, activa: true });
    mapa.fitBounds(capaParc.getBounds(), { padding: [20, 20] });
    try {
      const bloques = await cargarJSON("data/bloques_vid.geojson");
      const capaBloq = L.geoJSON(bloques, {
        style: () => ({ color: "#ffffff", weight: 2, fill: false, dashArray: "2 4", interactive: false }),
      });
      control.addOverlay(capaBloq, "Bloques de viña detectados");
      SUPER.push({ id: "bloques", nombre: "Bloques de viña", capa: capaBloq, activa: false });
    } catch { /* sin bloques */ }

    // marcadores
    const r0 = radio();
    for (const r of REG) {
      r.m = L.circleMarker([+r._lat, +r._lon], { radius: r0, weight: 1, color: "#fff", fillOpacity: r._real ? 0.95 : 0.85 });
      r.m.bindTooltip(() => `${esc(r._nombre)} · ${esc(r._cod)}`, { className: "tt", direction: "top" });
      r.m.on("click", (e) => { L.DomEvent.stopPropagation(e); seleccionar(r, false); });
    }

    await cargarPosicionesCSV();
    aplicarEdicionesLocales();
    rellenarFiltros(); colorear(); aplicarFiltros(); cifras(); avisoPosiciones();
    await capasExtra();
    construirBarra();
    iniciarLidar();
    iniciarComparacion(); iniciarEdicion();
    desdeHash();
  }

  // ------------------------------------------------------------ capas de teledetección (opcional)
  async function capasExtra() {
    let lista = [];
    try { lista = await cargarJSON("data/capas.json"); } catch { return; }
    for (const c of lista || []) {
      let capa = null;
      const op = { opacity: c.opacidad ?? 1, maxZoom: 24, attribution: c.atribucion || "", ...(c.zoom_max ? { maxNativeZoom: c.zoom_max } : {}), ...(c.grupo === "capa" ? { pane: "capas" } : {}) };
      if (c.tipo === "xyz") capa = L.tileLayer(c.url, op);
      else if (c.tipo === "wms") capa = L.tileLayer.wms(c.url, { ...op, layers: c.capas, format: c.formato || "image/png", transparent: true });
      else if (c.tipo === "imagen" && c.bounds) capa = L.imageOverlay(c.url, c.bounds, op);
      if (!capa) continue;
      const metaExtra = { Fuente: c.atribucion || c.nombre || "Capa propia" };
      for (const [k, v] of Object.entries(c.metadatos || {})) metaExtra[k] = v;
      if (c.comparar && c.tipo !== "imagen") ORTOS.push({ id: "extra" + ORTOS.length, nombre: c.nombre || "Capa", meta: metaExtra, crear: () => (c.tipo === "xyz" ? L.tileLayer(c.url, { ...op, opacity: 1, pane: "comparar" }) : L.tileLayer.wms(c.url, { ...op, opacity: 1, pane: "comparar", layers: c.capas, format: c.formato || "image/jpeg" })) });
      control.addOverlay(capa, c.nombre || "Capa");
      if (c.grupo === "fondo") FONDOS.splice(FONDOS.length - 3, 0, { id: "f" + FONDOS.length, nombre: c.nombre_corto || c.nombre, capas: [ortofoto, capa], defecto: !!c.visible });
      else SUPER.push({ id: "c" + SUPER.length, nombre: c.nombre_corto || c.nombre, capa, activa: !!c.visible, leyenda: c.leyenda, opacidad: c.opacidad ?? 1 });
    }
  }

  // ------------------------------------------------------------ barra visible de imágenes y capas
  const FONDOS = [
    { id: "ign", nombre: "PNOA actual (IGN)", capas: [ortofoto] },
    { id: "esri", nombre: "Satélite", capas: [esri] },
    { id: "osm", nombre: "Mapa", capas: [osm] },
  ];
  const SUPER = [{ id: "acc", nombre: "Accesiones", capa: capaAcc, activa: true }, { id: "catastro", nombre: "Catastro", capa: catastro, activa: false }];
  let controlCapas = null;
  let fondoActual = null, opacidadCapas = 0.85;
  const LEYENDAS = {
    ndvi: { titulo: "NDVI", min: "-0,1", max: "0,6", grad: "linear-gradient(90deg,#a50026,#f46d43,#fee08b,#d9ef8b,#66bd63,#006837)", nota: "rojo: suelo / poco vigor · verde: vigor alto" },
    relieve: { titulo: "Relieve (sombreado)", min: "", max: "", grad: "linear-gradient(90deg,#000,#fff)", nota: "luz desde el noroeste" },
  };
  function marcarFondo(f) {
    fondoActual = f;
    document.querySelectorAll("#barraFondos button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.id === f.id));
    f.capas.slice(1).forEach((c) => c.bringToFront && c.bringToFront());
  }
  function elegirFondo(f) {
    for (const x of FONDOS) if (x !== f && x.grupo && mapa.hasLayer(x.grupo)) mapa.removeLayer(x.grupo);
    for (const x of FONDOS) for (const c of x.capas) if (!f.capas.includes(c) && mapa.hasLayer(c)) mapa.removeLayer(c);
    if (!mapa.hasLayer(f.grupo)) f.grupo.addTo(mapa);
    f.capas.forEach((c) => { if (!mapa.hasLayer(c)) c.addTo(mapa); });
    marcarFondo(f);
    mapa.fire("baselayerchange", { layer: f.grupo, name: f.nombre, manual: true });
  }
  function marcarCapa(x) {
    const b = document.querySelector(`#barraCapasExtra button[data-id="${x.id}"]`);
    if (b) b.setAttribute("aria-pressed", x.activa);
    if (x.activa && x.leyenda && x.capa.setOpacity) x.capa.setOpacity(opacidadCapas);
    pintarLeyendaCapas();
  }
  function pintarLeyendaCapas() {
    const activas = SUPER.filter((x) => x.activa && x.leyenda && LEYENDAS[x.leyenda]);
    $("#leyendaCapas").innerHTML = [...new Set(activas.map((x) => x.leyenda))].map((k) => {
      const l = LEYENDAS[k];
      return `<div class="ley-capa"><b>${esc(l.titulo)}</b><span class="ley-barra" style="background:${l.grad}"></span><span class="ley-ext"><span>${esc(l.min)}</span><span>${esc(l.max)}</span></span><small>${esc(l.nota)}</small></div>`;
    }).join("");
  }
  function construirBarra() {
    const bf = $("#barraFondos"), bc = $("#barraCapasExtra");
    bf.innerHTML = FONDOS.map((f) => `<button type="button" class="chip-btn" data-id="${esc(f.id)}" aria-pressed="false">${esc(f.nombre)}</button>`).join("");
    bc.innerHTML = SUPER.map((x) => `<button type="button" class="chip-btn capa" data-id="${esc(x.id)}" aria-pressed="${x.activa}">${esc(x.nombre)}</button>`).join("");
    bf.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => elegirFondo(FONDOS.find((f) => f.id === b.dataset.id))));
    bc.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
      const x = SUPER.find((y) => y.id === b.dataset.id);
      x.activa = !x.activa;
      if (x.activa) x.capa.addTo(mapa); else mapa.removeLayer(x.capa);
      marcarCapa(x);
    }));
    $("#opacidadCapas").addEventListener("input", (e) => {
      opacidadCapas = +e.target.value / 100;
      SUPER.forEach((x) => { if (x.leyenda && x.capa.setOpacity) x.capa.setOpacity(opacidadCapas); });
      if (lidarCapa && lidarCapa.setOpacity) lidarCapa.setOpacity(opacidadCapas);
    });
    SUPER.forEach((x) => { if (x.activa && !mapa.hasLayer(x.capa)) x.capa.addTo(mapa); if (!x.activa && mapa.hasLayer(x.capa)) mapa.removeLayer(x.capa); if (x.leyenda && x.capa.setOpacity) x.capa.setOpacity(opacidadCapas); });
    FONDOS.forEach((f) => { f.grupo = L.layerGroup(); });
    // selector de capas en la esquina del mapa, sincronizado con la barra
    const bases = {}, sobre = {};
    FONDOS.forEach((f) => (bases[f.nombre] = f.grupo));
    SUPER.forEach((x) => (sobre[x.nombre] = x.capa));
    controlCapas = L.control.layers(bases, sobre, { collapsed: true, position: "topright" }).addTo(mapa);
    mapa.on("baselayerchange", (e) => {
      if (e.manual) return;
      const f = FONDOS.find((y) => y.grupo === e.layer);
      if (!f) return;
      for (const x of FONDOS) for (const c of x.capas) if (!f.capas.includes(c) && mapa.hasLayer(c)) mapa.removeLayer(c);
      f.capas.forEach((c) => { if (!mapa.hasLayer(c)) c.addTo(mapa); });
      marcarFondo(f);
    });
    mapa.on("overlayadd overlayremove", (e) => {
      const x = SUPER.find((y) => y.capa === e.layer);
      if (x) { x.activa = e.type === "overlayadd"; marcarCapa(x); }
    });
    elegirFondo(FONDOS.find((f) => f.defecto) || FONDOS[0]);
    pintarLeyendaCapas();
  }

  // ------------------------------------------------------------ cifras y aviso
  function cifras() {
    const n = (f) => REG.filter(f).length;
    $("#cifras").innerHTML = [
      [fmt(REG.length), "accesiones"],
      [fmt(n((r) => r._parcela === "P5")), "parcela 5"],
      [fmt(n((r) => r._parcela === "P15")), "parcela 15"],
      [fmt(n((r) => r["Fase de caracterización"] === "caracterizada")), "caracterizadas"],
    ].map(([v, t]) => `<li><b>${v}</b>${t}</li>`).join("") +
      `<li><button type="button" id="verFotos"><b>${fmt(n((r) => r["Imagen"]))}</b>con foto · ver</button></li>`;
    $("#verFotos").onclick = () => { $("#fImg").checked = true; $("#filtros").open = true; aplicarFiltros(); $("#mapa").scrollIntoView({ behavior: "smooth", block: "center" }); };
    if (FECHA) $("#fecha").textContent = FECHA;
  }
  function avisoPosiciones() {
    const prov = REG.filter((r) => !r._real).length;
    const a = $("#aviso");
    if (!prov) { a.hidden = true; return; }
    a.hidden = false;
    a.innerHTML = `<button type="button" aria-label="Cerrar aviso">×</button><b>Posiciones provisionales.</b> ${fmt(prov)} accesiones aún no tienen su posición real: se muestran repartidas sobre las filas de vid detectadas en la ortofoto, dentro de la parcela que les corresponde por su uso. Puedes situarlas con el <b>mapeo manual</b> del panel o subiendo <code>data/posiciones.csv</code>.`;
    a.querySelector("button").onclick = () => (a.hidden = true);
  }

  // ------------------------------------------------------------ filtros
  const FILTROS = { fParcela: "_parcela", fCat: "_cat", fColor: "Color de la baya", fFase: "Fase de caracterización", fPais: "Pais de procedencia [Identificación]" };
  function rellenarFiltros() {
    for (const [id, campo] of Object.entries(FILTROS)) {
      if (id === "fParcela") continue;
      const cuenta = {}; REG.forEach((r) => { const v = r[campo] || ""; cuenta[v] = (cuenta[v] || 0) + 1; });
      const sel = $("#" + id);
      Object.entries(cuenta).sort((a, b) => b[1] - a[1]).forEach(([v, n]) => {
        const o = document.createElement("option"); o.value = v === "" ? "__vacio" : v; o.textContent = `${v || "Sin dato"} (${fmt(n)})`; sel.appendChild(o);
      });
    }
    Object.keys(FILTROS).concat(["fImg", "fSSR"]).forEach((id) => $("#" + id).addEventListener("change", aplicarFiltros));
    $("#colorPor").addEventListener("change", (e) => { colorPor = e.target.value; ocultos.clear(); colorear(); aplicarFiltros(); });
    $("#limpiar").addEventListener("click", () => {
      Object.keys(FILTROS).forEach((id) => ($("#" + id).value = "")); $("#fImg").checked = $("#fSSR").checked = false; ocultos.clear(); aplicarFiltros();
    });
  }
  function pasa(r, ignorarProv) {
    if (!ignorarProv && $("#edOcultar")?.checked && !r._real) return false;
    for (const [id, campo] of Object.entries(FILTROS)) {
      const v = $("#" + id).value; if (!v) continue;
      if ((v === "__vacio" ? "" : v) !== (r[campo] || "")) return false;
    }
    if ($("#fImg").checked && !r["Imagen"]) return false;
    if ($("#fSSR").checked && !r._ssr) return false;
    return true;
  }
  function aplicarFiltros() {
    const cuenta = {};
    let vis = 0;
    for (const r of REG) {
      const ok = pasa(r);
      const v = r[colorPor] || "";
      if (ok) cuenta[v] = (cuenta[v] || 0) + 1;
      const ver = ok && !ocultos.has(v);
      if (ver) { vis++; if (!capaAcc.hasLayer(r.m)) capaAcc.addLayer(r.m); }
      else if (capaAcc.hasLayer(r.m)) capaAcc.removeLayer(r.m);
    }
    if (seleccionado) { if (capaAcc.hasLayer(seleccionado.m)) marcaSel.addTo(mapa); else marcaSel.remove(); }
    leyenda(cuenta, vis);
  }
  function colorear() { for (const r of REG) r.m.setStyle({ fillColor: colorDe(colorPor, r[colorPor] || "") }); }
  function leyenda(cuenta, vis) {
    const titulo = $("#colorPor").selectedOptions[0].textContent;
    const filas = Object.entries(cuenta).sort((a, b) => b[1] - a[1]).map(([v, n]) =>
      `<button type="button" data-v="${esc(v)}" aria-pressed="${!ocultos.has(v)}"><i style="background:${colorDe(colorPor, v)}"></i>${esc(etiqueta(colorPor, v))}<small>${fmt(n)}</small></button>`).join("");
    const el = $("#leyenda");
    el.innerHTML = `<h3>${esc(titulo)} · ${fmt(vis)} visibles</h3>${filas || '<span class="nada">Ninguna accesión con estos filtros</span>'}`;
    el.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
      const v = b.dataset.v; ocultos.has(v) ? ocultos.delete(v) : ocultos.add(v); aplicarFiltros();
    }));
  }

  // ------------------------------------------------------------ buscador
  const q = $("#q"), sug = $("#sugerencias");
  let resultados = [], activo = -1;
  q.addEventListener("input", () => {
    const t = norm(q.value.trim());
    if (t.length < 2) { sug.hidden = true; return; }
    const partes = t.split(/\s+/);
    resultados = REG.filter((r) => partes.every((p) => r._busca.includes(p))).slice(0, 40);
    activo = -1;
    sug.innerHTML = resultados.length
      ? resultados.map((r, i) => `<li role="option" data-i="${i}">${esc(r._nombre)}<small>${esc(r._cod)} · ${esc(r._cat)} · Parcela ${esc(r._parcela.slice(1))}</small></li>`).join("")
      : '<li class="nada">Sin resultados</li>';
    sug.hidden = false;
  });
  sug.addEventListener("click", (e) => { const li = e.target.closest("li[data-i]"); if (li) elegir(+li.dataset.i); });
  q.addEventListener("keydown", (e) => {
    if (sug.hidden || !resultados.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault(); activo = (activo + (e.key === "ArrowDown" ? 1 : -1) + resultados.length) % resultados.length;
      sug.querySelectorAll("li").forEach((li, i) => li.setAttribute("aria-selected", i === activo));
      sug.children[activo]?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") { e.preventDefault(); elegir(Math.max(activo, 0)); }
    else if (e.key === "Escape") sug.hidden = true;
  });
  document.addEventListener("click", (e) => { if (!e.target.closest(".buscar")) sug.hidden = true; });
  function elegir(i) { const r = resultados[i]; if (!r) return; sug.hidden = true; q.value = r._nombre; seleccionar(r, true); }

  // ------------------------------------------------------------ selección y ficha
  function seleccionar(r, volar) {
    seleccionado = r;
    marcaSel.setLatLng(r.m.getLatLng()).addTo(mapa);
    if (volar) mapa.flyTo(r.m.getLatLng(), Math.max(mapa.getZoom(), 20), { duration: 0.8 });
    if (location.hash.slice(1) !== r._cod) history.replaceState(null, "", "#" + r._cod);
    ficha(r);
    if (window.matchMedia("(max-width:900px)").matches) $("#ficha").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function desdeHash() {
    const cod = decodeURIComponent(location.hash.slice(1)).toUpperCase().trim();
    let r = cod && REG.find((x) => x._cod === cod);
    const num = cod.match(/(\d+)\s*$/);
    if (!r && num && /BGVCAM|^\d+$/.test(cod)) r = REG.find((x) => x._cod === "ESP080-BGVCAM" + num[1].padStart(4, "0"));
    if (r && r !== seleccionado) seleccionar(r, true);
  }
  window.addEventListener("hashchange", desdeHash);

  const GRUPOS = {
    resumen: [
      ["Identificación", ["Nombre principal [Identificación]", "Nombre local [Identificación]", "Especie", "Color de la baya", "Utilización", "Pais de procedencia [Identificación]", "Fecha de adquisición"]],
      ["Datos pasaporte", ["Recolector (Institución)", "Recolector (Responsable)", "Origen de la recolecta", "Región", "Provincia", "Localidad"]],
      ["Caracterización", ["Fase de caracterización", "Comentarios el nombre local [Caracterización]", "Citada por García de los Salmones en 1914", "Apirenia", "Año de caracterización"]],
      ["Sinonimias", ["Sinonimias"]],
    ],
  };
  const SSR = ["MD27", "VMD5", "ZAG62", "VMD7", "VVS2", "ZAG79"];
  const DOCS = ["Morfología 1914", "Morfología 1956", "Documentación fotográfica 1956", "Documentación fotográfica 1984", "Documentación fotográfica 2000"];
  const limpiaEtq = (c) => c.replace(/\s*\[[^\]]*\]$/, "");

  function dl(pares) {
    const h = pares.filter(([, v]) => v).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("");
    return h ? `<dl class="campos">${h}</dl>` : "";
  }
  function tabResumen(r) {
    const h = GRUPOS.resumen.map(([g, cs]) => {
      const pares = cs.map((c) => [limpiaEtq(c), r[c]]).filter(([, v]) => v);
      return pares.length ? `<dl class="campos"><div class="grupo">${esc(g)}</div>${pares.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>` : "";
    }).join("");
    return h || '<p class="nada">Sin datos.</p>';
  }
  function tabMorfologia(r) {
    const i0 = COLS.indexOf("Morfología actualizada"), i1 = COLS.indexOf("Baya - peso de una baya");
    const cs = COLS.slice(i0, i1 + 1).filter((c) => !/^(Nombre local|Comentarios|Nombre principal) /.test(c));
    let grupo = "", out = "";
    for (const c of cs) {
      if (!r[c]) continue;
      const [org, desc] = c.includes(" - ") ? c.split(" - ") : ["General", c];
      if (org !== grupo) { grupo = org; out += `<div class="grupo">${esc(org)}</div>`; }
      out += `<dt>${esc(desc)}</dt><dd>${esc(r[c])}</dd>`;
    }
    return out ? `<dl class="campos">${out}</dl>` : '<p class="nada">Esta accesión aún no tiene descriptores morfológicos publicados.</p>';
  }
  function tabSSR(r) {
    if (!r._ssr) return '<p class="nada">Sin perfil de microsatélites publicado.</p>';
    return `<table class="ssr"><thead><tr><th>Locus</th><th>Alelos (pb)</th></tr></thead><tbody>${SSR.map((c) => `<tr><td>${esc(c)}</td><td>${esc(r[c] || "—")}</td></tr>`).join("")}</tbody></table>`;
  }
  function tabDocs(r) {
    const items = DOCS.flatMap((c) => urlsDe(r[c]).map((u) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(c)}</a></li>`));
    urlsDe(r["Imagen"]).forEach((u, i) => items.push(`<li><a href="${esc(u)}" target="_blank" rel="noopener">Imagen ${i + 1}</a></li>`));
    return items.length ? `<ul class="docs">${items.join("")}</ul>` : '<p class="nada">Sin documentación digitalizada.</p>';
  }
  function tabTele(r) {
    if (ESP_COLS.length && r._esp.some((v) => v !== "" && v != null)) return dl(ESP_COLS.map((c, i) => [c, r._esp[i]]));
    return `<p class="nada">No hay datos espectrales cargados para esta accesión.</p>
      <p class="nota">Para añadirlos, crea <code>data/espectral.csv</code> con una fila por accesión (<code>codigo;NDVI;NDRE;…</code>) y vuelve a ejecutar <code>tools/preparar_datos.py</code>. Los ortomosaicos de dron o satélite se añaden como capas en <code>data/capas.json</code>.</p>`;
  }
  const TABS = [["resumen", "Resumen", tabResumen], ["morf", "Morfología", tabMorfologia], ["ssr", "Microsatélites", tabSSR], ["docs", "Documentación", tabDocs], ["tele", "Teledetección", tabTele]];
  let tabActiva = "resumen";

  function ficha(r) {
    const chip = (campo, v) => `<span class="chip"><i style="background:${colorDe(campo, v)}"></i>${esc(etiqueta(campo, v))}</span>`;
    const ubic = r._manual ? "Mapeada a mano" + (r._campo ? " · " + esc(r._campo) : "") : r._campo ? esc(r._campo) : r._real ? "Posición GPS" : "Posición provisional";
    const img = urlsDe(r["Imagen"])[0];
    const el = $("#ficha");
    el.innerHTML = `
      <div class="cod">${esc(r._cod)}</div>
      <h2>${esc(r._nombre)}</h2>
      <div class="chips">${chip("_cat", r._cat)}${chip("_parcela", r._parcela)}${r["Color de la baya"] ? chip("Color de la baya", r["Color de la baya"]) : ""}${chip("Fase de caracterización", r["Fase de caracterización"])}<span class="chip">${ubic}</span></div>
      ${img ? `<figure class="foto"><img alt="Imagen de ${esc(r._nombre)}" loading="lazy" src="${esc(img)}"><figcaption>Imagen de la ficha del IMIDRA</figcaption></figure>` : ""}
      ${editando ? cajaEdicion(r) : ""}
      <div class="tabs" role="tablist">${TABS.map(([id, t]) => `<button type="button" role="tab" data-t="${id}" aria-selected="${id === tabActiva}">${t}</button>`).join("")}</div>
      <div id="tabCuerpo" class="tab-cuerpo" role="tabpanel"></div>
      <div class="acciones">
        <a class="btn" href="${esc(r["Enlace a la ficha"])}" target="_blank" rel="noopener">Ficha IMIDRA</a>
        <button type="button" class="btn btn-sec" id="centrar">Centrar en el mapa</button>
        <button type="button" class="btn btn-sec" id="copiar">Copiar enlace</button>
      </div>
      <p class="nota">Fuente: fichas públicas de la Colección de Variedades de Vid de El Encín (IMIDRA). En accesiones «sin caracterizar» o «en curso» la información no está validada.</p>`;
    const imgEl = el.querySelector(".foto img");
    if (imgEl) imgEl.onerror = () => imgEl.closest("figure").remove();
    const pintar = () => {
      el.querySelectorAll(".tabs button").forEach((b) => b.setAttribute("aria-selected", b.dataset.t === tabActiva));
      el.querySelector("#tabCuerpo").innerHTML = TABS.find((t) => t[0] === tabActiva)[2](r);
    };
    el.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => { tabActiva = b.dataset.t; pintar(); }));
    el.querySelector("#centrar").onclick = () => mapa.flyTo(r.m.getLatLng(), 21, { duration: 0.6 });
    el.querySelector("#copiar").onclick = async (e) => {
      try { await navigator.clipboard.writeText(location.href.split("#")[0] + "#" + r._cod); e.target.textContent = "Enlace copiado"; }
      catch { e.target.textContent = "No se pudo copiar"; }
    };
    pintar();
    if (editando) enlazarCajaEdicion(r);
  }

  // ================================================================ comparación de ortofotos
  // Cortinilla: a la izquierda la capa base activa; a la derecha la imagen elegida.
  mapa.createPane("comparar").style.zIndex = 250;
  // Metadatos de cada imagen: parte fija + consulta en el punto (servicios del IGN y Esri).
  const PNOA_PLAT = "Avión con cámara fotogramétrica digital (vuelo PNOA). El modelo de cámara de cada vuelo figura en los certificados de calibración del lote en pnoa.ign.es";
  const SENSORES = { WV01: "WorldView-1", WV02: "WorldView-2", WV03: "WorldView-3", WV04: "WorldView-4", GE01: "GeoEye-1", QB02: "QuickBird-2", IK01: "IKONOS", PNEO: "Pléiades Neo", PHR: "Pléiades" };
  // Consulta GetFeatureInfo (texto plano de MapServer) y devuelve todas las capas con todos sus atributos.
  async function infoWMS(url, capa, ll, n = 1) {
    const d = 0.0002;
    const q = `${url}service=WMS&version=1.1.1&request=GetFeatureInfo&layers=${capa}&query_layers=${capa}&srs=EPSG:4326&bbox=${ll.lng - d},${ll.lat - d},${ll.lng + d},${ll.lat + d}&width=11&height=11&x=5&y=5&info_format=text/plain&feature_count=${n}`;
    try {
      const t = await (await fetch(q)).text();
      const bloques = [];
      for (const parte of t.split(/^Layer '/m).slice(1)) {
        const capaN = parte.slice(0, parte.indexOf("'"));
        for (const f of parte.split(/Feature \d+:/).slice(1)) {
          const o = {}; for (const m of f.matchAll(/^\s*([\wáéíóúñ]+)\s*=\s*'([\s\S]*?)'\s*$/gim)) o[m[1]] = m[2].trim();
          if (Object.keys(o).length) bloques.push({ capa: capaN, o });
        }
      }
      return { bloques, q, ok: true };
    } catch { return { bloques: [], q, ok: false }; }
  }
  const ETQ = { FECHA: "Fecha", RESOLUCION: "Resolución (m)", Fecha: "Fecha", Res: "Resolución (m)", cod_vuelo: "Código de vuelo", nom_vuelo: "Nombre del vuelo",
    tipo: "Tipo de vuelo", descripcion: "Descripción del vuelo", "año": "Año", cod_fotograma_d: "Fotograma", pasada: "Pasada", fecha_fotograma: "Fecha del fotograma",
    nom_fichero: "Archivo del fotograma", id_copia_digital: "Id. copia digital", ruta_ftp: "Descarga del fotograma original" };
  const etq = (k) => ETQ[k] || k;
  const pnoaConsulta = (url, capa, anioFijo) => async (ll) => {
    const r = {}, todos = [];
    const a = await infoWMS(url, capa, ll);
    if (!a.ok) r["Fecha de captura"] = "No se pudo consultar (abre el enlace)";
    const o = (a.bloques[0] || {}).o || {};
    const fecha = o.FECHA || o.Fecha, res = o.RESOLUCION || o.Res;
    if (fecha) r["Fecha de captura"] = fecha;
    if (res) r["Resolución"] = `${String(res).replace(".", ",")} m/píxel (ortofoto)`;
    a.bloques.forEach((b) => todos.push(["Servicio de ortofoto · " + b.capa, b.o]));
    const anio = anioFijo || (String(fecha || "").match(/\d{4}/) || [])[0];
    let enlaceF = "";
    if (anio) {
      const f = await infoWMS("https://wms-fototeca.idee.es/fototeca?", "vuelo_pnoa_" + anio, ll);
      enlaceF = f.q;
      for (const b of f.bloques) {
        todos.push(["Fototeca CNIG · " + b.capa, b.o]);
        if (b.o.fecha_fotograma) r["Fecha de captura"] = `${b.o.fecha_fotograma} (fotograma)` + (fecha && !anioFijo ? ` · mosaico ${fecha}` : "");
        if (b.o.nom_vuelo) r["Vuelo"] = `${b.o.nom_vuelo} (${b.o.cod_vuelo || ""})`;
        if (b.o.cod_fotograma_d) r["Fotograma · pasada"] = `${b.o.cod_fotograma_d} · pasada ${b.o.pasada || "—"}`;
        if (b.o.descripcion) r["Descripción del vuelo"] = b.o.descripcion;
        if (b.o.ruta_ftp) r["Fotograma original"] = b.o.ruta_ftp;
      }
    }
    r.todos = todos; r.enlace = a.q; r.enlaceF = enlaceF;
    return r;
  };
  async function historialVuelos(ll) {
    const h = await infoWMS("https://wms-fototeca.idee.es/fototeca?", "infoVuelos", ll, 100);
    const v = h.bloques.map((b) => b.o).sort((x, y) => String(y["año"] || "").localeCompare(String(x["año"] || "")));
    return { v, q: h.q, ok: h.ok };
  }
  async function esriConsulta(ll) {
    const q = `https://services.arcgisonline.com/arcgis/rest/services/World_Imagery/MapServer/identify?geometry=${ll.lng},${ll.lat}&geometryType=esriGeometryPoint&sr=4326&layers=top&tolerance=1&mapExtent=${ll.lng - 0.01},${ll.lat - 0.01},${ll.lng + 0.01},${ll.lat + 0.01}&imageDisplay=400,400,96&returnGeometry=false&f=json`;
    try {
      const j = await (await fetch(q)).json();
      const a = (j.results || []).map((x) => x.attributes).find((x) => x && x["RESOLUTION (M)"] && x["RESOLUTION (M)"] !== "Null") || {};
      const fecha = String(a["DATE (YYYYMMDD)"] || "");
      const sens = a.DESCRIPTION || "";
      const todosE = (j.results || []).map((x) => ["Esri · " + (x.layerName || "capa"), Object.fromEntries(Object.entries(x.attributes || {}).filter(([k, v]) => v !== "Null" && k !== "Shape"))]);
      return {
        todos: todosE,
        "Plataforma / sensor": `Satélite ${SENSORES[sens] || sens || ""} (${a.SOURCE || "—"}, producto ${a.SOURCE_INFO || "—"})`,
        "Fecha de captura": /^\d{8}$/.test(fecha) ? `${fecha.slice(6)}/${fecha.slice(4, 6)}/${fecha.slice(0, 4)}` : "—",
        "Resolución": a["RESOLUTION (M)"] ? `${String(a["RESOLUTION (M)"]).replace(".", ",")} m/píxel` : "—",
        "Precisión posicional": a["ACCURACY (M)"] ? `± ${String(a["ACCURACY (M)"]).replace(".", ",")} m (no usar para mapear cepas)` : "—",
        enlace: q,
      };
    } catch { return { "Fecha de captura": "No se pudo consultar", enlace: q }; }
  }
  const ORTOS = [
    { id: "pnoa", nombre: "Ortofoto PNOA máxima actualidad (IGN)",
      meta: { Fuente: "IGN–CNIG · Plan Nacional de Ortofotografía Aérea", "Plataforma / sensor": PNOA_PLAT, Licencia: "CC BY 4.0 · PNOA © IGN" },
      consulta: pnoaConsulta("https://www.ign.es/wms-inspire/pnoa-ma?", "OI.MosaicElement"),
      crear: () => L.tileLayer.wms("https://www.ign.es/wms-inspire/pnoa-ma?", { pane: "comparar", layers: "OI.OrthoimageCoverage", format: "image/jpeg", maxZoom: 22 }) },
    { id: "esri", nombre: "Satélite (Esri World Imagery)",
      meta: { Fuente: "Esri World Imagery", Licencia: "Uso según condiciones de Esri; citar © Esri y proveedor" },
      consulta: esriConsulta,
      crear: () => L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { pane: "comparar", maxZoom: 22, maxNativeZoom: 19 }) },
    ...[2024, 2023, 2022, 2021, 2020, 2019, 2018, 2017, 2014, 2011, 2009, 2006].map((y) => ({ id: "pnoa" + y, nombre: "PNOA " + y + " (IGN)",
      meta: { Fuente: "IGN–CNIG · PNOA anual " + y, "Plataforma / sensor": PNOA_PLAT, Licencia: "CC BY 4.0 · PNOA © IGN" },
      consulta: pnoaConsulta("https://www.ign.es/wms/pnoa-historico?", "PNOA" + y, String(y)),
      crear: () => L.tileLayer.wms("https://www.ign.es/wms/pnoa-historico?", { pane: "comparar", layers: "PNOA" + y, format: "image/jpeg", maxZoom: 22 }) })),
    { id: "osm", nombre: "OpenStreetMap",
      meta: { Fuente: "OpenStreetMap (cartografía colaborativa)", "Plataforma / sensor": "No es una imagen: mapa dibujado por voluntarios", Licencia: "ODbL · © OpenStreetMap" },
      crear: () => L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { pane: "comparar", maxZoom: 22, maxNativeZoom: 19 }) },
  ];
  let capaDer = null, xCort = 0.5;
  const cort = document.createElement("div");
  cort.className = "cortinilla"; cort.hidden = true;
  cort.innerHTML = '<div class="cort-linea"></div><button type="button" class="cort-mango" aria-label="Arrastra para comparar">◀ ▶</button><span class="cort-etq izq"></span><span class="cort-etq der"></span>';
  function recortar() {
    const pane = mapa.getPane("comparar");
    if (!capaDer) { pane.style.clip = ""; return; }
    const t = mapa.getSize();
    const nw = mapa.containerPointToLayerPoint([0, 0]), se = mapa.containerPointToLayerPoint(t);
    const x = mapa.containerPointToLayerPoint([t.x * xCort, 0]).x;
    pane.style.clip = `rect(${nw.y}px, ${se.x}px, ${se.y}px, ${x}px)`;
    cort.style.left = (xCort * 100) + "%";
  }
  function idBase() {
    for (const [id, c] of [["pnoa", ortofoto], ["esri", esri], ["osm", osm]]) if (mapa.hasLayer(c)) return id;
    return "";
  }
  function nombreBase() {
    if (fondoActual) return fondoActual.nombre;
    const o = ORTOS.find((x) => x.id === idBase());
    return o ? o.nombre.replace(/ \(.*\)$/, "") : "Sin fondo";
  }
  // Tabla de metadatos: izquierda (fondo) y derecha (imagen comparada), consultados en el centro del mapa.
  let turnoInfo = 0;
  async function pintarInfo() {
    const caja = $("#compInfo");
    if (!caja || !$("#comparar").open) return;
    const izq = ORTOS.find((x) => x.id === idBase());
    const der = capaDer ? ORTOS.find((x) => x.id === $("#compDer").value) : null;
    const lados = [["Izquierda (fondo)", izq], ["Derecha", der]].filter(([, o]) => o);
    if (!lados.length) { caja.innerHTML = '<p class="ayuda">Elige un fondo de imagen en el botón de capas.</p>'; return; }
    const centro = mapa.getCenter(), turno = ++turnoInfo;
    const datos = lados.map(([lado, o]) => ({ lado, o, v: { Imagen: o.nombre, ...o.meta } }));
    let hist = null;
    const enl = (u, t) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`;
    const valor = (k, v) => /^https?:\/\//.test(String(v)) ? enl(v, /fotograma|ruta_ftp/i.test(k) ? "Descargar (GeoTIFF original)" : "Abrir") : esc(v);
    const dibujar = () => {
      const filas = ["Imagen", "Fuente", "Plataforma / sensor", "Vuelo", "Fecha de captura", "Fotograma · pasada", "Resolución", "Precisión posicional", "Descripción del vuelo", "Fotograma original", "Licencia"];
      const extra = [...new Set(datos.flatMap((d) => Object.keys(d.v)))].filter((k) => !filas.includes(k) && !["enlace", "enlaceF", "todos"].includes(k));
      caja.innerHTML = `<p class="ayuda">Datos de la imagen en el centro del mapa (${centro.lat.toFixed(5)}, ${centro.lng.toFixed(5)}). Mueve el mapa para consultar otro punto.</p>` +
        datos.map((d) => `<table class="meta"><caption>${esc(d.lado)}</caption><tbody>${filas.concat(extra).filter((k) => d.v[k]).map((k) => `<tr><th>${esc(k)}</th><td>${valor(k, d.v[k])}</td></tr>`).join("")}</tbody></table>` +
          (d.v.todos && d.v.todos.length ? `<details class="meta-todo"><summary>Todos los datos del servicio (${d.v.todos.reduce((n, [, o]) => n + Object.keys(o).length, 0)} campos)</summary>${d.v.todos.map(([t, o]) => `<table class="meta"><caption>${esc(t)}</caption><tbody>${Object.entries(o).map(([k, v]) => `<tr><th>${esc(etq(k))}</th><td>${valor(k, v)}</td></tr>`).join("")}</tbody></table>`).join("")}</details>` : "") +
          `<p class="meta-enl">${d.v.enlace ? enl(d.v.enlace, "Respuesta del servicio de imagen") : ""}${d.v.enlaceF ? " · " + enl(d.v.enlaceF, "Respuesta de la fototeca") : ""}</p>`).join("") +
        `<details class="meta-todo" ${hist && hist.v.length ? "" : ""}><summary>Todos los vuelos fotogramétricos sobre este punto${hist ? ` (${hist.v.length})` : " (consultando…)"}</summary>` +
        (hist ? (hist.v.length ? `<table class="meta vuelos"><thead><tr><th>Año</th><th>Vuelo</th><th>Tipo</th><th>Descripción</th></tr></thead><tbody>${hist.v.map((x) => `<tr><td>${esc(x["año"] || "")}</td><td>${esc(x.nom_vuelo || "")}<br><small>${esc(x.cod_vuelo || "")}</small></td><td>${esc(x.tipo || "")}</td><td>${esc(x.descripcion || "")}</td></tr>`).join("")}</tbody></table>` : `<p class="ayuda">No se pudo consultar la fototeca desde el navegador. ${enl(hist.q, "Abrir la consulta")}</p>`) : "") +
        `<p class="ayuda">Fuente: Fototeca digital del CNIG (infoVuelos).</p></details>` +
        `<p class="ayuda">El modelo de cámara de cada vuelo PNOA no se publica en estos servicios; figura en los certificados de calibración de cada lote en ${enl("https://pnoa.ign.es/pnoa-imagen/productos-disponibles", "pnoa.ign.es")}.</p>`;
    };
    historialVuelos(centro).then((h) => { if (turno === turnoInfo) { hist = h; dibujar(); } });
    dibujar();
    await Promise.all(datos.map(async (d) => { if (d.o.consulta) { d.v["Fecha de captura"] = "consultando…"; dibujar(); Object.assign(d.v, await d.o.consulta(centro)); } }));
    if (turno !== turnoInfo) return;
    dibujar();
    const fecha = (d) => d && d.v["Fecha de captura"] && !/consult|—|No se pudo/.test(d.v["Fecha de captura"]) ? " · " + d.v["Fecha de captura"].split(" (")[0] : "";
    const dI = datos.find((d) => d.o === izq), dD = datos.find((d) => d.o === der);
    if (capaDer) {
      cort.querySelector(".izq").textContent = "◀ " + nombreBase() + fecha(dI);
      cort.querySelector(".der").textContent = der.nombre.replace(/ \(.*\)$/, "") + fecha(dD) + " ▶";
    }
  }
  let tInfo = null;
  const pedirInfo = () => { clearTimeout(tInfo); tInfo = setTimeout(pintarInfo, 700); };
  function iniciarComparacion() {
    $(".mapa-caja").appendChild(cort);
    L.DomEvent.disableClickPropagation(cort);
    const sel = $("#compDer");
    sel.innerHTML = ORTOS.map((o) => `<option value="${esc(o.id)}">${esc(o.nombre)}</option>`).join("");
    const activar = () => {
      if (capaDer) { mapa.removeLayer(capaDer); capaDer = null; }
      if ($("#compOn").checked) {
        const o = ORTOS.find((x) => x.id === sel.value);
        capaDer = o.crear().addTo(mapa);
        cort.hidden = false;
        cort.querySelector(".izq").textContent = "◀ " + nombreBase();
        cort.querySelector(".der").textContent = o.nombre.replace(/ \(.*\)$/, "") + " ▶";
      } else cort.hidden = true;
      recortar(); pedirInfo();
    };
    $("#compOn").addEventListener("change", activar);
    sel.addEventListener("change", activar);
    mapa.on("move zoom zoomend resize viewreset baselayerchange", () => { recortar(); if (capaDer) cort.querySelector(".izq").textContent = "◀ " + nombreBase(); });
    mapa.on("moveend baselayerchange", pedirInfo);
    $("#comparar").addEventListener("toggle", pedirInfo);
    let arrastrando = false;
    const mover = (ev) => {
      if (!arrastrando) return;
      const r = $(".mapa-caja").getBoundingClientRect();
      xCort = Math.min(0.98, Math.max(0.02, (ev.clientX - r.left) / r.width));
      recortar();
    };
    const mango = cort.querySelector(".cort-mango");
    mango.addEventListener("pointerdown", (ev) => { arrastrando = true; mango.setPointerCapture(ev.pointerId); mapa.dragging.disable(); });
    mango.addEventListener("pointermove", mover);
    mango.addEventListener("pointerup", () => { arrastrando = false; mapa.dragging.enable(); });
    mango.addEventListener("keydown", (ev) => {
      if (ev.key === "ArrowLeft" || ev.key === "ArrowRight") { xCort = Math.min(0.98, Math.max(0.02, xCort + (ev.key === "ArrowLeft" ? -0.05 : 0.05))); recortar(); ev.preventDefault(); }
    });
  }

  // ================================================================ posiciones: CSV del repositorio
  function parseCSV(txt) {
    txt = txt.replace(/^﻿/, "");
    const lineas = txt.split(/\r?\n/).filter((l) => l.trim());
    if (!lineas.length) return [];
    const sep = (lineas[0].match(/;/g) || []).length >= (lineas[0].match(/,/g) || []).length ? ";" : ",";
    const partir = (l) => {   // respeta campos entre comillas que contienen el separador
      const out = []; let cur = "", q = false;
      for (let i = 0; i < l.length; i++) {
        const ch = l[i];
        if (q) { if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
        else if (ch === '"') q = true; else if (ch === sep) { out.push(cur); cur = ""; } else cur += ch;
      }
      out.push(cur); return out;
    };
    const cab = partir(lineas[0]).map((c) => c.trim().toLowerCase());
    return lineas.slice(1).map((l) => { const v = partir(l); const o = {}; cab.forEach((c, i) => (o[c] = (v[i] || "").trim())); return o; });
  }
  const numero = (v) => { const n = parseFloat(String(v || "").replace(",", ".")); return Number.isFinite(n) ? n : null; };
  function aplicarFila(r, p, manual) {
    const lat = numero(p.lat), lon = numero(p.lon);
    if (lat !== null && lon !== null && Math.abs(lat - 40.5257) < 0.05 && Math.abs(lon + 3.2922) < 0.05) {
      r._lat = lat; r._lon = lon; r._real = 1; r.m.setLatLng([lat, lon]);
    }
    r._fila = p.fila || ""; r._cepa = p.cepa || "";
    r._campo = [r._fila && "Fila " + r._fila, r._cepa && "Cepa " + r._cepa].filter(Boolean).join(" · ");
    const num = String(p.parcela || "").replace(/\D/g, "");
    if (num) r._parcela = "P" + parseInt(num, 10);
    if (manual) { r._manual = 1; r.m.setStyle({ color: "#000", weight: 2 }); }
  }
  let POS_REPO = 0;
  async function cargarPosicionesCSV() {
    try {
      const resp = await fetch("data/posiciones.csv", { cache: "no-cache" });
      if (!resp.ok) return;
      const idx = new Map(REG.map((r) => [r._cod, r]));
      for (const p of parseCSV(await resp.text())) {
        const r = idx.get((p.codigo || "").toUpperCase());
        if (r && (p.lat || p.fila || p.cepa)) { aplicarFila(r, p, false); POS_REPO++; }
      }
    } catch { /* sin archivo de posiciones */ }
  }

  // ================================================================ mapeo manual
  const CLAVE = "visorVidEncin.posiciones.v1";
  let EDIC = {};       // codigo -> {lat, lon, fila, cepa, parcela, t}
  let HIST = [];       // pila para deshacer: {cod, antes}
  let editando = false;
  const guardarLocal = () => { try { localStorage.setItem(CLAVE, JSON.stringify(EDIC)); } catch { /* navegador sin almacenamiento */ } };
  function aplicarEdicionesLocales() {
    try { EDIC = JSON.parse(localStorage.getItem(CLAVE) || "{}") || {}; } catch { EDIC = {}; }
    const idx = new Map(REG.map((r) => [r._cod, r]));
    for (const [cod, p] of Object.entries(EDIC)) { const r = idx.get(cod); if (r) aplicarFila(r, p, true); }
  }
  const ORDEN = () => REG.slice().sort((a, b) => (a._parcela + a._cat + a._cod).localeCompare(b._parcela + b._cat + b._cod));
  function contadorEdicion() {
    const n = Object.keys(EDIC).length;
    const real = REG.filter((r) => r._real).length;
    $("#edContador").textContent = `${fmt(n)} accesiones mapeadas a mano en este navegador · ${fmt(real)} de ${fmt(REG.length)} con posición real`;
  }
  function registrar(r, cambios) {
    HIST.push({ cod: r._cod, antes: EDIC[r._cod] ? { ...EDIC[r._cod] } : null, lat: r._lat, lon: r._lon, real: r._real, manual: r._manual, campo: r._campo, fila: r._fila, cepa: r._cepa });
    const base = EDIC[r._cod] || { lat: r._real ? r._lat : "", lon: r._real ? r._lon : "", fila: r._fila || "", cepa: r._cepa || "", parcela: r._parcela.slice(1) };
    EDIC[r._cod] = { ...base, ...cambios, t: new Date().toISOString() };
    aplicarFila(r, EDIC[r._cod], true);
    guardarLocal(); contadorEdicion(); avisoPosiciones();
    if ($("#edOcultar")?.checked) aplicarFiltros();
  }
  function colocar(r, latlng) {
    registrar(r, { lat: +latlng.lat.toFixed(7), lon: +latlng.lng.toFixed(7) });
    marcaSel.setLatLng(latlng);
    if ($("#edAuto").checked) siguiente(); else ficha(r);
  }
  function siguiente() {
    const lista = ORDEN().filter((r) => pasa(r, true));
    const i = seleccionado ? lista.indexOf(seleccionado) : -1;
    const sig = lista.slice(i + 1).concat(lista.slice(0, i + 1)).find((r) => !r._real);
    if (sig) seleccionar(sig, true);
    else $("#edMsg").textContent = "No quedan accesiones sin posición con los filtros actuales.";
  }
  function deshacer() {
    const h = HIST.pop(); if (!h) return;
    const r = REG.find((x) => x._cod === h.cod);
    if (h.antes) EDIC[h.cod] = h.antes; else delete EDIC[h.cod];
    Object.assign(r, { _lat: h.lat, _lon: h.lon, _real: h.real, _manual: h.manual, _campo: h.campo, _fila: h.fila, _cepa: h.cepa });
    r.m.setLatLng([h.lat, h.lon]);
    if (!h.manual) r.m.setStyle({ color: "#fff", weight: 1 });
    guardarLocal(); contadorEdicion(); avisoPosiciones(); seleccionar(r, false);
  }
  function csvPosiciones() {
    const q = (v) => { v = String(v ?? ""); return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const filas = [["codigo", "nombre", "parcela", "fila", "cepa", "lat", "lon", "origen"].join(";")];
    for (const r of ORDEN()) {
      const origen = r._manual ? "manual" : r._real ? "repositorio" : "";
      filas.push([r._cod, r._nombre, r._parcela.slice(1), r._fila || "", r._cepa || "", r._real ? r._lat : "", r._real ? r._lon : "", origen].map(q).join(";"));
    }
    return "﻿" + filas.join("\n") + "\n";
  }
  function cajaEdicion(r) {
    return `<div class="caja-ed">
      <p class="ed-tit">Mapeo manual</p>
      <p class="ed-txt">Pincha en el mapa (sobre la cepa en la ortofoto) para colocar <b>${esc(r._nombre)}</b>.</p>
      <div class="ed-campos">
        <label>Fila <input id="edFila" inputmode="numeric" value="${esc(r._fila || "")}"></label>
        <label>Cepa <input id="edCepa" inputmode="numeric" value="${esc(r._cepa || "")}"></label>
        <label>Parcela <select id="edParc"><option value="5">5</option><option value="15">15</option></select></label>
      </div>
    </div>`;
  }
  function enlazarCajaEdicion(r) {
    $("#edParc").value = r._parcela.slice(1);
    const guardarCampos = () => registrar(r, { fila: $("#edFila").value.trim(), cepa: $("#edCepa").value.trim(), parcela: $("#edParc").value });
    ["#edFila", "#edCepa", "#edParc"].forEach((s) => $(s).addEventListener("change", guardarCampos));
  }
  function iniciarEdicion() {
    contadorEdicion();
    const boton = $("#edToggle");
    boton.addEventListener("click", () => {
      editando = !editando;
      boton.textContent = editando ? "Terminar mapeo" : "Activar mapeo manual";
      boton.setAttribute("aria-pressed", editando);
      $(".mapa-caja").classList.toggle("editando", editando);
      $("#edHerr").hidden = !editando;
      if (editando && mapa.getZoom() < 20) mapa.setZoom(20);
      if (seleccionado) ficha(seleccionado);
    });
    mapa.on("click", (e) => {
      if (!editando) return;
      if (!seleccionado) { $("#edMsg").textContent = "Primero elige una accesión (búscala o pulsa «Siguiente sin posición»)."; return; }
      colocar(seleccionado, e.latlng);
    });
    $("#edSig").addEventListener("click", siguiente);
    $("#edOcultar").addEventListener("change", aplicarFiltros);
    $("#edDeshacer").addEventListener("click", deshacer);
    $("#edDescargar").addEventListener("click", () => {
      try {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([csvPosiciones()], { type: "text/csv;charset=utf-8" }));
        a.download = "posiciones.csv"; document.body.appendChild(a); a.click(); a.remove();
        $("#edMsg").textContent = "Descargado posiciones.csv. Súbelo a la carpeta data/ del repositorio.";
      } catch { $("#edMsg").textContent = "Este navegador no permite descargar aquí: usa «Copiar CSV»."; }
    });
    $("#edCopiar").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(csvPosiciones()); $("#edMsg").textContent = "CSV copiado. Pégalo en data/posiciones.csv del repositorio."; }
      catch { $("#edMsg").textContent = "No se pudo copiar al portapapeles."; }
    });
    $("#edImportar").addEventListener("change", async (ev) => {
      const f = ev.target.files[0]; if (!f) return;
      const idx = new Map(REG.map((r) => [r._cod, r])); let n = 0;
      for (const p of parseCSV(await f.text())) {
        const r = idx.get((p.codigo || "").toUpperCase());
        if (r && (p.lat || p.fila || p.cepa)) { EDIC[r._cod] = { lat: p.lat, lon: p.lon, fila: p.fila, cepa: p.cepa, parcela: p.parcela, t: new Date().toISOString() }; aplicarFila(r, EDIC[r._cod], true); n++; }
      }
      guardarLocal(); contadorEdicion(); avisoPosiciones(); ev.target.value = "";
      $("#edMsg").textContent = `${fmt(n)} posiciones importadas.`;
    });
    let confirmar = false;
    $("#edBorrar").addEventListener("click", (ev) => {
      if (!confirmar) { confirmar = true; ev.target.textContent = "Pulsa otra vez para confirmar"; setTimeout(() => { confirmar = false; ev.target.textContent = "Borrar mis cambios"; }, 4000); return; }
      EDIC = {}; HIST = []; guardarLocal(); location.reload();
    });
  }

  // ================================================================ capas LiDAR (GeoTIFF leído en el navegador)
  // Lee lidar/productos/capas.csv y carga cada GeoTIFF solo cuando se elige.
  const LIBS = [
    "https://cdn.jsdelivr.net/npm/proj4@2.11.0/dist/proj4.js",
    "https://cdn.jsdelivr.net/npm/georaster@1.6.0/dist/georaster.browser.bundle.min.js",
    "https://cdn.jsdelivr.net/npm/georaster-layer-for-leaflet@3.10.0/dist/v3/webpack/bundle/georaster-layer-for-leaflet.min.js",
  ];
  let libsListas = null;
  const cargarScript = (u) => new Promise((ok, mal) => { const s = document.createElement("script"); s.src = u; s.onload = ok; s.onerror = () => mal(new Error(u)); document.head.appendChild(s); });
  function cargarLibs() {
    if (!libsListas) libsListas = (async () => {
      for (const u of LIBS) await cargarScript(u);
      proj4.defs("EPSG:25830", "+proj=utm +zone=30 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs");
    })();
    return libsListas;
  }
  const PALETAS_R = {
    viridis: ["#440154", "#3b528b", "#21918c", "#5ec962", "#fde725"],
    ndvi: ["#a50026", "#f46d43", "#fee08b", "#d9ef8b", "#66bd63", "#006837"],
    terreno: ["#2b83ba", "#abdda4", "#ffffbf", "#fdae61", "#a6611a"],
    magma: ["#000004", "#51127c", "#b73779", "#fc8961", "#fcfdbf"],
    divergente: ["#2166ac", "#92c5de", "#f7f7f7", "#f4a582", "#b2182b"],
    gris: ["#111111", "#ffffff"],
    verdes: ["#f7fcf5", "#c7e9c0", "#74c476", "#238b45", "#00441b"],
    circular: ["#e41a1c", "#ff7f00", "#ffff33", "#4daf4a", "#377eb8", "#984ea3", "#e41a1c"],
  };
  function paletaDe(c) {
    const a = c.archivo;
    if (c.carpeta === "espectral") return a.startsWith("ndwi") ? "divergente" : a.startsWith("nir") ? "gris" : "ndvi";
    if (a.startsWith("mdt")) return "terreno";
    if (a.startsWith("sombreado") || a.startsWith("intensidad")) return "gris";
    if (a.startsWith("orientacion")) return "circular";
    if (a.startsWith("tpi")) return "divergente";
    if (a.startsWith("pendiente") || a.startsWith("rugosidad")) return "magma";
    if (a.startsWith("cobertura") || a.startsWith("estrato")) return "verdes";
    return "viridis";
  }
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  function colorPaleta(nombre, t) {
    const p = PALETAS_R[nombre].map(hex), x = Math.min(Math.max(t, 0), 1) * (p.length - 1), i = Math.min(Math.floor(x), p.length - 2), f = x - i;
    return `rgb(${p[i].map((v, k) => Math.round(v + (p[i + 1][k] - v) * f)).join(",")})`;
  }
  let lidarCapa = null, lidarInfo = null, CAPAS_LIDAR = [];
  async function iniciarLidar() {
    try {
      const t = await (await fetch("lidar/productos/capas.csv", { cache: "no-cache" })).text();
      CAPAS_LIDAR = parseCSV(t);
    } catch { return; }
    if (!CAPAS_LIDAR.length) return;
    const GR = { terreno: "Terreno", superficie: "Superficie", espectral: "Índices espectrales", estructura: "Estructura de la vegetación (1 m)" };
    const sel = $("#selLidar");
    sel.innerHTML = '<option value="">— Ninguna —</option>' + Object.entries(GR).map(([g, t]) =>
      `<optgroup label="${esc(t)}">${CAPAS_LIDAR.map((c, i) => c.carpeta === g ? `<option value="${i}">${esc(c.nombre)}</option>` : "").join("")}</optgroup>`).join("");
    $("#bcLidar").hidden = false;
    $("#lidarN").textContent = CAPAS_LIDAR.length;
    sel.addEventListener("change", () => mostrarLidar(sel.value === "" ? null : CAPAS_LIDAR[+sel.value]));
    mapa.on("mousemove", (e) => leerValor(e.latlng));
    mapa.on("click", (e) => leerValor(e.latlng));
  }
  async function mostrarLidar(c) {
    if (lidarCapa) { mapa.removeLayer(lidarCapa); if (controlCapas) controlCapas.removeLayer(lidarCapa); lidarCapa = null; }
    lidarInfo = null; pintarLeyendaLidar();
    if (!c) return;
    $("#leyendaLidar").innerHTML = `<div class="ley-capa"><b>${esc(c.nombre)}</b><small>Cargando ${esc(c.mb || "")} MB…</small></div>`;
    try {
      await cargarLibs();
      const buf = await (await fetch(`lidar/productos/${c.carpeta}/${c.archivo}`)).arrayBuffer();
      const gr = await parseGeoraster(buf);
      if (gr.projection === 25830 || !gr.projection) gr.projection = 25830;
      const f = parseFloat(String(c.factor).replace(",", ".")) || 1, nd = gr.noDataValue;
      const vals = gr.values[0], muestra = [];
      for (let r = 0; r < gr.height; r += 7) for (let k = 0; k < gr.width; k += 7) { const v = vals[r][k]; if (v !== nd && Number.isFinite(v)) muestra.push(v / f); }
      muestra.sort((a, b) => a - b);
      const q = (p) => muestra[Math.min(muestra.length - 1, Math.floor(p * muestra.length))];
      const pal = paletaDe(c);
      let vmin = q(0.02), vmax = q(0.98);
      if (pal === "circular") { vmin = 0; vmax = 360; }
      if (vmax <= vmin) vmax = vmin + 1;
      lidarInfo = { c, gr, f, nd, vmin, vmax, pal, valor: null };
      lidarCapa = new GeoRasterLayer({
        georaster: gr, opacity: opacidadCapas, resolution: 256, pane: "capas",
        pixelValuesToColorFn: (v) => (v[0] === nd || !Number.isFinite(v[0]) ? null : colorPaleta(pal, (v[0] / f - vmin) / (vmax - vmin))),
      });
      lidarCapa.addTo(mapa);
      if (controlCapas) controlCapas.addOverlay(lidarCapa, "LiDAR: " + c.nombre);
      pintarLeyendaLidar();
    } catch (err) {
      console.error(err);
      $("#leyendaLidar").innerHTML = `<div class="ley-capa"><b>${esc(c.nombre)}</b><small>No se pudo cargar la capa.</small></div>`;
    }
  }
  const fmtV = (v) => (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2)).replace(".", ",");
  function pintarLeyendaLidar() {
    const caja = $("#leyendaLidar");
    if (!lidarInfo) { caja.innerHTML = ""; return; }
    const { c, vmin, vmax, pal, valor } = lidarInfo;
    caja.innerHTML = `<div class="ley-capa ley-lidar"><b>${esc(c.nombre)}</b><span class="ley-barra" style="background:linear-gradient(90deg,${PALETAS_R[pal].join(",")})"></span>
      <span class="ley-ext"><span>${fmtV(vmin)}</span><span>${esc(c.unidades)}</span><span>${fmtV(vmax)}</span></span>
      <small>${esc(c.descripcion)} · resolución ${esc(c.resolucion_m)} m</small>
      <small class="ley-valor">${valor == null ? "Pasa el ratón o pincha en el mapa para ver el valor" : "Valor en el punto: <b>" + esc(valor) + "</b>"}</small></div>`;
  }
  function leerValor(ll) {
    if (!lidarInfo || typeof proj4 !== "function") return;
    const { gr, f, nd, c } = lidarInfo;
    const [x, y] = proj4("EPSG:4326", "EPSG:25830", [ll.lng, ll.lat]);
    const k = Math.floor((x - gr.xmin) / gr.pixelWidth), r = Math.floor((gr.ymax - y) / gr.pixelHeight);
    let txt = "fuera de la capa";
    if (r >= 0 && r < gr.height && k >= 0 && k < gr.width) {
      const v = gr.values[0][r][k];
      txt = v === nd || !Number.isFinite(v) ? "sin dato" : `${fmtV(v / f)} ${c.unidades.split(" ")[0]}`;
    }
    if (txt !== lidarInfo.valor) { lidarInfo.valor = txt; const e = document.querySelector(".ley-valor"); if (e) e.innerHTML = "Valor en el punto: <b>" + esc(txt) + "</b>"; }
  }

  iniciar().catch((err) => {
    console.error(err);
    $("#cifras").innerHTML = "<li>No se pudieron cargar los datos. Si abriste el archivo con doble clic, sírvelo con un servidor (ver README).</li>";
  });
}
