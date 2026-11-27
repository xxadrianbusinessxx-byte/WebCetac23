#!/usr/bin/env node
/**
 * test-registro-parciales.mjs — suite pura del registro de calificaciones por
 * parcial (PROMPT AD, 2026-11-26).
 *
 * QUÉ MIDE: `lib/escolar/administracion/registro-parciales-puro.ts`:
 *   · de qué grupo es cada hoja;
 *   · qué materia y qué parcial es cada columna, con las celdas combinadas;
 *   · qué vale cada celda (5–10 en las normales, AC/NA en la socioemocional);
 *   · las CURPs no inscritas y las repetidas;
 *   · los límites del libro;
 *   · el documento del alumno, con los promedios en vivo y los parciales visibles.
 * QUÉ ESCRIBE: nada. Carga el `.ts` directamente. No toca la base.
 * CÓMO SE EJECUTA: node scripts/test-registro-parciales.mjs
 *
 * El libro de aquí es SINTÉTICO: tiene la forma del real y CURPs que cumplen el
 * formato pero no son de nadie. El libro real nunca entra al repo.
 */
const R = await import("../lib/escolar/administracion/registro-parciales-puro.ts");

let pasadas = 0;
let fallos = 0;
function ok(nombre, cond, detalle = "") {
  if (cond) { pasadas++; console.log(`  ok  ${nombre}`); }
  else { fallos++; console.error(`  FALLA ${nombre} ${detalle}`); }
}
const eq = (a, b, nombre) =>
  ok(nombre, JSON.stringify(a) === JSON.stringify(b), `→ ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);

/* ── El ciclo sintético ─────────────────────────────────────────────────── */
const grupos = [
  { id: "g-1a", grado: "1RO", grupo: "A", carreraClave: "" },
  { id: "g-3a-rh", grado: "3RO", grupo: "A", carreraClave: "RH" },
  { id: "g-3b-rh", grado: "3RO", grupo: "B", carreraClave: "RH" },
  { id: "g-3a-meca", grado: "3RO", grupo: "A", carreraClave: "MECATRONICA" },
];
const parciales = [
  { id: "p1", numero: 1, nombre: "Parcial 1" },
  { id: "p2", numero: 2, nombre: "Parcial 2" },
  { id: "p3", numero: 3, nombre: "Parcial 3" },
];
const C1 = "AAAA100101HQTXXXA1";
const C2 = "BBBB100202MQTXXXA2";
const C3 = "CCCC100303HQTXXXA3";
const inscritas = new Map([
  ["g-3b-rh", new Set([C1, C2])],
  ["g-1a", new Set([C1])],
  ["g-3a-meca", new Set([C1])],
]);
const ctx = { grupos, parciales, inscritas };

/**
 * Una hoja con la forma del libro. `materias` = [[nombre, columnas]]: cada materia
 * ocupa sus columnas, con el nombre solo en la primera (celda combinada).
 */
function hoja({ nombre = "3RHB", semestre = "TERCERO", carrera = "RECURSOS HUMANOS", letra = "B", materias, alumnos }) {
  const fila5 = [null, null, null];
  const fila6 = [null, null, null];
  for (const [m, cols] of materias) {
    cols.forEach((c, i) => { fila5.push(i === 0 ? m : null); fila6.push(c); });
  }
  return {
    nombre,
    celdas: [
      [],
      ["SEMESTRE: ", null, semestre],
      ["CARRERA:", null, carrera],
      ["GRUPO: ", null, letra],
      ["No.", "NOMBRE", "CURP", ...fila5.slice(3)],
      fila6,
      ...alumnos.map((a, i) => [i + 1, a[0], a[1], ...a.slice(2)]),
    ],
  };
}
const P3 = ["PARCIAL 1", "PARCIAL 2", "PARCIAL 3"];
const MATERIAS = [["Inglés III", P3], ["Conciencia Histórica II", P3], ["Socioemocionales", P3]];

/* ── 1) De qué grupo es la hoja ────────────────────────────────────────── */
console.log("\ngrupo de la hoja");
const g = (o) => R.resolverGrupoDeHoja(hoja({ materias: MATERIAS, alumnos: [], ...o }), grupos);
eq(g({}).grupo?.id, "g-3b-rh", "3RHB → 3RO B RH");
eq(g({ carrera: "MECATRÓNICA", letra: "A" }).grupo?.id, "g-3a-meca", "MECATRÓNICA con acento → 3RO A MECATRONICA");
eq(g({ semestre: "PRIMERO", carrera: "", letra: "A" }).grupo?.id, "g-1a", "1º sin carrera → 1RO A");
ok("SEGUNDO (como traía mal 3RHB) no resuelve: no hay 2DO B RH", g({ semestre: "SEGUNDO" }).ok === false);
ok("un semestre que no existe se rechaza", g({ semestre: "SEPTIMO" }).ok === false);
ok("una carrera desconocida se rechaza", g({ carrera: "ENFERMERIA" }).ok === false);
ok("sin letra se rechaza", g({ letra: "" }).ok === false);
{
  const dobles = [...grupos, { id: "g-3b-rh-2", grado: "3RO", grupo: "B", carreraClave: "RH" }];
  ok("dos grupos iguales en el ciclo: ambiguo, se rechaza", R.resolverGrupoDeHoja(hoja({ materias: MATERIAS, alumnos: [] }), dobles).ok === false);
}
ok("el nombre de la hoja NO decide: «1A» con encabezado de 3RHB es 3RHB", g({ nombre: "1A" }).grupo?.id === "g-3b-rh");

/* ── 2) Encabezados ────────────────────────────────────────────────────── */
console.log("\nencabezados");
{
  const e = R.leerEncabezados(hoja({ materias: MATERIAS, alumnos: [] }), parciales);
  eq(e.columnas.length, 9, "3 materias × 3 parciales = 9 columnas");
  eq(e.columnas.map((c) => c.materia).slice(0, 4), ["Inglés III", "Inglés III", "Inglés III", "Conciencia Histórica II"], "las celdas combinadas heredan la materia");
  eq(e.columnas[4].parcial.numero, 2, "la columna E es el PARCIAL 2 de la segunda materia");
  eq(e.columnas.filter((c) => c.socioemocional).length, 3, "«Socioemocionales» se reconoce como socioemocional");
  eq(e.columnas[8].orden, 3, "el orden de la materia sigue la hoja");
  eq(e.errores, [], "sin errores");
}
ok("«Formación Socioemocional» también es socioemocional", R.esSocioemocional("Formación Socioemocional"));
ok("«Inglés III» no lo es", !R.esSocioemocional("Inglés III"));
ok("PARCIAL 4 no existe en el ciclo → error", R.leerEncabezados(hoja({ materias: [["Inglés III", ["PARCIAL 4"]]], alumnos: [] }), parciales).errores.length === 1);
ok("un encabezado raro → error", R.leerEncabezados(hoja({ materias: [["Inglés III", ["PARCIAL UNO"]]], alumnos: [] }), parciales).errores.length === 1);
{
  const e = R.leerEncabezados(hoja({ materias: [["Inglés III", [...P3, "PROMEDIO"]]], alumnos: [] }), parciales);
  ok("una columna PROMEDIO de un libro viejo se ignora con aviso", e.columnas.length === 3 && e.avisos.length === 1 && e.errores.length === 0);
}
ok("el mismo parcial dos veces en una materia → error", R.leerEncabezados(hoja({ materias: [["Inglés III", ["PARCIAL 1", "PARCIAL 1"]]], alumnos: [] }), parciales).errores.length === 1);
eq(R.limpiarMateria("  Pensamiento   Filosófico y Humanidades II "), "Pensamiento Filosófico y Humanidades II", "el nombre se guarda tal cual, solo recortado");
eq(R.letraColumna(0), "A", "columna 0 → A");
eq(R.letraColumna(26), "AA", "columna 26 → AA");

/* ── 3) Celdas ─────────────────────────────────────────────────────────── */
console.log("\nceldas");
const val = (v, s = false) => R.leerCelda(v, s);
eq(val(8), { tipo: "nota", valor: 8, texto: null }, "8 → 8");
eq(val("8"), { tipo: "nota", valor: 8, texto: null }, "«8» → 8");
eq(val(8.0), { tipo: "nota", valor: 8, texto: null }, "8.0 → 8");
eq(val("10"), { tipo: "nota", valor: 10, texto: null }, "«10» → 10");
eq(val(5), { tipo: "nota", valor: 5, texto: null }, "5 → 5");
for (const malo of ["NA", "AC", 4, 11, 7.5, "siete", true]) {
  ok(`«${malo}» en una materia normal → error`, val(malo).tipo === "error");
}
eq(val(null), { tipo: "vacia" }, "vacía → no se escribe");
eq(val("   "), { tipo: "vacia" }, "solo espacios → no se escribe");
eq(val("ac", true), { tipo: "nota", valor: null, texto: "AC" }, "«ac» en socioemocional → AC");
eq(val(" NA ", true), { tipo: "nota", valor: null, texto: "NA" }, "« NA » en socioemocional → NA");
ok("«B» en socioemocional → error", val("B", true).tipo === "error");
ok("un 10 en socioemocional → error (va AC/NA)", val(10, true).tipo === "error");
eq(R.EQUIVALENCIA_SOCIOEMOCIONAL, { AC: 10, NA: 5 }, "AC vale 10 y NA vale 5");

/* ── 4) Una hoja entera ────────────────────────────────────────────────── */
console.log("\nhoja entera");
{
  const h = hoja({
    materias: MATERIAS,
    alumnos: [
      ["UNO", C1, 8, 9, null, "7", null, null, "AC", "na", null],
      ["DOS", C2, 10, null, null, null, null, null, null, null, null],
    ],
  });
  const r = R.analizarHoja(h, ctx);
  eq(r.estado, "ok", "hoja limpia → ✓");
  eq(r.grupo, { id: "g-3b-rh", etiqueta: "3RO B · RH" }, "grupo resuelto con su etiqueta");
  eq(r.alumnos, 2, "2 alumnos");
  eq(r.filas.length, 6, "6 notas (las vacías no generan fila)");
  eq(r.parciales.map((p) => [p.numero, p.notas]), [[1, 4], [2, 2], [3, 0]], "notas por parcial");
  eq(r.filas.find((f) => f.socioemocional && f.evaluacionId === "p2")?.texto, "NA", "la socioemocional se guarda como texto");
  eq(r.filas.find((f) => f.materia === "Conciencia Histórica II")?.valor, 7, "«7» se guarda como 7, con la materia tal cual");
  ok("hoja ✓ con notas es cargable", R.hojaCargable(r));
}
{
  const r = R.analizarHoja(hoja({ materias: MATERIAS, alumnos: [["UNO", C1, "NA", 9, null, null, null, null, null, null, null]] }), ctx);
  ok("un NA en Inglés → la hoja sale ✗", r.estado === "error" && r.filas.length === 0);
  ok("el error nombra la celda y la materia", r.errores[0]?.startsWith("D7:") && r.errores[0].includes("Inglés III"));
  ok("hoja ✗ no es cargable", !R.hojaCargable(r));
}
{
  const r = R.analizarHoja(hoja({ materias: MATERIAS, alumnos: [["UNO", C1, 8], ["TRES", C3, 9]] }), ctx);
  ok("una CURP no inscrita en ese grupo → ⚠ y esa fila no se escribe", r.estado === "aviso" && r.filas.length === 1 && r.alumnos === 1);
  ok("el aviso dice la fila, el nombre y el grupo", r.avisos[0]?.includes("Fila 8") && r.avisos[0].includes("TRES") && r.avisos[0].includes("3RO B · RH"));
}
ok("una CURP repetida → ✗", R.analizarHoja(hoja({ materias: MATERIAS, alumnos: [["UNO", C1, 8], ["OTRA", C1, 9]] }), ctx).estado === "error");
ok("una CURP mal formada → ✗", R.analizarHoja(hoja({ materias: MATERIAS, alumnos: [["UNO", "ABC123", 8]] }), ctx).estado === "error");
ok("notas sin CURP → ✗", R.analizarHoja(hoja({ materias: MATERIAS, alumnos: [["SIN CURP", null, 8]] }), ctx).estado === "error");
ok("una fila vacía al final no cuenta", R.analizarHoja(hoja({ materias: MATERIAS, alumnos: [["UNO", C1, 8], [null, null]] }), ctx).estado === "ok");
ok("una hoja vacía (sin notas) es ✓ pero no cargable", (() => {
  const r = R.analizarHoja(hoja({ materias: MATERIAS, alumnos: [["UNO", C1]] }), ctx);
  return r.estado === "ok" && !R.hojaCargable(r);
})());
ok("una hoja de un grupo que no existe → ✗ sin filas", (() => {
  const r = R.analizarHoja(hoja({ semestre: "QUINTO", materias: MATERIAS, alumnos: [["UNO", C1, 8]] }), ctx);
  return r.estado === "error" && r.filas.length === 0 && r.grupo === null;
})());

/* ── 5) El libro ───────────────────────────────────────────────────────── */
console.log("\nlibro");
{
  const a = hoja({ nombre: "3RHB", materias: MATERIAS, alumnos: [["UNO", C1, 8]] });
  const b = hoja({ nombre: "3RHB (2)", materias: MATERIAS, alumnos: [["UNO", C1, 9]] });
  const r = R.analizarLibro([a, b], ctx);
  ok("dos hojas del mismo grupo → las dos ✗", r.ok && r.hojas.every((h) => h.estado === "error" && h.filas.length === 0));
}
ok("un libro sin hojas se rechaza", R.analizarLibro([], ctx).ok === false);
ok("más de 30 hojas se rechaza", R.analizarLibro(Array.from({ length: 31 }, () => hoja({ materias: MATERIAS, alumnos: [] })), ctx).ok === false);
ok("más de 120 filas se rechaza", R.validarLimitesLibro([{ nombre: "x", celdas: Array.from({ length: 121 }, () => []) }]) !== null);

/* ── 6) El documento del alumno ────────────────────────────────────────── */
console.log("\ndocumento");
eq(R.promedioMateria([8, 9, null]), "9", "promedio [8, 9, —] → 9 (8.5 sube)");
eq(R.promedioMateria([7, 8]), "8", "promedio [7, 8] → 8");
eq(R.promedioMateria([null, null]), "—", "sin notas → «—»");
eq(R.promedioGeneralRegistro(["9", "7", "—"]), "8", "el general promedia lo que se muestra");
eq(R.promedioGeneralRegistro(["—"]), "—", "general sin notas → «—»");
eq(R.parcialesVisibles(parciales, { numero: 2 }).map((p) => p.id), ["p1", "p2"], "con el P2 activado se ven P1 y P2");
eq(R.parcialesVisibles(parciales, null).map((p) => p.id), ["p1", "p2", "p3"], "el personal ve todos");
{
  const notas = [
    { evaluacionId: "p1", materia: "Inglés III", orden: 1, socioemocional: false, valor: 8, texto: null },
    { evaluacionId: "p2", materia: "Inglés III", orden: 1, socioemocional: false, valor: 9, texto: null },
    { evaluacionId: "p3", materia: "Inglés III", orden: 1, socioemocional: false, valor: 5, texto: null },
    { evaluacionId: "p1", materia: "Conciencia Histórica II", orden: 2, socioemocional: false, valor: 6, texto: null },
    { evaluacionId: "p1", materia: "Socioemocionales", orden: 3, socioemocional: true, valor: null, texto: "AC" },
    { evaluacionId: "p2", materia: "Socioemocionales", orden: 3, socioemocional: true, valor: null, texto: "NA" },
  ];
  const base = { nombre: "uno", curp: C1, numeroControl: null, grado: "3RO", grupo: "B", carrera: "RH", periodoNombre: "2026-2027", notas };
  const d = R.armarRegistro({ ...base, parciales: R.parcialesVisibles(parciales, { numero: 2 }), hasta: "Parcial 2" });
  eq(d.columnas, ["Parcial 1", "Parcial 2"], "solo las columnas visibles");
  eq(d.filas.map((f) => f.materia), ["Inglés III", "Conciencia Histórica II"], "materias en el orden de la hoja, sin la socioemocional");
  eq(d.filas[0].celdas, ["8", "9"], "el P3 cargado NO se ve con el P2 activado");
  eq(d.filas[0].promedio, "9", "promedio de Inglés con P1 y P2: 8.5 → 9");
  eq(d.filas[1].celdas, ["6", "—"], "celda sin nota → «—»");
  eq(d.promedioGeneral, "8", "general (9 + 6) / 2 = 7.5 → 8: la socioemocional no entra");
  eq(d.socioemocional, [{ materia: "Socioemocionales", celdas: ["AC", "NA"] }], "la socioemocional va aparte, con AC/NA");
  eq(d.linea, "Ciclo 2026-2027 · hasta Parcial 2", "la línea dice hasta qué parcial");
  eq(d.numeroControl, "Sin asignar", "sin número de control → «Sin asignar»");
  eq(d.carrera, "TÉCNICO EN RECURSOS HUMANOS", "RH → «TÉCNICO EN RECURSOS HUMANOS»");
  ok("con notas no está vacío", d.vacio === false);
  const p = R.armarRegistro({ ...base, parciales: R.parcialesVisibles(parciales, null), hasta: null });
  eq(p.filas[0].celdas, ["8", "9", "5"], "el personal ve también el P3");
  eq(p.linea, "Ciclo 2026-2027 · todos los parciales cargados", "la línea del personal");
  const v = R.armarRegistro({ ...base, notas: [], parciales: R.parcialesVisibles(parciales, null), hasta: null });
  ok("sin notas: vacío y general «—»", v.vacio && v.promedioGeneral === "—" && v.filas.length === 0);
}
eq(R.resumenCarga({ alumnos: 31, notas: 248 }), "31 alumnos · 248 notas", "el recibo");
eq(R.resumenCarga({ alumnos: 1, notas: 1 }), "1 alumno · 1 nota", "el recibo en singular");

console.log(`\nResultado: ${pasadas} pasadas, ${fallos} fallidas`);
if (fallos > 0) process.exit(1);
