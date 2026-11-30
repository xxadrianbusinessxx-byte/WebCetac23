#!/usr/bin/env node
/**
 * test-seguimiento-medico-importar.mjs — suite pura de
 * `lib/escolar/alumno/seguimiento-medico-importar-puro.ts` (subida masiva del
 * seguimiento médico por Excel, 2026-11-30) y de su contrato con
 * `supabase/crear-seguimiento-medico-etiquetas.sql`.
 *
 * QUÉ MIDE: qué es cada columna (CURP, nombre, etiqueta fija, extra, nueva o
 *           ignorada), qué dice cada celda (vacía = no tocar, BORRAR = quitar,
 *           X/Sí/No, tipo de sangre), que la CURP —y no la hoja ni el nombre—
 *           decide el alumno, que las CURP inválidas y repetidas se apartan, la
 *           vista previa (encontrados, no encontrados, cambios, nombres que no
 *           coinciden), los lotes, la plantilla en sus tres formatos, que la
 *           plantilla se vuelve a leer sin perder columnas, y que el SQL recibe
 *           los mismos parámetros que manda TypeScript.
 * QUÉ ESCRIBE: nada. Carga los `.ts` y lee el `.sql` del filesystem.
 * CÓMO SE EJECUTA: node scripts/test-seguimiento-medico-importar.mjs
 */
import fs from "node:fs";
import path from "node:path";

const M = await import("../lib/escolar/alumno/seguimiento-medico-importar-puro.ts");
const H = await import("../lib/escolar/alumno/seguimiento-medico-puro.ts");
const { CAMPOS_SEGUIMIENTO_MEDICO } = await import("../lib/escolar/alumno/grupos-campos-personales.ts");

let pasadas = 0;
let fallos = 0;
function ok(nombre, cond, detalle = "") {
  if (cond) { pasadas++; console.log(`  ok  ${nombre}`); }
  else { fallos++; console.error(`  FALLA ${nombre} ${detalle}`); }
}
const eq = (a, b, nombre) =>
  ok(nombre, JSON.stringify(a) === JSON.stringify(b), `→ ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);

const CURP1 = "GOMA050101HDFRRLA1";
const CURP2 = "PELJ060202MDFRPNA2";
const CURP3 = "LOPE070303HDFPRRA3";
const CATALOGO = [{ clave: "ASMA", nombre: "Asma", orden: 0 }];
const EXTRAS = new Map(CATALOGO.map((e) => [e.clave, e]));

/* ── 1. Qué es cada columna ─────────────────────────────────────────────── */
console.log("\nqué es cada columna");
eq(M.resolverEncabezado("CURP", EXTRAS), { tipo: "curp" }, "CURP");
eq(M.resolverEncabezado("curp del alumno", EXTRAS), { tipo: "curp" }, "«curp del alumno» también es la CURP (alias del roster)");
eq(M.resolverEncabezado("Clave_CURP", EXTRAS), { tipo: "curp" }, "«Clave_CURP» también");
ok("«sin curp aquí» NO es la columna CURP", M.resolverEncabezado("sin curp aquí", EXTRAS).tipo !== "curp");
eq(M.resolverEncabezado("Nombre", EXTRAS), { tipo: "nombre", parte: "nombres" }, "Nombre");
eq(M.resolverEncabezado("Alumno", EXTRAS), { tipo: "nombre", parte: "completo" }, "Alumno");
eq(M.resolverEncabezado("Número de control", EXTRAS), { tipo: "ignorar", motivo: null }, "número de control se ignora en silencio");
eq(M.resolverEncabezado("Apellido paterno", EXTRAS), { tipo: "nombre", parte: "paterno" }, "Apellido paterno");
eq(M.resolverEncabezado("GRUPO", EXTRAS), { tipo: "ignorar", motivo: null }, "GRUPO se ignora en silencio");
eq(M.resolverEncabezado("Tipo de sangre", EXTRAS).campo, "TIPO DE SANGRE", "etiqueta amigable → columna fija");
eq(M.resolverEncabezado("TIPO DE SANGRE", EXTRAS).campo, "TIPO DE SANGRE", "nombre de la columna → columna fija");
eq(M.resolverEncabezado("Enfermedad crónica", EXTRAS).campo, "ENFERMEDAD CRONICA", "con acento → columna fija");
eq(M.resolverEncabezado("grupo sanguíneo", EXTRAS).campo, "TIPO DE SANGRE", "alias → columna fija");
eq(M.resolverEncabezado("asma:", EXTRAS), { tipo: "extra", clave: "ASMA", etiqueta: "Asma" }, "etiqueta extra existente, sin importar mayúsculas ni «:»");
eq(M.resolverEncabezado("  Usa  inhalador ", EXTRAS), { tipo: "nueva", clave: "USA INHALADOR", etiqueta: "Usa inhalador" }, "encabezado desconocido → etiqueta nueva");
ok("«Correo» se ignora con motivo (es Información personal)", M.resolverEncabezado("Correo", EXTRAS).tipo === "ignorar" && !!M.resolverEncabezado("Correo", EXTRAS).motivo);
ok("«Edad» NO se vuelve etiqueta médica", M.resolverEncabezado("EDAD", EXTRAS).tipo === "ignorar");
ok("«__EMPTY_3» no es etiqueta", M.resolverEncabezado("__EMPTY_3", EXTRAS).tipo === "ignorar");
ok("«123» no es etiqueta", M.resolverEncabezado("123", EXTRAS).tipo === "ignorar");
ok("encabezado de 61 caracteres no es etiqueta", M.resolverEncabezado("A".repeat(61), EXTRAS).tipo === "ignorar");
for (const c of CAMPOS_SEGUIMIENTO_MEDICO) {
  ok(`la columna fija ${c} se reconoce por su nombre`, M.resolverEncabezado(c, EXTRAS).tipo === "fijo");
}

/* ── 2. Qué dice cada celda ─────────────────────────────────────────────── */
console.log("\nqué dice cada celda");
const ALERGIAS = { tipo: "fijo", campo: "ALERGIAS", etiqueta: "Alergias" };
const SANGRE = { tipo: "fijo", campo: "TIPO DE SANGRE", etiqueta: "Tipo de sangre" };
const TALLA = { tipo: "fijo", campo: "TALLA", etiqueta: "Talla" };
eq(M.interpretarCeldaMedica(null, ALERGIAS), { tipo: "sin-cambio" }, "vacía = no tocar");
eq(M.interpretarCeldaMedica("   ", ALERGIAS), { tipo: "sin-cambio" }, "solo espacios = no tocar");
eq(M.interpretarCeldaMedica("borrar", ALERGIAS), { tipo: "valor", valor: null }, "BORRAR = quitar el dato");
eq(M.interpretarCeldaMedica("x", ALERGIAS), { tipo: "valor", valor: "Sí" }, "X = Sí");
eq(M.interpretarCeldaMedica("si", ALERGIAS), { tipo: "valor", valor: "Sí" }, "si = Sí");
eq(M.interpretarCeldaMedica("NO", ALERGIAS), { tipo: "valor", valor: "No" }, "NO = No");
eq(M.interpretarCeldaMedica(true, ALERGIAS), { tipo: "valor", valor: "Sí" }, "VERDADERO = Sí");
eq(M.interpretarCeldaMedica("S", TALLA), { tipo: "valor", valor: "S" }, "«S» en Talla es una talla, no un sí");
eq(M.interpretarCeldaMedica(55.5, { tipo: "fijo", campo: "PESO", etiqueta: "Peso" }), { tipo: "valor", valor: "55.5" }, "número → texto");
eq(M.interpretarCeldaMedica("  Penicilina   y polen ", ALERGIAS), { tipo: "valor", valor: "Penicilina y polen" }, "texto libre, espacios simples");
eq(M.interpretarCeldaMedica("#N/A", ALERGIAS).tipo, "no-se-entiende", "error de Excel no se entiende");
eq(M.interpretarCeldaMedica("a".repeat(201), ALERGIAS).tipo, "no-se-entiende", "más de 200 caracteres no se entiende");
eq(M.interpretarCeldaMedica("o positivo", SANGRE), { tipo: "valor", valor: "O+" }, "«o positivo» → O+");
eq(M.interpretarCeldaMedica("0+", SANGRE), { tipo: "valor", valor: "O+" }, "«0+» → O+");
eq(M.interpretarCeldaMedica("ab neg", SANGRE), { tipo: "valor", valor: "AB-" }, "«ab neg» → AB-");
eq(M.interpretarCeldaMedica("A RH+", SANGRE), { tipo: "valor", valor: "A+" }, "«A RH+» → A+");
eq(M.interpretarCeldaMedica("X", SANGRE).tipo, "no-se-entiende", "X no es un tipo de sangre");
eq(M.interpretarCeldaMedica("C+", SANGRE).tipo, "no-se-entiende", "C+ no es un tipo de sangre");

/* ── 3. Leer el libro ───────────────────────────────────────────────────── */
console.log("\nleer el libro (la CURP decide, no la hoja)");
const libro = [
  {
    nombre: "1RO A",
    celdas: [
      ["Lista de salud"], // título encima: la fila de encabezados se busca
      ["No.", "CURP", "Nombre", "Tipo de sangre", "Alergias", "Asma", "Usa inhalador", "Correo"],
      [1, CURP1.toLowerCase(), "Gómez Martínez Raúl", "o+", "Polen", "X", "", "x@y.com"],
      [2, "NOESCURP", "Fulano", "A+", null, null, null, null],
      [3, CURP2, "Nombre Distinto", "Z+", "BORRAR", null, "Sí", null],
      [null, null, null, null, null, null, null, null],
    ],
  },
  {
    nombre: "2DO B",
    celdas: [
      ["CURP", "NOMBRE", "ALERGIAS"],
      [CURP3, "López Pérez Ernesto", "Nueces"],
      [CURP3, "López Pérez Ernesto", "Maní"],
      ["", "Sin curp", "Algo"],
    ],
  },
  { nombre: "Notas", celdas: [["sin curp aquí"], ["texto"]] },
  { nombre: "Vacía", celdas: [] },
];
const L = M.leerLibroMedico(libro, CATALOGO);
eq(L.hojas.map((h) => [h.nombre, h.alumnos, h.motivoIgnorada]), [
  ["1RO A", 2, null],
  ["2DO B", 2, null],
  ["Notas", 0, "No tiene columna CURP."],
  ["Vacía", 0, "Está vacía."],
], "resumen por hoja");
eq(L.etiquetasNuevas, [{ clave: "USA INHALADOR", nombre: "Usa inhalador" }], "una etiqueta nueva");
eq(L.columnas.map((c) => `${c.etiqueta}:${c.tipo}`), ["Tipo de sangre:fijo", "Alergias:fijo", "Asma:extra", "Usa inhalador:nueva"], "columnas reconocidas");
eq(L.curpsInvalidas.map((x) => `${x.hoja}:${x.fila}:${x.valor}`), ["1RO A:4:NOESCURP", "2DO B:4:"], "CURP inválidas y vacías, con hoja y fila de Excel");
eq(L.curpsDuplicadas.map((d) => [d.curp, d.lugares.length]), [[CURP3, 2]], "CURP repetida");
ok("la CURP repetida NO se aplica", !L.filas.some((f) => f.curp === CURP3));
eq(L.celdasNoEntendidas.map((c) => `${c.curp}:${c.columna}:${c.valor}`), [`${CURP2}:Tipo de sangre:Z+`], "celda que no se entiende");
ok("«Correo» quedó en ignorados con motivo", L.encabezadosIgnorados.some((x) => x.encabezado === "Correo"));
const f1 = L.filas.find((f) => f.curp === CURP1);
eq(f1 && { fijos: f1.fijos, extras: f1.extras, nombre: f1.nombre, fila: f1.fila },
  { fijos: { "TIPO DE SANGRE": "O+", ALERGIAS: "Polen" }, extras: { ASMA: "Sí" }, nombre: "Gómez Martínez Raúl", fila: 3 },
  "fila 1: CURP en minúsculas normalizada, celda vacía no se incluye");
const f2 = L.filas.find((f) => f.curp === CURP2);
eq(f2 && { fijos: f2.fijos, extras: f2.extras }, { fijos: { ALERGIAS: null }, extras: { "USA INHALADOR": "Sí" } }, "fila 2: BORRAR = null; la celda no entendida se aparta");
eq(L.bloqueo, null, "el libro se puede aplicar");

console.log("\nmismo alumno, otro formato de libro: misma lectura");
const unaHoja = M.leerLibroMedico([{ nombre: "Toda la escuela", celdas: [["CURP", "GRADO", "GRUPO", "Tipo de sangre"], [CURP1, "1RO", "A", "O+"]] }], CATALOGO);
eq(unaHoja.filas[0].fijos, { "TIPO DE SANGRE": "O+" }, "hoja única con grado y grupo");
const otroNombre = M.leerLibroMedico([{ nombre: "3RO C · RH", celdas: [["CURP", "Tipo de sangre"], [CURP1, "O+"]] }], CATALOGO);
eq(otroNombre.filas[0].curp, CURP1, "el nombre de la hoja no define al alumno");

console.log("\nbloqueos");
eq(M.leerLibroMedico([{ nombre: "x", celdas: [["Nombre"], ["Ana"]] }], CATALOGO).bloqueo, "Ninguna hoja tiene una columna CURP.", "sin CURP en ninguna hoja");
eq(M.leerLibroMedico([{ nombre: "x", celdas: [["CURP", "Nombre", "Grupo"], [CURP1, "Ana", "A"]] }], CATALOGO).bloqueo,
  "El archivo no trae ninguna columna de seguimiento médico.", "sin columnas médicas");
const muchas = Array.from({ length: M.MAX_ETIQUETAS_NUEVAS + 1 }, (_, i) => `Etiqueta rara ${String.fromCharCode(65 + i)}`);
ok("demasiadas etiquetas nuevas bloquea", (M.leerLibroMedico([{ nombre: "x", celdas: [["CURP", ...muchas], [CURP1]] }], CATALOGO).bloqueo ?? "").includes("etiquetas nuevas"));
const repetida = M.leerLibroMedico([{ nombre: "x", celdas: [["CURP", "Alergias", "ALERGIAS"], [CURP1, "a", "b"]] }], CATALOGO);
eq([repetida.filas[0].fijos, repetida.encabezadosIgnorados.length], [{ ALERGIAS: "a" }, 1], "columna repetida: gana la primera y se avisa");

/* ── 4. Vista previa ────────────────────────────────────────────────────── */
console.log("\nvista previa");
const actuales = new Map([
  [CURP1, { nombre: "GOMEZ MARTINEZ RAUL", fijos: { "TIPO DE SANGRE": "O+", ALERGIAS: null }, extras: {} }],
  [CURP2, { nombre: "PEREZ JUAREZ ANA", fijos: { ALERGIAS: "Polvo" }, extras: {} }],
]);
const { previa: P, filasConCambios } = M.previsualizarImportacionMedica(L, actuales);
eq(P.encontrados, 2, "dos alumnos encontrados");
eq(P.totales.noEncontrados, 0, "ninguno sin encontrar");
eq(P.celdasQueCambian, 4, "cambian: alergias + asma de 1; alergias + inhalador de 2 (O+ igual no cuenta)");
eq(P.celdasQueSeVacian, 1, "se vacía 1 (alergias de 2)");
eq(P.alumnosConCambios, 2, "dos alumnos con cambios");
eq(P.nombresDistintos.map((x) => x.curp), [CURP2], "solo avisa del nombre que no coincide (acentos y orden no cuentan)");
ok("puede aplicarse", P.puedeAplicar && P.bloqueo === null);
eq(P.etiquetasNuevas, ["Usa inhalador"], "la vista previa enseña la etiqueta nueva");
const { previa: P2 } = M.previsualizarImportacionMedica(L, new Map([[CURP1, actuales.get(CURP1)]]));
eq(P2.noEncontrados.map((x) => x.curp), [CURP2], "CURP válida que no está en ALUMNOS → no encontrada");
const sinCambio = M.leerLibroMedico([{ nombre: "x", celdas: [["CURP", "Tipo de sangre"], [CURP1, "O+"]] }], CATALOGO);
const P3 = M.previsualizarImportacionMedica(sinCambio, actuales).previa;
ok("un archivo que no cambia nada no se puede aplicar", P3.alumnosConCambios === 0 && !P3.puedeAplicar);

/* ── 5. Lotes ───────────────────────────────────────────────────────────── */
console.log("\nlotes para la función SQL");
const lotes = M.planLotesImportacion(filasConCambios, 1);
eq(lotes.length, 2, "un alumno por lote con tamaño 1");
eq(lotes[0][0], {
  curp: CURP1,
  patch: { "TIPO DE SANGRE": "O+", ALERGIAS: "Polen" },
  campos_auditados: ["TIPO DE SANGRE", "ALERGIAS"],
  extras: { ASMA: "Sí" },
}, "patch en el orden del apartado, auditados = las claves del patch");
eq(lotes[1][0].patch, { ALERGIAS: null }, "BORRAR viaja como null");
eq(M.planLotesImportacion([], 100), [], "sin filas, sin lotes");

/* ── 6. Plantilla ───────────────────────────────────────────────────────── */
console.log("\nplantilla en tres formatos");
const alumnos = [
  { curp: CURP2, nombre: "PEREZ JUAREZ ANA", grado: "3RO", grupo: "A", carrera: "RH" },
  { curp: CURP1, nombre: "GOMEZ MARTINEZ RAUL", grado: "1RO", grupo: "A", carrera: "MECATRONICA" },
  { curp: CURP3, nombre: "LOPEZ PEREZ ERNESTO", grado: "3RO", grupo: "A", carrera: "MECATRONICA" },
];
const porGrupo = M.planPlantillaMedica("por-grupo", alumnos, CATALOGO);
eq(porGrupo.map((h) => h.nombre), ["1RO A · MECATRONICA", "3RO A · MECATRONICA", "3RO A · RH"], "una hoja por grupo: grado+grupo+carrera, en orden");
const enc = porGrupo[0].filas[0];
eq(enc.slice(0, 5), ["CURP", "NOMBRE", "GRADO", "GRUPO", "CARRERA"], "identidad con grupo");
eq(enc.slice(5, 15), M.etiquetasFijas().map((e) => e.etiqueta), "las diez etiquetas fijas");
eq(enc[15], "Asma", "las extra al final");
ok("celdas médicas vacías", porGrupo[0].filas[1].slice(5).every((c) => c === ""));
eq(porGrupo[0].anchos.length, enc.length, "un ancho por columna");
const escuela = M.planPlantillaMedica("escuela", alumnos, CATALOGO);
eq([escuela.length, escuela[0].filas.slice(1).map((f) => f[0])], [1, [CURP1, CURP3, CURP2]], "toda la escuela: una hoja, por grupo");
const sinDividir = M.planPlantillaMedica("sin-dividir", alumnos, CATALOGO);
eq(sinDividir[0].filas[0].slice(0, 3), ["CURP", "NOMBRE", "Tipo de sangre"], "sin dividir: sin columnas de grupo");
eq(sinDividir[0].filas.slice(1).map((f) => f[1]), ["GOMEZ MARTINEZ RAUL", "LOPEZ PEREZ ERNESTO", "PEREZ JUAREZ ANA"], "sin dividir: orden alfabético");

console.log("\nla plantilla se vuelve a leer sin perder nada");
for (const formato of M.FORMATOS_PLANTILLA_MEDICA) {
  const hojas = M.planPlantillaMedica(formato, alumnos, CATALOGO).map((h) => ({ nombre: h.nombre, celdas: h.filas }));
  hojas[0].celdas[1][hojas[0].celdas[0].indexOf("Alergias")] = "Polen";
  const r = M.leerLibroMedico(hojas, CATALOGO);
  ok(`${formato}: todas las columnas reconocidas, ninguna nueva ni ignorada con motivo`,
    r.columnas.length === 11 && r.etiquetasNuevas.length === 0 && r.encabezadosIgnorados.length === 0 && r.bloqueo === null);
  eq(r.filas.length, 3, `${formato}: los tres alumnos`);
  eq(r.filas.filter((f) => Object.keys(f.fijos).length > 0).length, 1, `${formato}: solo la celda llena cuenta`);
}

console.log("\nnombres de hoja válidos");
const usados = new Set();
eq(M.nombreHojaExcel("3RO A: [RH]/x?*", usados), "3RO A- -RH--x--", "sin caracteres prohibidos");
eq(M.nombreHojaExcel("3ro a- -rh--x--", usados), "3ro a- -rh--x-- (2)", "sin repetirse (sin distinguir mayúsculas)");
ok("31 caracteres como máximo", M.nombreHojaExcel("X".repeat(40), usados).length === 31);
eq(M.nombreArchivoPlantillaMedica("por-grupo", "2026-2027"), "seguimiento-medico-por-grupo-2026-2027.xlsx", "nombre del archivo");

/* ── 7. Historial: las etiquetas extra se leen con su nombre ────────────── */
console.log("\nhistorial con etiquetas extra");
const [entrada] = H.entradasHistorialMedico([{
  id: 1, editor_rol: "administracion", editor_nombre: "ADMINISTRACION ESCOLAR",
  cambios: [
    { campo: "ALERGIAS", antes: null, despues: "Polen" },
    { campo: "extra:ASMA", etiqueta: "Asma", antes: null, despues: "Sí" },
  ],
  editado_at: "2026-11-30T18:00:00Z",
}]);
eq(entrada.cambios.map((c) => c.etiqueta), ["Alergias", "Asma"], "la fija con su etiqueta amigable, la extra con su nombre");

/* ── 8. Contrato con el SQL ─────────────────────────────────────────────── */
console.log("\ncontrato con supabase/crear-seguimiento-medico-etiquetas.sql");
const raiz = path.join(import.meta.dirname, "..");
const sql = fs.readFileSync(path.join(raiz, "supabase/crear-seguimiento-medico-etiquetas.sql"), "utf8");
const importar = fs.readFileSync(path.join(raiz, "lib/escolar/alumno/seguimiento-medico-importar.ts"), "utf8");
const individual = fs.readFileSync(path.join(raiz, "lib/escolar/alumno/seguimiento-medico.ts"), "utf8");
const params = (fn) => {
  const m = sql.match(new RegExp(`function public\\.${fn}\\(([\\s\\S]*?)\\)\\s*returns`));
  return m ? [...m[1].matchAll(/(p_\w+)/g)].map((x) => x[1]).sort() : null;
};
const enviados = (codigo, rpc) => {
  const i = codigo.indexOf(`rpc(${rpc}`);
  const bloque = i >= 0 ? codigo.slice(i, codigo.indexOf("});", i)) : "";
  return [...bloque.matchAll(/(p_\w+):/g)].map((x) => x[1]).sort();
};
eq(enviados(importar, "RPC_IMPORTAR"), params("importar_seguimiento_medico"), "importar_seguimiento_medico: mismos parámetros");
eq(enviados(individual, "RPC_ALUMNO"), params("guardar_seguimiento_medico_alumno"), "guardar_seguimiento_medico_alumno: mismos parámetros");
ok("las claves de cada fila del lote son las que lee la función",
  ["'curp'", "'patch'", "'campos_auditados'", "'extras'"].every((k) => sql.includes(`v_fila ->> ${k}`) || sql.includes(`v_fila -> ${k}`)));
ok("el historial de una extra lleva 'extra:' y su nombre en 'etiqueta'", sql.includes("'extra:' || v_etq.clave") && sql.includes("'etiqueta', v_etq.nombre"));
ok("reutiliza guardar_campos_personales_alumno (no reescribe las 14 columnas)", sql.includes("perform public.guardar_campos_personales_alumno("));
ok("el valor máximo del SQL es el de TypeScript", sql.includes(`char_length(valor) <= ${M.VALOR_MAX}`));
ok("el nombre máximo del SQL es el de TypeScript", sql.includes(`char_length(nombre) <= ${M.NOMBRE_ETIQUETA_MAX}`));
ok("RLS sin políticas (C20)", !/create policy/i.test(sql) && /enable row level security/.test(sql));
ok("las dos funciones solo para service_role", (sql.match(/to service_role;/g) ?? []).length === 2 && (sql.match(/from public, anon, authenticated;/g) ?? []).length === 2);

console.log(`\n${pasadas} pasadas, ${fallos} fallos`);
process.exit(fallos === 0 ? 0 : 1);
