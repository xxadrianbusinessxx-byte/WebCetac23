#!/usr/bin/env node
/**
 * test-editor-excel.mjs — PROMPT AI (2026-12-15). Editar el Excel en el navegador.
 *
 * QUÉ MIDE:
 *   1. (puro) Estilo Excel ↔ Univer de ida y vuelta, colores, bordes, medidas,
 *      el contenido de una celda (valor, fórmula, texto con formato) y cuándo
 *      dos contenidos son el mismo.
 *   2. (puro) `sanearLibroU`: lo que llega del navegador es dato ajeno. Rechaza
 *      forma rara, nombres de hoja inválidos o repetidos, datos fuera de las
 *      cotas, textos y fórmulas enormes; descarta estilos y colores inválidos.
 *   3. (estructura) Univer solo lo importa `editor-excel-univer.tsx`, que se
 *      carga con `next/dynamic`; ningún «use client» importa ExcelJS ni el
 *      guardado; cada action exige la capacidad que ya tenía su descarga o
 *      carga; «Guardar» no carga datos ni publica.
 *   4. (proceso hijo con --conditions=react-server) abrir → guardar sin cambios
 *      escribe 0 celdas; editar valor, fórmula (con su resultado), formato,
 *      combinadas, anchos, hojas nuevas, renombradas y quitadas; las fórmulas
 *      compartidas quedan sueltas; lo no tocado (texto enriquecido) se conserva;
 *      el gzip con tope rechaza bombas y JSON roto.
 *
 * No toca la base ni Storage. No lee nada de `things/` ni de Descargas: los
 * libros se arman aquí mismo con CURPs de ejemplo.
 * Uso: node scripts/test-editor-excel.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { gzipSync } from "node:zlib";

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

const leer = (r) => fs.readFileSync(path.join(raiz, r), "utf8");

/** Un libro mínimo válido de Univer. */
const libroMin = (hojas = { h1: { id: "h1", name: "1A", rowCount: 300, columnCount: 26, cellData: {}, mergeData: [], rowData: {}, columnData: {} } }) => ({
  id: "libro",
  name: "x.xlsx",
  sheetOrder: Object.keys(hojas),
  sheets: hojas,
  styles: {},
});

async function pruebasPuras() {
  const P = await import("../lib/escolar/excel-vista/libro-univer-puro.ts");

  console.log("\n1) estilo, medidas y contenido");
  const x = {
    font: { name: "Arial", size: 14, bold: true, italic: true, underline: true, strike: true, color: { argb: "FF1F4E79" } },
    fill: { type: "pattern", pattern: "solid", fgColor: { argb: "FFD9E1F2" } },
    alignment: { horizontal: "center", vertical: "middle", wrapText: true },
    border: { top: { style: "thin" }, bottom: { style: "medium", color: { argb: "FFFF0000" } } },
    numFmt: "0.00",
  };
  const u = P.estiloXlsxAUniver(x);
  eq(u, {
    ff: "Arial", fs: 14, bl: 1, it: 1, ul: { s: 1 }, st: { s: 1 }, cl: { rgb: "#1f4e79" }, bg: { rgb: "#d9e1f2" },
    ht: 2, vt: 2, tb: 3, bd: { t: { s: 1, cl: { rgb: "#000000" } }, b: { s: 8, cl: { rgb: "#ff0000" } } }, n: { pattern: "0.00" },
  }, "Excel → Univer: fuente, colores, alineación, ajuste, bordes y formato");
  const vuelta = P.estiloUniverAXlsx(u);
  eq(vuelta.font, { name: "Arial", size: 14, bold: true, italic: true, underline: true, strike: true, color: { argb: "FF1F4E79" } }, "Univer → Excel: la fuente vuelve igual");
  eq(vuelta.border?.bottom, { style: "medium", color: { argb: "FFFF0000" } }, "Univer → Excel: el borde vuelve igual");
  eq(vuelta.alignment, { horizontal: "center", vertical: "middle", wrapText: true }, "Univer → Excel: la alineación vuelve igual");
  eq(P.estiloXlsxAUniver({ font: { name: "Calibri", size: 11 } }), null, "Calibri 11 sin más no es formato (es lo de siempre)");
  eq(P.estiloXlsxAUniver({ font: { name: '"Aptos Narrow"' } }), { ff: "Aptos Narrow" }, "el nombre de fuente entre comillas (libro de SISEMS) se limpia");
  eq(P.estiloXlsxAUniver({ font: { color: { theme: 1 } } }), null, "el negro de tema no es formato");
  eq(P.hexAArgb("#a1b2c3"), "FFA1B2C3", "#rrggbb → ARGB");
  eq(P.hexAArgb("rgb(255, 0, 16)"), "FFFF0010", "rgb() → ARGB");
  eq(P.hexAArgb("url(javascript:x)"), undefined, "lo que no es color no pasa");
  ok("la clave de estilo no depende del orden de las propiedades", P.claveEstilo({ bl: 1, it: 1 }) === P.claveEstilo({ it: 1, bl: 1 }));
  ok("la clave de estilo distingue estilos distintos", P.claveEstilo({ bl: 1 }) !== P.claveEstilo({ it: 1 }));
  eq([P.anchoAPx(30), P.pxAAncho(P.anchoAPx(30))], [215, 30], "ancho de columna de ida y vuelta");
  eq([P.altoAPx(15), P.pxAAlto(P.altoAPx(15))], [20, 15], "alto de fila de ida y vuelta");
  eq(P.serialDeFecha(new Date(Date.UTC(2026, 11, 15))), 46371, "fecha → número de serie de Excel");

  eq(P.contenidoDeCelda({ v: 8, t: 2 }), { tipo: "valor", valor: 8 }, "un número");
  eq(P.contenidoDeCelda({ v: "8", t: 2 }), { tipo: "valor", valor: 8 }, "un número que llegó como texto");
  eq(P.contenidoDeCelda({ v: 1, t: 3 }), { tipo: "valor", valor: true }, "un booleano");
  eq(P.contenidoDeCelda({ f: "=SUM(A1:A2)", v: 3 }), { tipo: "formula", formula: "SUM(A1:A2)", resultado: 3 }, "una fórmula con su resultado");
  eq(P.contenidoDeCelda({ p: { body: { dataStream: "uno\rdos\r\n" } } }), { tipo: "valor", valor: "uno\ndos" }, "el texto con formato (saltos de línea)");
  eq(P.contenidoDeCelda({ v: "" }), { tipo: "vacio" }, "texto vacío es vacío");
  eq(P.contenidoDeCelda({ s: "s1" }), { tipo: "vacio" }, "solo formato es vacío");
  ok("misma fórmula con espacios es la misma", P.mismoContenido({ tipo: "formula", formula: "A1 + B1", resultado: 1 }, { tipo: "formula", formula: "A1+B1", resultado: 2 }));
  ok("8 y 8.0000000001 son el mismo número", P.mismoContenido({ tipo: "valor", valor: 8 }, { tipo: "valor", valor: 8.0000000001 }));
  ok("8 y «8» no son lo mismo", !P.mismoContenido({ tipo: "valor", valor: 8 }, { tipo: "valor", valor: "8" }));
  ok("#N/A es error de Excel", P.esErrorExcel("#N/A") && P.esErrorExcel("#NAME?") && !P.esErrorExcel("#hola"));
  eq(P.rangoA1({ startRow: 0, endRow: 1, startColumn: 26, endColumn: 27 }), "AA1:AB2", "rango combinado en A1");

  console.log("\n2) sanearLibroU: lo que llega del navegador");
  ok("un libro mínimo pasa", P.sanearLibroU(libroMin()).ok);
  ok("algo que no es libro no pasa", !P.sanearLibroU({ hola: 1 }).ok && !P.sanearLibroU(null).ok && !P.sanearLibroU("x").ok);
  ok("sin hojas no pasa", !P.sanearLibroU({ ...libroMin(), sheetOrder: [] }).ok);
  const hoja = (extra) => ({ id: "h1", name: "1A", rowCount: 300, columnCount: 26, cellData: {}, mergeData: [], rowData: {}, columnData: {}, ...extra });
  ok("nombre de hoja con «/» no pasa", !P.sanearLibroU(libroMin({ h1: hoja({ name: "1/A" }) })).ok);
  ok("nombre de hoja de más de 31 no pasa", !P.sanearLibroU(libroMin({ h1: hoja({ name: "x".repeat(32) }) })).ok);
  ok("dos hojas con el mismo nombre no pasan", !P.sanearLibroU(libroMin({ h1: hoja(), h2: hoja({ id: "h2", name: "1a" }) })).ok);
  const muchas = Object.fromEntries(Array.from({ length: 31 }, (_, i) => [`h${i}`, hoja({ id: `h${i}`, name: `H${i}` })]));
  ok("más de 30 hojas no pasan", !P.sanearLibroU(libroMin(muchas)).ok);
  ok("un dato en la fila 301 no pasa", !P.sanearLibroU(libroMin({ h1: hoja({ cellData: { 300: { 0: { v: "x" } } } }) })).ok);
  ok("un dato en la columna 81 no pasa", !P.sanearLibroU(libroMin({ h1: hoja({ cellData: { 0: { 80: { v: "x" } } } }) })).ok);
  const soloFormato = P.sanearLibroU(libroMin({ h1: hoja({ cellData: { 300: { 0: { s: { bl: 1 } } } } }) }));
  ok("formato sin dato fuera de la cota se ignora (no falla)", soloFormato.ok && !soloFormato.libro.sheets.h1.cellData[300]);
  ok("un texto de más de 32767 no pasa", !P.sanearLibroU(libroMin({ h1: hoja({ cellData: { 0: { 0: { v: "x".repeat(32768) } } } }) })).ok);
  ok("una fórmula de más de 8192 no pasa", !P.sanearLibroU(libroMin({ h1: hoja({ cellData: { 0: { 0: { f: "=" + "1+".repeat(4100) + "1" } } } }) })).ok);
  const raro = P.sanearLibroU(libroMin({ h1: hoja({ cellData: { 0: { 0: { v: { a: 1 }, s: { cl: { rgb: "red;background:url(x)" }, bl: 1, zz: 9 } } } } }) }));
  eq(raro.ok && raro.libro.sheets.h1.cellData[0][0], { s: { bl: 1 } }, "valores que no son texto/número/booleano y colores raros se descartan");
  const mal = P.sanearLibroU(libroMin({ h1: hoja({ mergeData: [{ startRow: 2, endRow: 1, startColumn: 0, endColumn: 0 }, { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 }, { startRow: 0, endRow: 0, startColumn: 0, endColumn: 2 }] }) }));
  eq(mal.ok && mal.libro.sheets.h1.mergeData, [{ startRow: 0, endRow: 0, startColumn: 0, endColumn: 2 }], "combinadas al revés o de una celda se descartan");
  const claves = P.sanearLibroU(libroMin({ h1: hoja({ cellData: { "-1": { 0: { v: 1 } }, abc: { 0: { v: 1 } }, 0: { "1e3": { v: 1 } } } }) }));
  eq(claves.ok && claves.libro.sheets.h1.cellData, {}, "índices que no son enteros no escriben");
}

async function pruebasEstructura() {
  console.log("\n3) estructura: Univer, ExcelJS, capacidades y «solo guardar»");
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
  const conUniver = archivos
    .filter((f) => /from\s+["']@univerjs\//.test(fs.readFileSync(f, "utf8")))
    .map((f) => path.relative(raiz, f).replace(/\\/g, "/"));
  eq(conUniver, ["app/components/editor-excel-univer.tsx"], "solo un archivo importa Univer");
  ok("ese archivo es de navegador", /^\s*["']use client["']/.test(leer("app/components/editor-excel-univer.tsx")));
  ok("el editor carga Univer con next/dynamic y sin SSR", /dynamic\(\(\) => import\("\.\/editor-excel-univer"\)[\s\S]{0,40}ssr: false/.test(leer("app/components/editor-excel.tsx")));
  const importanLienzo = archivos.filter((f) => /from\s+["'](\.\/|@\/app\/components\/)editor-excel-univer["']/.test(fs.readFileSync(f, "utf8")) && !/import type/.test(fs.readFileSync(f, "utf8").match(/.*editor-excel-univer.*/)?.[0] ?? ""));
  eq(importanLienzo.map((f) => path.relative(raiz, f)), [], "nadie importa el lienzo de forma estática (solo su tipo)");
  ok("sin dangerouslySetInnerHTML en el editor", !/dangerouslySetInnerHTML/.test(leer("app/components/editor-excel.tsx") + leer("app/components/editor-excel-univer.tsx")));

  const acciones = leer("app/actions/editor-excel.ts");
  const capacidad = (fn) => {
    const i = acciones.indexOf(`export async function ${fn}(`);
    const cuerpo = acciones.slice(i, acciones.indexOf("\nexport ", i + 10) > 0 ? acciones.indexOf("\nexport ", i + 10) : undefined);
    return [...cuerpo.matchAll(/exigir\("([a-z_]+\.[a-z_]+)"\)/g)].map((m) => m[1]);
  };
  const esperado = {
    actionAbrirExcelPlantilla: "plantilla.editar_materia",
    actionGuardarExcelPlantilla: "plantilla.editar_materia",
    actionAbrirExcelCalificaciones: "materia.descargar_plantilla",
    actionGuardarExcelCalificaciones: "materia.descargar_plantilla",
    actionBajarExcelCalificaciones: "materia.descargar_plantilla",
    actionAbrirExcelAsistencia: "asistencia.subir",
    actionGuardarExcelAsistencia: "asistencia.subir",
    actionBajarExcelAsistencia: "asistencia.subir",
    actionAbrirExcelLibro: "registro_parciales.cargar",
    actionGuardarExcelLibro: "registro_parciales.cargar",
    actionBajarExcelLibro: "registro_parciales.cargar",
  };
  for (const [fn, cap] of Object.entries(esperado)) eq(capacidad(fn), [cap], `${fn} exige ${cap}`);
  const exportadas = [...acciones.matchAll(/export async function (\w+)/g)].map((m) => m[1]).sort();
  eq(exportadas, Object.keys(esperado).sort(), "no hay otras actions en editor-excel");
  ok("la plantilla se autoriza con el dueño activo (autorizarClavePlantilla)", /autorizarClavePlantilla\(/.test(acciones));
  ok("el profesor sale de la sesión, nunca del cliente", /profesorDe\(g\.sesion\.profesorId\)/.test(acciones) && !/profesorId:\s*e\.datos/.test(acciones));

  const trabajo = leer("lib/escolar/excel-vista/excel-trabajo.ts");
  ok("«Guardar» no publica ni importa nada", !/guardarExcelPublicado|publicarPlantilla|publicarExcelTrasSubida|importar|confirmar/i.test(trabajo.replace(/\/\*\*[\s\S]*?\*\//g, "")));
  ok("las plantillas se guardan como borrador (subirPlantilla)", /subirPlantilla\(/.test(trabajo));
  ok("lo guardado se revisa con las cotas del visor (leerLibroXlsx)", /leerLibroXlsx\(r\.bytes\)/.test(trabajo));
  ok("el gzip se descomprime con tope", /maxOutputLength: MAX_JSON_LIBRO/.test(trabajo));
  ok("si lo guardado cambió, no se pisa (base)", /AVISO_CONFLICTO/.test(trabajo));
  ok("la copia de trabajo de materia es por profesor", /trabajo\/calificaciones\/\$\{c\.grupoMateriaId\}\/\$\{c\.profesorId\}/.test(trabajo) && /trabajo\/asistencia\/\$\{c\.grupoMateriaId\}\/\$\{c\.evaluacionId \?\? "-"\}\/\$\{c\.profesorId\}/.test(trabajo));

  for (const [panel, accion] of [
    ["app/components/plantillas-excel-panel.tsx", "actionAbrirExcelPlantilla"],
    ["app/components/asistencias-panel.tsx", "actionAbrirExcelAsistencia"],
    ["app/components/asistencias-panel.tsx", "actionAbrirExcelCalificaciones"],
    ["app/components/registro-parciales-panel.tsx", "actionAbrirExcelLibro"],
  ]) ok(`${path.basename(panel)} ofrece editar (${accion})`, leer(panel).includes(accion) && leer(panel).includes("<EditorExcel"));
}

/* ══════════════════════════════════════════════════════════════════════ */

async function pruebasIo() {
  const { default: ExcelJS } = await import("exceljs");
  const E = await import("../lib/escolar/excel-vista/libro-editable.ts");
  const P = await import("../lib/escolar/excel-vista/libro-univer-puro.ts");
  const T = await import("../lib/escolar/excel-vista/excel-trabajo.ts");

  console.log("\n4) abrir y guardar de verdad (ExcelJS)");
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("1A");
  ws.getCell("A1").value = "REGISTRO 1A";
  ws.getCell("A1").font = { bold: true, size: 14 };
  ws.mergeCells("A1:D1");
  ws.addRow(["CURP", "NOMBRE", "P1", "PROM"]);
  ws.getRow(2).eachCell((c) => {
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD9E1F2" } };
  });
  ws.addRow(["XEXX010101HNEXXXA1", "ALUMNO UNO", 8, null]);
  ws.addRow(["XEXX010101HNEXXXA2", { richText: [{ text: "ALUMNO " }, { font: { bold: true }, text: "DOS" }] }, 9, null]);
  ws.getCell("D3").value = { formula: "C3*1", result: 8, shareType: "shared", ref: "D3:D4" };
  ws.getCell("D4").value = { sharedFormula: "D3", result: 9 };
  ws.getColumn(2).width = 30;
  ws.views = [{ state: "frozen", ySplit: 2 }];
  wb.addWorksheet("Borrar").getCell("A1").value = "x";
  const bytes = new Uint8Array(await wb.xlsx.writeBuffer());

  const a = await E.xlsxALibroU(bytes, "x.xlsx");
  ok("abre", a.ok);
  const h = a.libro.sheets.h1;
  eq(h.cellData[3][3].f, "=C4*1", "la fórmula compartida llega trasladada a su celda");
  eq(h.cellData[3][1].v, "ALUMNO DOS", "el texto enriquecido llega como su texto");
  eq(h.mergeData, [{ startRow: 0, endRow: 0, startColumn: 0, endColumn: 3 }], "la combinada llega");
  eq(h.columnData[1], { w: 215 }, "el ancho llega en px");
  eq(h.freeze, { xSplit: 0, ySplit: 2, startRow: 2, startColumn: 0 }, "el inmovilizado llega");
  ok("el fondo del encabezado llega como estilo", P.estiloDe(h.cellData[1][0], a.libro.styles)?.bg?.rgb === "#d9e1f2");

  const sinCambios = await E.aplicarLibroU(bytes, "x.xlsx", P.sanearLibroU(a.libro).libro);
  eq(sinCambios.ok && sinCambios.cambios, 0, "guardar sin tocar nada no escribe ni una celda");

  const l = JSON.parse(JSON.stringify(a.libro));
  l.sheets.h1.cellData[2][2] = { v: 10, t: 2 };
  l.sheets.h1.cellData[2][3] = { f: "=C3*1", v: 10, t: 2 };
  l.sheets.h1.cellData[2][1] = { ...l.sheets.h1.cellData[2][1], s: { bl: 1 } };
  l.sheets.h1.cellData[5] = { 0: { v: "NUEVO", t: 1 } };
  l.sheets.h1.mergeData.push({ startRow: 6, endRow: 6, startColumn: 0, endColumn: 1 });
  l.sheets.h1.columnData[2] = { w: 100 };
  l.sheets.h1.name = "Grupo 1A";
  delete l.sheets.h2;
  l.sheetOrder = ["h1", "nueva"];
  l.sheets.nueva = { id: "nueva", name: "Notas", rowCount: 300, columnCount: 26, cellData: { 0: { 0: { v: "hola" } } }, mergeData: [], rowData: {}, columnData: {} };
  const s = P.sanearLibroU(l);
  const r = await E.aplicarLibroU(bytes, "x.xlsx", s.libro);
  ok("aplica los cambios", r.ok && r.cambios > 0, r.ok ? "" : r.error);
  const wb2 = new ExcelJS.Workbook();
  await wb2.xlsx.load(r.bytes);
  const w2 = wb2.getWorksheet("Grupo 1A");
  ok("la hoja se renombró", Boolean(w2) && !wb2.getWorksheet("1A"));
  eq(w2.getCell("C3").value, 10, "el valor cambió");
  eq(w2.getCell("D3").value, { formula: "C3*1", result: 10 }, "la fórmula guarda su resultado nuevo (lo que lee el visor)");
  eq(w2.getCell("D4").value, { formula: "C4*1", result: 9 }, "la otra copia de la fórmula compartida queda suelta y bien");
  ok("la negrita se aplicó", w2.getCell("B3").font?.bold === true);
  ok("el estilo compartido no se contagió", !w2.getCell("A3").font?.bold && !w2.getCell("B4").font?.bold);
  ok("el texto enriquecido no tocado se conserva", Array.isArray(w2.getCell("B4").value?.richText));
  eq(w2.getCell("A6").value, "NUEVO", "una fila nueva");
  eq(w2.model.merges.sort(), ["A1:D1", "A7:B7"], "la combinada nueva y la vieja");
  eq(w2.getColumn(3).width, P.pxAAncho(100), "el ancho nuevo");
  eq(w2.getColumn(2).width, 30, "el ancho no tocado sigue igual");
  ok("la hoja quitada ya no está y la nueva sí", !wb2.getWorksheet("Borrar") && wb2.getWorksheet("Notas")?.getCell("A1").value === "hola");
  ok("el fondo del encabezado se conserva", w2.getCell("A2").fill?.fgColor?.argb === "FFD9E1F2");

  // Un error que el editor no supo calcular no pisa el resultado guardado.
  const l3 = JSON.parse(JSON.stringify(a.libro));
  l3.sheets.h1.cellData[2][3] = { f: "=C3*1", v: "#NAME?", t: 1 };
  const r3 = await E.aplicarLibroU(bytes, "x.xlsx", P.sanearLibroU(l3).libro);
  const wb3 = new ExcelJS.Workbook();
  await wb3.xlsx.load(r3.bytes);
  eq(wb3.getWorksheet("1A").getCell("D3").value?.result, 8, "un #NAME? del editor no borra el resultado que guardó Excel");

  // Combinada que se cruza con otra: error claro, no un archivo roto.
  const l4 = JSON.parse(JSON.stringify(a.libro));
  l4.sheets.h1.mergeData.push({ startRow: 0, endRow: 1, startColumn: 2, endColumn: 5 });
  const r4 = await E.aplicarLibroU(bytes, "x.xlsx", P.sanearLibroU(l4).libro);
  ok("una combinada que se cruza se rechaza", !r4.ok);

  console.log("\n5) el libro comprimido que manda el navegador");
  const comprimido = gzipSync(Buffer.from(JSON.stringify(a.libro)));
  const lc = T.leerLibroComprimido(new Uint8Array(comprimido));
  ok("un gzip bueno se lee y se sanea", lc.ok && lc.libro.sheetOrder.length === 2);
  ok("algo que no es gzip se rechaza", !T.leerLibroComprimido(new Uint8Array([1, 2, 3])).ok);
  ok("un gzip de algo que no es JSON se rechaza", !T.leerLibroComprimido(new Uint8Array(gzipSync(Buffer.from("{no")))).ok);
  const bomba = gzipSync(Buffer.alloc(P.MAX_JSON_LIBRO + 1024, 32));
  ok(`una «bomba» de ${Math.round(bomba.length / 1024)} KB que se infla a más de 12 MB se rechaza`, !T.leerLibroComprimido(new Uint8Array(bomba)).ok);
  eq(T.rutaDeTrabajo({ tipo: "libro", periodoId: "p1" }), "trabajo/libro/p1.xlsx", "ruta de la copia del libro");

  const inicial = await E.xlsxALibroU(await E.libroInicial(), "plantilla.xlsx");
  eq(inicial.ok && [inicial.libro.sheets[inicial.libro.sheetOrder[0]].cellData[0][0].v, inicial.libro.sheets[inicial.libro.sheetOrder[0]].cellData[0][1].v], ["CURP", "NOMBRE"], "la hoja para empezar trae CURP y NOMBRE");
}

if (modoIo) {
  await pruebasIo();
} else {
  await pruebasPuras();
  await pruebasEstructura();
  console.log("\n4–5) proceso hijo con --conditions=react-server");
  const hijo = spawnSync(process.execPath, ["--conditions=react-server", "--no-warnings", path.join(raiz, "scripts/test-editor-excel.mjs"), "--io"], { encoding: "utf8" });
  process.stdout.write(hijo.stdout ?? "");
  process.stderr.write(hijo.stderr ?? "");
  ok("abrir y guardar reales en verde", hijo.status === 0, `(salida ${hijo.status})`);
}

console.log(`\n${pasadas} pasadas, ${fallos} fallidas`);
process.exit(fallos ? 1 : 0);
