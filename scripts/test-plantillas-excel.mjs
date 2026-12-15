#!/usr/bin/env node
/**
 * test-plantillas-excel.mjs — PROMPT AH (2026-12-15). Plantillas Excel.
 *
 * QUÉ MIDE:
 *   1. La fila de encabezado (`filaDeEncabezado`) y que las dos importaciones
 *      (calificaciones y asistencia) leen IGUAL que antes cuando `CURP` va en la
 *      primera fila, y bien cuando hay títulos encima.
 *   2. El recorte para un alumno: encabezado + su fila, nunca otra CURP, sin
 *      ocultas, combinadas recortadas sin desbordar.
 *   3. El estilo (lista cerrada), el texto mostrado, los colores, las cotas.
 *   4. Quién edita qué plantilla y dónde se escribe el roster al bajarla.
 *   5. Que ningún componente del navegador importa ExcelJS ni su lector, y
 *      (5b) el cableado de la Parte D: bajadas, subidas y navegación.
 *   6. (proceso hijo con --conditions=react-server) el lector y el escritor
 *      reales con libros armados aquí mismo con ExcelJS: estilos, combinadas,
 *      fórmulas con y sin resultado, ocultas, rutas absolutas (como el libro de
 *      SISEMS) y el relleno de una plantilla con títulos y una columna extra.
 *
 * No toca la base ni Storage. No lee nada de `things/`: los libros se arman aquí.
 * Uso: node scripts/test-plantillas-excel.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const raiz = path.join(import.meta.dirname, "..");
const modoIo = process.argv.includes("--io");

let pasadas = 0;
let fallos = 0;
function ok(nombre, cond, detalle = "") {
  if (cond) { pasadas++; console.log(`  ok  ${nombre}`); }
  else { fallos++; console.error(`  FALLA ${nombre} ${detalle}`); }
}
const eq = (a, b, nombre) =>
  ok(nombre, JSON.stringify(a) === JSON.stringify(b), `→ ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);

const CURP_A = "GOMA050101HDFRRL01";
const CURP_B = "PERE050202MDFRRL02";
const CURP_C = "LOPE050303HDFRRL03";

if (modoIo) await pruebasIo();
else await pruebasPuras();

console.log(`\nResultado${modoIo ? " (lector y escritor)" : ""}: ${pasadas} pasadas, ${fallos} fallidas`);
if (fallos > 0) process.exit(1);

/* ══════════════════════════════════════════════════════════════════════ */

async function pruebasPuras() {
  const P = await import("../lib/escolar/excel-vista/hoja-excel-puro.ts");
  const M = await import("../lib/escolar/matriz-hoja.ts");
  const R = await import("../lib/escolar/excel-a-registros.ts");

  console.log("\n1) fila de encabezado");
  eq(M.filaDeEncabezado([["CURP", "NOMBRE"], ["X", "Y"]]), 0, "CURP en la fila 1 → 0");
  eq(M.filaDeEncabezado([["CETAC 23"], [], ["Lista"], ["No.", " curp ", "NOMBRE"]]), 3, "con 3 filas de título encima → la 4");
  eq(M.filaDeEncabezado([["Cúrp"]]), 0, "sin acentos ni mayúsculas");
  eq(M.filaDeEncabezado([["NOMBRE", "CALIF"], ["a", "9"]]), null, "sin CURP → null (cada lector conserva su regla)");
  ok("«CURP del alumno» no es la celda CURP", M.filaDeEncabezado([["CURP del alumno"]]) === null);

  // La lectura de calificaciones con CURP en la fila 1: el resultado fijo de antes.
  const plana = [["CURP", "NOMBRE", "Actividad 1", "Examen"], [CURP_A, "ANA", "9", "8"], ["", "", "", ""], [CURP_B, "BETO", "7", "10"]];
  const antes = R.matrizATablaDeEntrada(plana);
  eq(antes.filas, [[CURP_A, "ANA", "9", "8"], [CURP_B, "BETO", "7", "10"]], "calificaciones: CURP en la fila 1 lee igual que antes (filas)");
  eq(antes.encabezados.length, 4, "calificaciones: los 4 encabezados de la fila 1");
  const conTitulos = [["ESCUELA"], ["Materia: X", ""], ...plana];
  eq(R.matrizATablaDeEntrada(conTitulos), R.matrizATablaDeEntrada(plana), "calificaciones: los títulos de arriba se ignoran");
  const sinCurp = [["Alumno", "Calif"], ["ANA", "9"]];
  eq(R.matrizATablaDeEntrada(sinCurp).encabezados.length, 2, "sin CURP: la fila 0 como siempre");

  // La lectura de asistencia usa la misma función (se prueba la regla, no la base).
  const fuente = fs.readFileSync(path.join(raiz, "lib/escolar/asistencia/asistencia-plantillas.ts"), "utf8");
  ok("asistencia lee el encabezado con filaDeEncabezado", /noVacias\.slice\(filaDeEncabezado\(noVacias\) \?\? 0\)/.test(fuente));
  const mapeo = fs.readFileSync(path.join(raiz, "app/components/materia-mapeo-columnas.tsx"), "utf8");
  ok("el asistente de columnas lee la MISMA fila que la subida", /todas\.slice\(filaDeEncabezado\(todas\) \?\? 0\)/.test(mapeo));

  console.log("\n2) recorte para un alumno");
  const c = (texto, extra = {}) => ({ texto, ...extra });
  const hoja = {
    nombre: "1A",
    celdas: [
      [c("REGISTRO DE CALIFICACIONES", { estilo: { negrita: true } }), null, null, null],
      [c("No."), c("CURP"), c("NOMBRE"), c("P1")],
      [c("1"), c(CURP_A), c("ANA"), c("9", { formula: true })],
      [c("2"), c(CURP_B), c("BETO"), c("", { formula: true, sinResultado: true })],
      [c("3"), c(CURP_C), c("CARLOS"), c(`ver ${CURP_A}`)],
    ],
    combinadas: [
      { f1: 0, c1: 0, f2: 0, c2: 3 },
      { f1: 2, c1: 0, f2: 3, c2: 0 }, // combinada entre dos alumnos
    ],
    anchos: [30, 140, 200, 40],
    altos: [24, null, null, null, null],
    filasOcultas: [],
    columnasOcultas: [],
  };
  eq(P.ubicarCurp(hoja), { fila: 1, columna: 1 }, "ubica la celda CURP");
  eq(P.filasDeAlumnos(hoja, { fila: 1, columna: 1 }), [2, 3, 4], "filas de alumnos por CURP");

  const rB = P.recortarParaAlumno(hoja, CURP_B.toLowerCase());
  ok("encuentra al alumno sin importar mayúsculas", rB !== null);
  eq(rB.filas.length, 3, "dos filas de encabezado + la del alumno");
  const textoB = JSON.stringify(rB);
  ok("no sale ninguna otra CURP", !textoB.includes(CURP_A) && !textoB.includes(CURP_C));
  ok("ni el nombre de otro alumno", !textoB.includes("ANA") && !textoB.includes("CARLOS"));
  eq(rB.filas[2].celdas[3].texto, "—", "fórmula sin resultado → «—»");
  eq(rB.sinResultado, 1, "cuenta las fórmulas sin resultado de su fila");
  eq(rB.filas[0].celdas[0].colSpan, 4, "la combinada del título se conserva");
  eq(rB.filas[0].celdas[1], null, "las celdas que cubre van en null");
  eq(rB.filas[2].celdas[0].texto, "", "una combinada que empieza en OTRO alumno no trae su texto");
  ok("y no desborda: sin rowSpan fuera del recorte", rB.filas[2].celdas[0].rowSpan === undefined);
  eq(rB.anchos, [30, 140, 200, 40], "anchos por columna");
  eq(rB.filas[0].alto, 24, "alto de fila");

  const rC = P.recortarParaAlumno(hoja, CURP_C);
  ok("una celda con otra CURP dentro de la fila se vacía", !JSON.stringify(rC).includes(CURP_A));
  eq(P.recortarParaAlumno(hoja, "XEXX010101HNEXXXA4"), null, "CURP que no está → null");
  eq(P.recortarParaAlumno({ ...hoja, celdas: hoja.celdas.map((f) => f.map((x) => (x?.texto === "CURP" ? c("ID") : x))) }, CURP_A), null, "hoja sin CURP → null");

  const oculta = P.recortarParaAlumno({ ...hoja, filasOcultas: [0], columnasOcultas: [0] }, CURP_A);
  eq(oculta.filas.length, 2, "omite filas ocultas del encabezado");
  eq(oculta.filas[0].celdas.length, 3, "omite columnas ocultas");

  // Libro de SISEMS: CURP en la fila 5, parciales en la 6, alumnos desde la 7.
  const sisems = {
    nombre: "3RHA",
    celdas: [
      [c("SEMESTRE")], [c("CARRERA")], [c("GRUPO")], [c("")],
      [c(""), c("NOMBRE"), c("CURP"), c("MATEMÁTICAS")],
      [c(""), c(""), c(""), c("P1")],
      [c("1"), c("ANA"), c(CURP_A), c("9")],
      [c("2"), c("BETO"), c(CURP_B), c("8")],
    ],
    combinadas: [{ f1: 4, c1: 2, f2: 5, c2: 2 }],
    anchos: [], altos: [], filasOcultas: [], columnasOcultas: [],
  };
  const rS = P.recortarParaAlumno(sisems, CURP_B);
  eq(rS.filas.length, 7, "SISEMS: el encabezado llega hasta la fila de parciales");
  eq(rS.filas[5].celdas[3].texto, "P1", "SISEMS: la fila de parciales se enseña");
  eq(rS.filas[4].celdas[2].rowSpan, 2, "SISEMS: la combinada CURP (filas 5–6) se conserva");
  eq(P.recortarLibroParaAlumno([hoja, sisems], CURP_B).hoja, "1A", "el libro: la primera hoja donde aparece");
  const asis = {
    nombre: "asistencia",
    celdas: [
      [c("CURP"), c("NOMBRE"), c("2026-09-01")],
      [c("CLASES"), c("PROFE"), c("1")],
      [c("MATERIA"), c("MATE"), c("9f1c2d3e-0000-4000-8000-000000000001")],
      [c(CURP_A), c("ANA"), c("1")],
    ],
    combinadas: [], anchos: [], altos: [], filasOcultas: [], columnasOcultas: [],
  };
  const rA = P.recortarParaAlumno(asis, CURP_A);
  ok("asistencia: la fila CLASES sí se enseña", JSON.stringify(rA).includes("CLASES"));
  ok("asistencia: la fila reservada MATERIA (con su id) no", !JSON.stringify(rA).includes("9f1c2d3e"));

  console.log("\n3) estilo, texto, colores y cotas");
  const e = P.estiloDeCelda({ negrita: true, cursiva: true, tamPt: 40, color: "#FF0000", fondo: "red", alinH: "center", alinV: "middle", ajustar: true, bordes: { t: "fino", b: "grueso" } });
  eq(e, { fontWeight: 700, fontStyle: "italic", fontSize: "28pt", color: "#FF0000", textAlign: "center", verticalAlign: "middle", whiteSpace: "pre-wrap", borderTop: "1px solid #000000", borderBottom: "2px solid #000000" }, "lista cerrada; «red» no produce fondo; tamaño recortado a 28");
  const permitidas = new Set(["fontWeight", "fontStyle", "fontSize", "color", "backgroundColor", "textAlign", "verticalAlign", "whiteSpace", "borderTop", "borderRight", "borderBottom", "borderLeft"]);
  const raro = P.estiloDeCelda({ color: "javascript:x", fondo: "#12345", alinH: "justify", tamPt: 2, extra: "x", bordes: { t: "rojo" } });
  ok("nada fuera de la lista cerrada", Object.keys(raro).every((k) => permitidas.has(k)) && !raro.color && !raro.backgroundColor && !raro.textAlign && raro.fontSize === "6pt" && !raro.borderTop);
  eq(P.colorDesdeExcel({ argb: "FF1F4E79" }), "#1f4e79", "argb → #rrggbb");
  eq(P.colorDesdeExcel({ theme: 1 }), "#000000", "tema 1 (dk1) → negro");
  eq(P.colorDesdeExcel({ theme: 0, tint: -0.5 }), "#808080", "tinte oscurece");
  eq(P.colorDesdeExcel({ theme: 99 }), undefined, "tema sin traducción → nada");
  eq(P.colorDesdeExcel({ indexed: 10 }), "#ff0000", "indexado 10 → rojo");
  eq(P.colorDesdeExcel({ argb: "rojo" }), undefined, "basura → nada");
  eq(P.textoMostrado(0.8567, "0.0%"), "85.7%", "porcentaje con decimales");
  eq(P.textoMostrado(8.666666667, "0.00"), "8.67", "decimales");
  eq(P.textoMostrado(9, "General"), "9", "entero");
  eq(P.textoMostrado(8.333333333333334, "General"), "8.333333333", "General: 10 cifras");
  eq(P.textoMostrado(46000, "dd/mm/yyyy"), "09/12/2025", "fecha desde serial (46000 = 9 dic 2025)");
  eq(P.textoMostrado(new Date(Date.UTC(2026, 0, 5)), null), "05/01/2026", "fecha como Date");
  eq(P.textoMostrado("texto", "@"), "texto", "texto tal cual");
  eq(P.textoMostrado(null), "", "vacío");
  ok("2 MB pasa, más no", P.excedeLimites({ bytes: 2 * 1024 * 1024, hojas: 1, filas: 1, columnas: 1 }) === null && P.excedeLimites({ bytes: 2 * 1024 * 1024 + 1, hojas: 1, filas: 1, columnas: 1 }) !== null);
  ok("31 hojas → error", P.excedeLimites({ bytes: 1, hojas: 31, filas: 1, columnas: 1 }) !== null);
  ok("301 filas → error", P.excedeLimites({ bytes: 1, hojas: 1, filas: 301, columnas: 1 }) !== null);
  ok("81 columnas → error", P.excedeLimites({ bytes: 1, hojas: 1, filas: 1, columnas: 81 }) !== null);
  ok("el libro de SISEMS (10 hojas, 64 × 33) cabe", P.excedeLimites({ bytes: 200000, hojas: 10, filas: 64, columnas: 33 }) === null);
  ok("solo .xlsx", P.esNombreXlsx("Libro.XLSX") && !P.esNombreXlsx("a.xls") && !P.esNombreXlsx("a.csv"));

  console.log("\n4) permisos y relleno");
  const aut = (rol, alcance, dueno) =>
    P.autorizarPlantillaExcel({
      tieneEditar: rol === "directivo" || rol === "administracion",
      tieneEditarMateria: ["directivo", "administracion", "maestro"].includes(rol),
      alcance,
      esDuenoActivo: dueno,
    });
  ok("maestro dueño: la de su materia ✓", aut("maestro", "materia", true));
  ok("maestro no dueño ✗", !aut("maestro", "materia", false));
  ok("maestro en la de la escuela ✗", !aut("maestro", "plantel", true));
  for (const rol of ["directivo", "administracion"]) ok(`${rol}: escuela y cualquier materia ✓`, aut(rol, "plantel", false) && aut(rol, "materia", false));
  for (const rol of ["alumno", "tutor", "tecnico", "servicio_escolar"]) ok(`${rol} ✗`, !aut(rol, "plantel", true) && !aut(rol, "materia", true));

  const plantilla = {
    celdas: [
      [c("ESCUELA CETAC")],
      [c("No."), c("CURP"), c("NOMBRE"), c("Act 1"), c("Promedio")],
      [null, null, null, null, c("", { formula: true, sinResultado: true })],
      [null, null, null, null, c("", { formula: true, sinResultado: true })],
    ],
  };
  const alumnos = [{ curp: CURP_A, nombre: "ANA" }, { curp: CURP_B, nombre: "BETO" }, { curp: CURP_C, nombre: "CARLOS" }];
  const rel = P.rellenarRoster(plantilla, alumnos);
  eq(rel.escrituras.filter((w) => w.columna === 1).map((w) => [w.fila, w.valor]), [[2, CURP_A], [3, CURP_B], [4, CURP_C]], "CURP debajo del encabezado, en su columna");
  eq(rel.escrituras.filter((w) => w.columna === 2).length, 3, "NOMBRE en su columna");
  ok("no escribe en títulos ni columnas extra", rel.escrituras.every((w) => w.fila >= 2 && (w.columna === 1 || w.columna === 2)));
  ok("avisa: fórmulas en 2 filas y 3 alumnos", /2 filas.*3 alumnos/.test(rel.aviso ?? ""));
  eq(P.rellenarRoster({ celdas: [[c("Nombre")]] }, alumnos).ok, false, "sin CURP no se rellena");
  const relA = P.rellenarRoster(
    { celdas: [[c("CURP"), c("NOMBRE")]] },
    [{ curp: CURP_A, nombre: "ANA" }],
    { fechas: ["2026-09-01", "2026-09-02"], clases: ["1", "2"], profesor: "PROFE", materia: { nombre: "MATE", grupoMateriaId: "gm-1" } },
  );
  const celda = (f, col) => relA.escrituras.find((w) => w.fila === f && w.columna === col)?.valor;
  eq([celda(0, 2), celda(0, 3)], ["2026-09-01", "2026-09-02"], "asistencia: fechas tras NOMBRE, como hoy");
  eq([celda(1, 0), celda(1, 1), celda(1, 2), celda(1, 3)], ["CLASES", "PROFE", "1", "2"], "asistencia: fila CLASES como hoy");
  eq([celda(2, 0), celda(2, 1), celda(2, 2)], ["MATERIA", "MATE", "gm-1"], "asistencia: fila MATERIA como hoy");
  eq([celda(3, 0), celda(3, 1)], [CURP_A, "ANA"], "asistencia: alumnos después");
  eq(P.rellenarRoster({ celdas: [[c("CURP")]] }, [], { fechas: [], clases: [], profesor: "", materia: { nombre: "", grupoMateriaId: "" } }).ok, false, "asistencia sin NOMBRE → error");

  console.log("\n5) ExcelJS nunca llega al navegador");
  const archivos = [];
  const recorrer = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) recorrer(p);
      else if (/\.(tsx?|mjs)$/.test(e.name)) archivos.push(p);
    }
  };
  recorrer(path.join(raiz, "app"));
  recorrer(path.join(raiz, "lib"));
  const prohibido = /from\s+["'](exceljs|jszip|@\/lib\/escolar\/excel-vista\/(leer-xlsx|escribir-xlsx|excel-vista|libro-editable|excel-trabajo))["']/;
  const enCliente = archivos.filter((f) => {
    const t = fs.readFileSync(f, "utf8");
    return /^\s*["']use client["']/.test(t) && prohibido.test(t);
  });
  eq(enCliente.map((f) => path.relative(raiz, f)), [], "ningún «use client» importa ExcelJS, JSZip ni su lector");
  const usanExceljs = archivos
    .filter((f) => /from\s+["']exceljs["']/.test(fs.readFileSync(f, "utf8")))
    .map((f) => path.relative(raiz, f).replace(/\\/g, "/"))
    .sort();
  // PROMPT AI: `libro-editable.ts` (el .xlsx ↔ el editor web) es el tercero.
  eq(
    usanExceljs,
    ["lib/escolar/excel-vista/escribir-xlsx.ts", "lib/escolar/excel-vista/leer-xlsx.ts", "lib/escolar/excel-vista/libro-editable.ts"],
    "solo tres archivos importan exceljs",
  );
  ok("los tres son server-only", usanExceljs.every((f) => /^import "server-only";/m.test(fs.readFileSync(path.join(raiz, f), "utf8"))));
  ok("ninguna pieza dibuja con dangerouslySetInnerHTML", !fs.existsSync(path.join(raiz, "app/components/hoja-excel.tsx")) || !/dangerouslySetInnerHTML/.test(fs.readFileSync(path.join(raiz, "app/components/hoja-excel.tsx"), "utf8")));

  console.log("\n5b) Parte D: el cableado de bajadas, subidas y navegación");
  const leer = (r) => fs.readFileSync(path.join(raiz, r), "utf8");
  // Las subidas publican su .xlsx SOLO después de guardar bien: el `return` del
  // fallo va antes de `publicarExcelTrasSubida`.
  const tras = (fuente, fn) => {
    const cuerpo = fuente.slice(fuente.indexOf(`export async function ${fn}`));
    const fin = cuerpo.indexOf("\nexport ", 10);
    const b = fin > 0 ? cuerpo.slice(0, fin) : cuerpo;
    const iFallo = b.indexOf("if (!r") >= 0 ? b.indexOf("if (!r") : b.indexOf("if (!resultado.ok)");
    const iPub = b.indexOf("publicarExcelTrasSubida(");
    return iPub > 0 && iFallo > 0 && iFallo < iPub;
  };
  ok("calificaciones: publica el .xlsx solo tras una subida buena", tras(leer("app/actions/calificaciones-normalizadas.ts"), "actionSubirCalificacionesArchivo"));
  ok("asistencia: publica el .xlsx solo tras una subida buena", tras(leer("app/actions/asistencias.ts"), "actionConfirmarAsistencias"));
  ok("la plantilla de asistencia se baja por la publicada", /plantillaAsistenciaParaBajar\(/.test(leer("app/actions/asistencias.ts")));
  ok("la plantilla de materia se baja por la publicada", /plantillaMateriaParaBajar\(/.test(leer("app/actions/materias.ts")));
  ok("el libro se publica con su propia capacidad (registro_parciales.cargar)", /actionPublicarLibroExcel[\s\S]{0,300}exigir\("registro_parciales\.cargar"\)/.test(leer("app/actions/registro-parciales.ts")));
  ok("el panel solo ofrece publicar el libro con todas las hojas cargadas", /todasCargadas && libro/.test(leer("app/components/registro-parciales-panel.tsx")));
  const docente = await import(pathToFileURL(path.join(raiz, "lib/navegacion/contenido-docente.ts")).href);
  const adm = await import(pathToFileURL(path.join(raiz, "lib/navegacion/contenido-administracion.ts")).href);
  eq(docente.piezaDe("materias", "plantilla"), "materia-plantilla", "Materias › Plantilla del alumno tiene pieza");
  eq(adm.piezaDe("carga-excel", "plantillas"), { tipo: "plantillas-excel" }, "Carga por Excel › Plantillas tiene pieza");

  // 6) El lector y el escritor reales, en un proceso que puede cargar server-only.
  const hijo = spawnSync(process.execPath, ["--conditions=react-server", "--no-warnings", path.join(raiz, "scripts/test-plantillas-excel.mjs"), "--io"], { encoding: "utf8" });
  process.stdout.write(hijo.stdout ?? "");
  process.stderr.write(hijo.stderr ?? "");
  ok("lector y escritor reales en verde", hijo.status === 0, `(salida ${hijo.status})`);
}

/* ══════════════════════════════════════════════════════════════════════ */

async function pruebasIo() {
  const { default: ExcelJS } = await import("exceljs");
  const { default: JSZip } = await import("jszip");
  const L = await import("../lib/escolar/excel-vista/leer-xlsx.ts");
  const W = await import("../lib/escolar/excel-vista/escribir-xlsx.ts");
  const P = await import("../lib/escolar/excel-vista/hoja-excel-puro.ts");

  console.log("\n6) lector real (ExcelJS)");
  const libro = new ExcelJS.Workbook();
  const ws = libro.addWorksheet("1A");
  ws.getCell("A1").value = "REGISTRO 1A";
  ws.getCell("A1").font = { bold: true, size: 14, color: { argb: "FF1F4E79" } };
  ws.mergeCells("A1:E1");
  ws.addRow(["No.", "CURP", "NOMBRE", "Act 1", "Promedio"]);
  ws.getRow(2).eachCell((cel) => {
    cel.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD9E1F2" } };
    cel.border = { bottom: { style: "medium" } };
    cel.alignment = { horizontal: "center" };
  });
  ws.addRow([1, CURP_A, "ANA", 9, { formula: "D3*1", result: 9 }]);
  ws.addRow([2, CURP_B, "BETO", 0.857, { formula: "D4*1" }]);
  ws.getCell("D4").numFmt = "0.0%";
  ws.addRow([3, CURP_C, "CARLOS", 7, 7]);
  ws.getColumn(1).width = 5;
  ws.getColumn(6).hidden = true;
  ws.getCell("F3").value = "oculta";
  libro.addWorksheet("Oculta", { state: "hidden" }).getCell("A1").value = "secreto";
  for (let i = 0; i < 400; i++) ws.getRow(10 + i).getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFF00" } };
  const bytes = new Uint8Array(await libro.xlsx.writeBuffer());

  const r = await L.leerLibroXlsx(bytes);
  ok("lee el libro", r.ok, r.error ?? "");
  eq(r.hojas.map((h) => h.nombre), ["1A"], "la hoja oculta no se lee");
  const h = r.hojas[0];
  eq(h.celdas.length, 5, "400 filas con solo formato no cuentan para la extensión");
  eq(h.combinadas, [{ f1: 0, c1: 0, f2: 0, c2: 4 }], "combinada A1:E1");
  eq(h.celdas[0][0].estilo, { negrita: true, tamPt: 14, color: "#1f4e79" }, "negrita, tamaño y color de fuente");
  eq(h.celdas[1][1].estilo, { fondo: "#d9e1f2", alinH: "center", bordes: { b: "grueso" } }, "relleno, alineación y borde");
  eq(h.celdas[2][4], { texto: "9", formula: true }, "fórmula con resultado guardado → su resultado");
  eq(h.celdas[3][4], { texto: "", formula: true, sinResultado: true }, "fórmula sin resultado → marcada");
  eq(h.celdas[3][3].texto, "85.7%", "porcentaje con su formato");
  eq(h.columnasOcultas, [5], "columna oculta");
  eq(h.anchos[0], 40, "ancho en px");
  const rec = P.recortarParaAlumno(h, CURP_B);
  eq(rec.filas[2].celdas[4].texto, "—", "recorte: «—» donde no hay resultado");
  ok("recorte: sin la columna oculta", !JSON.stringify(rec).includes("oculta"));

  // Rutas ABSOLUTAS en las relaciones (como el libro de SISEMS) y un comentario.
  const conNota = new ExcelJS.Workbook();
  const wn = conNota.addWorksheet("H");
  wn.addRow(["CURP", "NOMBRE"]);
  wn.addRow([CURP_A, "ANA"]);
  wn.getCell("A1").note = "nota";
  const zip = await JSZip.loadAsync(await conNota.xlsx.writeBuffer());
  for (const n of Object.keys(zip.files).filter((n) => n.endsWith(".rels"))) {
    zip.file(n, (await zip.file(n).async("string")).replace(/Target="\.\.\//g, 'Target="/xl/'));
  }
  const raro = new Uint8Array(await zip.generateAsync({ type: "uint8array" }));
  let falla = false;
  try { await new ExcelJS.Workbook().xlsx.load(raro); } catch { falla = true; }
  ok("(ExcelJS solo truena con ese libro)", falla);
  const rr = await L.leerLibroXlsx(raro);
  ok("el lector lo lee igual (sin comentarios ni dibujos)", rr.ok && rr.hojas[0].celdas[1][0].texto === CURP_A, rr.error ?? "");

  eq((await L.leerLibroXlsx(new Uint8Array(2 * 1024 * 1024 + 1))).ok, false, "más de 2 MB → error antes de leer");
  eq((await L.leerLibroXlsx(new Uint8Array([1, 2, 3]))).ok, false, "basura → error, no excepción");

  console.log("\n7) escritor real (relleno de plantilla)");
  const pl = new ExcelJS.Workbook();
  const wp = pl.addWorksheet("Calificaciones");
  wp.getCell("A1").value = "CETAC 23 — PLANTILLA";
  wp.getCell("A1").font = { bold: true };
  wp.mergeCells("A1:D1");
  wp.addRow(["CURP", "NOMBRE", "Proyecto (40%)", "Promedio"]);
  wp.getCell("D3").value = { formula: "C3*1" };
  const plBytes = new Uint8Array(await pl.xlsx.writeBuffer());
  const relleno = await W.rellenarPlantillaXlsx(plBytes, {
    alumnos: [{ curp: CURP_A, nombre: "ANA" }, { curp: CURP_B, nombre: "BETO" }],
  });
  ok("rellena la plantilla", relleno.ok, relleno.error ?? "");
  const vuelta = new ExcelJS.Workbook();
  await vuelta.xlsx.load(relleno.bytes);
  const wv = vuelta.getWorksheet("Calificaciones");
  eq([wv.getCell("A3").value, wv.getCell("B3").value, wv.getCell("A4").value], [CURP_A, "ANA", CURP_B], "roster debajo del encabezado");
  eq(wv.getCell("A1").value, "CETAC 23 — PLANTILLA", "el título queda intacto");
  ok("la combinada del título sigue", wv.getCell("D1").isMerged);
  eq(wv.getCell("C2").value, "Proyecto (40%)", "la columna extra queda intacta");
  eq(wv.getCell("D3").formula, "C3*1", "la fórmula queda intacta");
  ok("avisa que hay fórmulas en 1 fila y 2 alumnos", relleno.avisos.some((a) => /1 filas.*2 alumnos/.test(a)));
}
