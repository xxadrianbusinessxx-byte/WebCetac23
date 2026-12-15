#!/usr/bin/env node
/**
 * test-plantilla-vista.mjs — suite pura de las plantillas de vista (PROMPT AG).
 *
 * QUÉ MIDE: `lib/escolar/plantilla/` — el catálogo cerrado de bloques, la
 *           validación (forma, límites, obligatorios, colores por superficie),
 *           la precedencia (materia > plantel > predeterminada), la
 *           interpolación de `{campo}`, el tamaño que cabe en una tabla, el
 *           orden de lectura, la autorización por rol y alcance, y el reductor
 *           del editor (rejilla, bordes, deshacer/rehacer, 50 pasos).
 * QUÉ ESCRIBE: nada. Carga los `.ts` directamente. No toca la base.
 * CÓMO SE EJECUTA: node scripts/test-plantilla-vista.mjs
 */
const P = await import("../lib/escolar/plantilla/plantilla-vista-puro.ts");
const PD = await import("../lib/escolar/plantilla/plantillas-predeterminadas-puro.ts");
const E = await import("../lib/escolar/plantilla/editor-plantilla-puro.ts");
const BO = await import("../lib/escolar/administracion/boleta-puro.ts");
const RG = await import("../lib/escolar/administracion/registro-parciales-puro.ts");

let pasadas = 0;
let fallos = 0;
function ok(nombre, cond, detalle = "") {
  if (cond) { pasadas++; console.log(`  ok  ${nombre}`); }
  else { fallos++; console.error(`  FALLA ${nombre} ${detalle}`); }
}
const eq = (a, b, nombre) =>
  ok(nombre, JSON.stringify(a) === JSON.stringify(b), `→ ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
const clone = (x) => JSON.parse(JSON.stringify(x));
/** ¿La validación truena con un mensaje que contiene este texto? */
const truenaCon = (vista, contenido, esperado) =>
  !P.validarPlantilla(vista, contenido).ok &&
  P.validarPlantilla(vista, contenido).errores.some((e) => e.mensaje.includes(esperado));

const bloque = (id, tipo, extra = {}) => ({
  id,
  tipo,
  estilo: {},
  opciones: {},
  ...extra,
});

/* ── 1) Las predeterminadas validan y tienen sus obligatorios ──────────── */
console.log("\npredeterminadas: forma");
for (const vista of P.VISTAS) {
  const r = P.validarPlantilla(vista, P.plantillaPredeterminada(vista));
  ok(`${vista} valida`, r.ok, r.ok ? "" : JSON.stringify(r.errores));
  const tipos = P.plantillaPredeterminada(vista).bloques.map((b) => b.tipo);
  const faltan = P.OBLIGATORIOS[vista].filter((t) => !tipos.includes(t));
  eq(faltan, [], `${vista} trae todos sus obligatorios`);
  ok(`${vista} es ${P.SUPERFICIE_DE_VISTA[vista]}`, P.SUPERFICIE_DE_VISTA[vista] === (vista === "boleta" || vista === "registro" ? "hoja" : "panel"));
}

/* ── 2) Catálogo cerrado y obligatorios ────────────────────────────────── */
console.log("\ncatálogo cerrado y obligatorios");
const boletaBase = clone(P.plantillaPredeterminada("boleta"));
const asistenciaBase = clone(P.plantillaPredeterminada("asistencia"));

ok(
  "un bloque de otra vista no entra",
  truenaCon("asistencia", {
    version: 1, vista: "asistencia",
    bloques: [...asistenciaBase.bloques, bloque("intruso", "tabla_materias")],
  }, "no existe en la vista asistencia"),
);
ok(
  "texto desconocido {ciclo} → error que nombra el campo",
  truenaCon("boleta", {
    ...boletaBase,
    bloques: boletaBase.bloques.map((b) =>
      b.id === "institucion" ? { ...b, opciones: { texto: "{ciclo}" } } : b),
  }, "El campo {ciclo} no existe"),
);

const sinLeyenda = clone(boletaBase);
sinLeyenda.bloques = sinLeyenda.bloques.filter((b) => b.tipo !== "leyenda");
ok(
  "borrar la leyenda rompe la plantilla",
  truenaCon("boleta", sinLeyenda, "obligatorio «leyenda»"),
);
const sinCurp = clone(boletaBase);
const datosSinCurp = sinCurp.bloques.find((b) => b.tipo === "datos_alumno");
datosSinCurp.opciones.campos = datosSinCurp.opciones.campos.filter((c) => c !== "curp");
ok(
  "datos_alumno sin CURP no valida",
  truenaCon("boleta", sinCurp, "siempre incluyen el nombre y la CURP"),
);

const leyendaEditada = clone(boletaBase);
leyendaEditada.bloques.find((b) => b.tipo === "leyenda").opciones = { texto: "cambió" };
ok("la leyenda no se edita", truenaCon("boleta", leyendaEditada, "La leyenda no se edita."));
const leyendaRecoloreada = clone(boletaBase);
leyendaRecoloreada.bloques.find((b) => b.tipo === "leyenda").estilo = { color: "#112233" };
ok("la leyenda no se recolorea", truenaCon("boleta", leyendaRecoloreada, "La leyenda no se recolorea."));
const leyendaChiquita = clone(boletaBase);
leyendaChiquita.bloques.find((b) => b.tipo === "leyenda").estilo = { tamano: "xs" };
ok("la leyenda no baja de sm", truenaCon("boleta", leyendaChiquita, "La leyenda no baja de tamaño sm."));

/* ── 3) Interpolación de textos ────────────────────────────────────────── */
console.log("\ninterpolación");
const camposBoleta = P.datosDeCampos("boleta", PD.DATOS_EJEMPLO.boleta);
eq(P.interpolar("{curp}", camposBoleta), "CURP DE EJEMPLO", "{curp} interpola");
eq(P.interpolar("Hola {nombre}", camposBoleta), "Hola ALUMNO DE EJEMPLO", "{nombre} interpola");
eq(P.interpolar("{nombre", camposBoleta), "{nombre", "{ sin cerrar queda tal cual");
eq(P.interpolar("<b>hola</b>", camposBoleta), "<b>hola</b>", "el texto se dibuja literal, nunca como HTML");
eq(P.interpolar("{desconocido}", camposBoleta), "{desconocido}", "campo ausente se queda como está");
eq(camposBoleta.curp, "CURP DE EJEMPLO", "datosDeCampos toma el campo de la respuesta");
eq(P.datosDeCampos("boleta", null).curp, "", "sin datos, los campos salen vacíos");

/* ── 4) Estilos por superficie ─────────────────────────────────────────── */
console.log("\nestilos por superficie");
ok("hoja: color «red» no entra", truenaCon("boleta", {
  ...boletaBase,
  bloques: boletaBase.bloques.map((b) =>
    b.id === "institucion" ? { ...b, estilo: { ...b.estilo, color: "red" } } : b),
}, "#rrggbb"));
ok("hoja: #1a2b3c sí entra", (() => {
  const p = clone(boletaBase);
  p.bloques.find((b) => b.id === "institucion").estilo.color = "#1a2b3c";
  return P.validarPlantilla("boleta", p).ok;
})());
ok("panel: #ffffff no entra", truenaCon("calificaciones", {
  ...clone(P.plantillaPredeterminada("calificaciones")),
  bloques: P.plantillaPredeterminada("calificaciones").bloques.map((b) =>
    b.id === "materia-titulo" ? { ...b, estilo: { ...b.estilo, color: "#ffffff" } } : b),
}, "En el panel el color es un token"));
ok("panel: «acento» sí entra", (() => {
  const p = clone(P.plantillaPredeterminada("calificaciones"));
  p.bloques.find((b) => b.id === "materia-titulo").estilo.color = "acento";
  return P.validarPlantilla("calificaciones", p).ok;
})());
eq(P.variableDeToken("texto"), "var(--oc-text)", "token texto");
eq(P.variableDeToken("acento"), "var(--oc-warn)", "token acento");
eq(P.variableDeToken("superficie"), "var(--oc-border)", "token superficie");
const cssHoja = P.estiloDeBloque({ tamano: "md", mayusculas: true, color: "#1a2b3c", fuente: "serif" }, "hoja");
eq(cssHoja.fontSize, "1.3cqw", "hoja: tamaño en cqw");
eq(cssHoja.color, "#1a2b3c", "hoja: color tal cual");
eq(cssHoja.textTransform, "uppercase", "mayúsculas");
eq(cssHoja.fontFamily, "Georgia, serif", "fuente serif");
const cssPanel = P.estiloDeBloque({ tamano: "md", color: "acento" }, "panel");
eq(cssPanel.fontSize, "1rem", "panel: tamaño en rem");
eq(cssPanel.color, "var(--oc-warn)", "panel: token a variable");

/* ── 5) Formas que no pasan ────────────────────────────────────────────── */
console.log("\nformas que no pasan");
ok("version 2 no entra", truenaCon("boleta", { ...boletaBase, version: 2 }, "La versión de la plantilla no es 1."));
ok("caja que se sale no entra", truenaCon("boleta", {
  ...boletaBase,
  bloques: boletaBase.bloques.map((b) =>
    b.id === "institucion" ? { ...b, caja: { x: 90, y: 11, ancho: 76, alto: 6 } } : b),
}, "La caja se sale de la hoja."));
ok("caja de 1 % no entra", truenaCon("boleta", {
  ...boletaBase,
  bloques: boletaBase.bloques.map((b) =>
    b.id === "institucion" ? { ...b, caja: { x: 20, y: 11, ancho: 1, alto: 6 } } : b),
}, "La caja mínima es de 2 %"));
ok("bloque de hoja sin caja no entra", truenaCon("boleta", {
  ...boletaBase,
  bloques: boletaBase.bloques.map((b) =>
    b.id === "institucion" ? { id: "institucion", tipo: "texto", estilo: {}, opciones: { texto: "x" } } : b),
}, "Todo bloque de la hoja necesita su caja."));
ok("caja en panel no entra", truenaCon("calificaciones", {
  ...clone(P.plantillaPredeterminada("calificaciones")),
  bloques: P.plantillaPredeterminada("calificaciones").bloques.map((b) =>
    b.id === "actividades" ? { ...b, caja: { x: 0, y: 0, ancho: 50, alto: 50 } } : b),
}, "La caja solo se usa en la hoja."));
ok("columnas 5 no entran", truenaCon("calificaciones", {
  ...clone(P.plantillaPredeterminada("calificaciones")),
  bloques: P.plantillaPredeterminada("calificaciones").bloques.map((b) =>
    b.id === "actividades" ? { ...b, columnas: 5 } : b),
}, "El ancho de un bloque del panel es 12, 8, 6 o 4."));
const cuarentaYUno = clone(boletaBase);
cuarentaYUno.bloques = [
  ...boletaBase.bloques,
  ...Array.from({ length: 35 }, (_, i) => bloque(`texto-${i}`, "texto", { opciones: { texto: "x" } })),
];
ok("41 bloques no entran", truenaCon("boleta", cuarentaYUno, "pasa de 40 bloques"));
ok("texto de 601 caracteres no entra", truenaCon("boleta", {
  ...boletaBase,
  bloques: boletaBase.bloques.map((b) =>
    b.id === "institucion" ? { ...b, opciones: { texto: "a".repeat(601) } } : b),
}, "pasa de 600 caracteres"));
const grande = clone(boletaBase);
// 40 bloques con texto de 600 caracteres y estilo adicional: con contenido
// legítimo no se llega a 32 KB, el tope existe para cortar lo que no es forma.
grande.bloques = [
  ...boletaBase.bloques,
  ...Array.from({ length: 40 - boletaBase.bloques.length }, (_, i) =>
    bloque(`texto-${i}`, "texto", {
      estilo: { extra: "x".repeat(500) },
      opciones: { texto: "a".repeat(600) },
    })),
];
ok("más de 32 KB no entra", truenaCon("boleta", grande, "KB"));
const repetido = clone(boletaBase);
repetido.bloques[1] = { ...repetido.bloques[1], id: "leyenda" };
ok("id repetido no entra", truenaCon("boleta", repetido, "está repetido"));
ok("imagen fuera de la lista no entra", truenaCon("boleta", {
  ...boletaBase,
  bloques: boletaBase.bloques.map((b) =>
    b.id === "logo-sep" ? { ...b, opciones: { archivo: "https://ejemplo.com/logo.png" } } : b),
}, "Elige una de las imágenes disponibles"));
eq(P.MAX_BYTES_PLANTILLA, 32 * 1024, "el tope de la app es 32 KB");
eq(P.MAX_BLOQUES, 40, "tope de bloques");
eq(P.PISO_TAMANO_TABLA, 0.8, "piso de letra de tabla");

/* ── 6) Precedencia al leer ────────────────────────────────────────────── */
console.log("\nprecedencia");
const plantillaMateria = clone(boletaBase);
plantillaMateria.bloques.find((b) => b.id === "institucion").opciones.texto = "{institucion} (materia)";
eq(
  P.resolverPlantilla({ vista: "boleta", materia: plantillaMateria, plantel: null }).origen,
  "materia",
  "la de la materia gana",
);
const plantillaPlantel = clone(boletaBase);
plantillaPlantel.bloques.find((b) => b.id === "institucion").opciones.texto = "{institucion} (plantel)";
eq(
  P.resolverPlantilla({ vista: "boleta", materia: plantillaMateria, plantel: plantillaPlantel }).origen,
  "materia",
  "materia > plantel",
);
eq(
  P.resolverPlantilla({ vista: "boleta", materia: null, plantel: plantillaPlantel }).origen,
  "plantel",
  "sin materia, la del plantel",
);
const rotaMateria = clone(P.plantillaPredeterminada("registro")); // es de la vista registro, no boleta
eq(
  P.resolverPlantilla({ vista: "boleta", materia: rotaMateria, plantel: plantillaPlantel }).origen,
  "plantel",
  "una de la vista equivocada se salta",
);
eq(
  P.resolverPlantilla({ vista: "boleta", materia: rotaMateria, plantel: null }).origen,
  "predeterminada",
  "si nada valida, la predeterminada",
);
const sinNada = P.resolverPlantilla({ vista: "boleta", materia: null, plantel: null });
eq(sinNada.origen, "predeterminada", "sin plantillas guardadas, la predeterminada");
ok(
  "una plantilla guardada que no valida no rompe la vista",
  P.resolverPlantilla({ vista: "boleta", materia: { version: 9, vista: "boleta", bloques: [] }, plantel: null }).ok !== false,
);

/* ── 7) Tablas que no caben y orden de lectura ─────────────────────────── */
console.log("\ntabla que no cabe y orden de lectura");
eq(P.tamanoQueCabe({ altoCaja: 40, filas: 10, tamanoPedido: 1.3 }), 1.3, "10 filas conservan su tamaño");
const bajado = P.tamanoQueCabe({ altoCaja: 40, filas: 30, tamanoPedido: 1.3 });
ok("30 filas bajan la letra", bajado < 1.3, `→ ${bajado}`);
ok("nunca baja del piso", P.tamanoQueCabe({ altoCaja: 10, filas: 100, tamanoPedido: 2 }) === P.PISO_TAMANO_TABLA, "piso 0.8");
eq(P.tamanoQueCabe({ altoCaja: 40, filas: 0, tamanoPedido: 1.3 }), 1.3, "sin filas, el tamaño pedido");

const desorden = [
  bloque("a", "linea", { caja: { x: 50, y: 10, ancho: 10, alto: 2 } }),
  bloque("b", "linea", { caja: { x: 5, y: 10, ancho: 10, alto: 2 } }),
  bloque("c", "linea", { caja: { x: 0, y: 2, ancho: 10, alto: 2 } }),
];
eq(P.ordenDeLectura(desorden).map((b) => b.id), ["c", "b", "a"], "orden por (y, x)");
const ordenBoleta = P.ordenDeLectura(P.plantillaPredeterminada("boleta").bloques);
eq(ordenBoleta[0].id, "logo-sep", "la boleta se lee primero por el logo");
eq(ordenBoleta[ordenBoleta.length - 1].id, "leyenda", "…y termina en la leyenda");

/* ── 8) Autorización por rol y alcance ─────────────────────────────────── */
console.log("\nautorización");
const AUT = P.autorizarEdicionPlantilla;
ok("maestro dueño de su materia sí", AUT({ rol: "maestro", alcance: "materia", esDuenoActivo: true }) === true);
ok("maestro en materia ajena no", AUT({ rol: "maestro", alcance: "materia", esDuenoActivo: false }) === false);
ok("maestro en la plantilla del plantel no", AUT({ rol: "maestro", alcance: "plantel", esDuenoActivo: true }) === false);
ok("directivo en materia ajena sí", AUT({ rol: "directivo", alcance: "materia", esDuenoActivo: false }) === true);
ok("Administración en materia ajena sí", AUT({ rol: "administracion", alcance: "materia", esDuenoActivo: false }) === true);
ok("Administración en la del plantel sí", AUT({ rol: "administracion", alcance: "plantel", esDuenoActivo: false }) === true);
for (const rol of ["alumno", "tutor", "tecnico", "servicio_escolar"]) {
  ok(`${rol} no edita nada`, AUT({ rol, alcance: "materia", esDuenoActivo: true }) === false && AUT({ rol, alcance: "plantel", esDuenoActivo: true }) === false);
}
ok("sin rol no edita", AUT({ rol: null, alcance: "materia", esDuenoActivo: true }) === false);

/* ── 9) Los textos de hoy viven en las predeterminadas ─────────────────── */
console.log("\nlos textos de hoy (paso 4 de la medición)");
const textosDe = (vista, datos) => {
  const campos = P.datosDeCampos(vista, datos);
  const mapa = {};
  for (const b of P.plantillaPredeterminada(vista).bloques) {
    if (b.tipo === "texto" && typeof b.opciones.texto === "string") mapa[b.id] = P.interpolar(b.opciones.texto, campos);
  }
  return mapa;
};
const textosBoleta = textosDe("boleta", PD.DATOS_EJEMPLO.boleta);
eq(textosBoleta["titulo-boleta"], BO.TITULO_BOLETA, "título de la boleta importado, no copiado");
eq(textosBoleta["institucion"], "CETAC PLANTEL DE EJEMPLO", "plantel interpolado");
eq(textosBoleta["cct"], "C.C.T. 26ECM0000X", "C.C.T. interpolado");
eq(textosBoleta["parcial"], "Parcial 1 (ejemplo) · del 5 de octubre al 8 de noviembre de 2026", "línea del parcial");
const tablaBoleta = P.plantillaPredeterminada("boleta").bloques.find((b) => b.tipo === "tabla_materias");
eq(tablaBoleta.opciones.rotuloMateria, "Materia", "rótulo Materia");
eq(tablaBoleta.opciones.rotuloCalificacion, "Calificación", "rótulo Calificación");
eq(tablaBoleta.opciones.rotuloPromedio, "Promedio general", "rótulo Promedio general");
eq(tablaBoleta.opciones.rotuloAsistencia, "Asistencia del parcial", "rótulo Asistencia del parcial");
eq(tablaBoleta.opciones.textoSinMaterias, "El grupo no tiene materias activas.", "boleta vacía");

const textosRegistro = textosDe("registro", PD.DATOS_EJEMPLO.registro);
eq(textosRegistro["titulo-registro"], RG.TITULO_REGISTRO, "título del registro importado");
eq(textosRegistro["linea"], "Parcial 1 · 3RO A · RH (ejemplo)", "línea del registro");
const tablaRegistro = P.plantillaPredeterminada("registro").bloques.find((b) => b.tipo === "tabla_registro");
eq(tablaRegistro.opciones.textoSinNotas, "Todavía no hay calificaciones cargadas.", "registro vacío");
const socio = P.plantillaPredeterminada("registro").bloques.find((b) => b.tipo === "tabla_socioemocional");
eq(socio.opciones.mostrarMarca, true, "la socioemocional lleva su marca");
eq(PD.DATOS_EJEMPLO.registro.socioemocional[0].celdas, ["AC", "AC", "NA"], "ejemplo con AC y NA");

const textosCal = textosDe("calificaciones", PD.DATOS_EJEMPLO.calificaciones);
eq(textosCal["materia-titulo"], "Materia de ejemplo", "el nombre de la materia interpola");
const titulos = {};
for (const b of P.plantillaPredeterminada("calificaciones").bloques) {
  if (typeof b.opciones.titulo === "string") titulos[b.id] = b.opciones.titulo;
}
eq(titulos, { actividades: "Actividades", evaluaciones: "Evaluaciones", resultado: "Resultado", "promedio-calculado": "Promedio calculado" }, "rótulos del panel de calificaciones");
const aviso = P.plantillaPredeterminada("calificaciones").bloques.find((b) => b.tipo === "aviso_sin_notas");
eq(aviso.opciones.texto, "Tu profesor aún no ha subido calificaciones de esta materia.", "aviso de la materia sin notas");

const asistenciaEj = PD.DATOS_EJEMPLO.asistencia;
const porParcial = P.plantillaPredeterminada("asistencia").bloques.find((b) => b.tipo === "desglose_parciales");
eq(porParcial.opciones.titulo, "Por parcial", "el desglose se llama «Por parcial»");
const tiposAsistencia = P.plantillaPredeterminada("asistencia").bloques.map((b) => b.tipo);
ok("asistencia trae resumen, desglose, leyenda, calendario y detalle",
  tiposAsistencia.join(",") === "resumen,desglose_parciales,leyenda_colores,calendario_mensual,detalle_dia",
  tiposAsistencia.join(","));
eq(asistenciaEj.dias.length, 22, "un mes de ejemplo con 22 días");
eq(asistenciaEj.dias.filter((d) => d.color === "verde").length, 14, "14 verdes");
eq(asistenciaEj.dias.filter((d) => d.color === "naranja").length, 2, "2 naranjas");
eq(asistenciaEj.dias.filter((d) => d.color === "rojo").length, 2, "2 rojos");
eq(asistenciaEj.dias.filter((d) => d.color === "pendiente").length, 2, "2 pendientes");
eq(asistenciaEj.dias.filter((d) => d.color === "sin_clase").length, 2, "2 sin clase");
eq(asistenciaEj.porcentaje, 78, "porcentaje coherente con los conteos");
eq(asistenciaEj.asistencias, 14, "asistencias");
eq(asistenciaEj.faltas, 4, "faltas");
eq(asistenciaEj.pendientes, 2, "pendientes");
ok("las notas de ejemplo van de 6 a 10", PD.DATOS_EJEMPLO.boleta.filas.every((f) => Number(f.calificacion) >= 6 && Number(f.calificacion) <= 10));

/* ── 10) El reductor del editor ────────────────────────────────────────── */
console.log("\nreductor del editor");
let ed = E.reducirEditor(E.editorVacio("boleta"), { tipo: "cargar", plantilla: clone(boletaBase) });
ok("cargar: sin cambios contra la base", !E.hayCambios(ed));
ok("cargar: historial vacío", ed.historial.length === 0);
ok("los bloques son copia, no la predeterminada", ed.plantilla.bloques !== P.plantillaPredeterminada("boleta").bloques);

const titulo = () => ed.plantilla.bloques.find((b) => b.id === "titulo-boleta");
ed = E.reducirEditor(ed, { tipo: "mover", id: "titulo-boleta", x: 12.7, y: 4 });
eq(titulo().caja.x, 13, "mover encaja en la rejilla de 1 %");
ed = E.reducirEditor(ed, { tipo: "guardado", plantilla: clone(ed.plantilla) });
ok("guardado: la base pasa a ser la plantilla, sin cambios", !E.hayCambios(ed));
ok("guardado: conserva el historial de deshacer", ed.historial.length === 1);
ed = E.reducirEditor(ed, { tipo: "mover", id: "titulo-boleta", x: 150, y: 4 });
eq(titulo().caja.x, 98, "mover no saca el bloque de la hoja (recorta al borde)");
ed = E.reducirEditor(ed, { tipo: "redimensionar", id: "titulo-boleta", caja: { x: 10.4, y: 20.6, ancho: 1, alto: 200 } });
eq(titulo().caja, { x: 10, y: 21, ancho: 2, alto: 79 }, "redimensionar: rejilla, mínimo y recorte");
ok("después de editar, sí hay cambios", E.hayCambios(ed));
const trasRedimensionar = ed.plantilla;
ed = E.reducirEditor(ed, { tipo: "deshacer" });
// La caja anterior es la del segundo mover: al llevar x a 98, el ancho quedó recortado al borde.
eq(titulo().caja, { x: 98, y: 4, ancho: 2, alto: 7 }, "deshacer regresa a la caja anterior");
ed = E.reducirEditor(ed, { tipo: "rehacer" });
eq(titulo().caja, trasRedimensionar.bloques.find((b) => b.id === "titulo-boleta").caja, "rehacer vuelve adelante");
ed = E.reducirEditor(ed, { tipo: "deshacer" });
ed = E.reducirEditor(ed, { tipo: "deshacer" });
ed = E.reducirEditor(ed, { tipo: "deshacer" });
ed = E.reducirEditor(ed, { tipo: "deshacer" });
eq(titulo().caja, { x: 20, y: 4, ancho: 76, alto: 7 }, "después de deshacer todo, la caja original");
ed = E.reducirEditor(ed, { tipo: "deshacer" });
ok("deshacer de más avisa", ed.aviso === "No hay nada que deshacer.");

for (let i = 0; i < E.MAX_PASOS + 1; i++) {
  ed = E.reducirEditor(ed, { tipo: "mover", id: "titulo-boleta", x: 5 + (i % 2), y: 4 });
}
eq(ed.historial.length, E.MAX_PASOS, "el paso 51 descarta el más viejo: quedan 50");

ed = E.reducirEditor(ed, { tipo: "duplicar", id: "titulo-boleta" });
ok("duplicar: id nuevo", ed.plantilla.bloques.some((b) => b.id === "texto-1"));
ok("duplicar lo selecciona", ed.seleccion === "texto-1");
const conDuplicado = ed;
ed = E.reducirEditor(ed, { tipo: "quitar", id: "texto-1" });
ok("quitar un bloque no obligatorio sí se puede", !ed.plantilla.bloques.some((b) => b.id === "texto-1"));
ed = conDuplicado;
const bloqueLeyenda = () => ed.plantilla.bloques.find((b) => b.tipo === "leyenda");
ed = E.reducirEditor(ed, { tipo: "quitar", id: "leyenda" });
ok("quitar un obligatorio se rechaza", bloqueLeyenda() !== undefined && ed.aviso === P.RAZON_OBLIGATORIO.leyenda);
ok("la razón lo dice en claro", ed.aviso.includes("documento oficial"));
ed = E.reducirEditor(ed, { tipo: "anadir", bloque: { ...clone(bloque("leyenda", "leyenda")), caja: { x: 0, y: 0, ancho: 5, alto: 5 } } });
ok("añadir con id que ya existe se rechaza", ed.aviso !== null && bloqueLeyenda() !== undefined);
ed = E.reducirEditor(ed, { tipo: "anadir", bloque: { ...clone(bloque("intruso", "resumen")), caja: { x: 0, y: 0, ancho: 5, alto: 5 } } });
ok("añadir un bloque de otra vista se rechaza", ed.aviso !== null && !ed.plantilla.bloques.some((b) => b.id === "intruso"));

ed = E.reducirEditor(E.editorVacio("calificaciones"), { tipo: "cargar", plantilla: clone(P.plantillaPredeterminada("calificaciones")) });
ed = E.reducirEditor(ed, { tipo: "mover", id: "actividades", x: 5, y: 5 });
ok("en el panel no se mueve libre", ed.aviso !== null && ed.plantilla.bloques.find((b) => b.id === "actividades").caja === undefined);
const antes = ed.plantilla.bloques.map((b) => b.id);
ed = E.reducirEditor(ed, { tipo: "reordenar", id: "aviso-sin-notas", indice: 0 });
eq(ed.plantilla.bloques[0].id, "aviso-sin-notas", "reordenar mueve el bloque en el panel");
ed = E.reducirEditor(ed, { tipo: "cambiarColumnas", id: "actividades", columnas: 4 });
eq(ed.plantilla.bloques.find((b) => b.id === "actividades").columnas, 4, "cambiar el ancho en el panel");
ed = E.reducirEditor(ed, { tipo: "cambiarColumnas", id: "logo-sep", columnas: 4 });
ok("el ancho se elige en el panel, no en la hoja", ed.aviso === "El ancho se elige en el panel, no en la hoja.");
ed = E.reducirEditor(ed, { tipo: "reordenar", id: "aviso-sin-notas", indice: 0 });
ed = E.reducirEditor(ed, { tipo: "reordenar", id: "aviso-sin-notas", indice: 0 });
eq(antes.length, ed.plantilla.bloques.length, "reordenar no cambia cuántos bloques hay");
ed = E.reducirEditor(ed, { tipo: "traerAlFrente", id: "actividades" });
ok("las capas no existen en el panel", ed.aviso === "Las capas solo existen en la hoja.");

ed = E.reducirEditor(E.editorVacio("boleta"), { tipo: "cargar", plantilla: clone(boletaBase) });
ed = E.reducirEditor(ed, { tipo: "traerAlFrente", id: "leyenda" });
eq(ed.plantilla.bloques.find((b) => b.tipo === "leyenda").capa, 1, "traer al frente sube la capa");
ed = E.reducirEditor(ed, { tipo: "enviarAtras", id: "leyenda" });
eq(ed.plantilla.bloques.find((b) => b.tipo === "leyenda").capa ?? 0, 0, "enviar atrás baja la capa");

/* ── Cierre ────────────────────────────────────────────────────────────── */
console.log(`\n${pasadas} pasaron, ${fallos} fallaron.`);
process.exit(fallos === 0 ? 0 : 1);
