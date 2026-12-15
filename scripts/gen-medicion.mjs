#!/usr/bin/env node
/**
 * gen-medicion.mjs — convierte la salida de un instrumento de rendimiento en una
 * medición de `docs/sistema/mediciones/` (PROMPT AJ).
 *
 * QUÉ MIDE: nada por su cuenta. Lee la salida que ya guardó `fase11-perfil.mjs` o
 *   `fase11-carga.mjs` con `--salida=x.json`, comprueba que se midió con los
 *   parámetros que exige su instrumento en `docs/sistema/metricas.json` y calcula
 *   los `valores` de sus métricas. Rechaza (sale con 1 y no escribe) lo que no es
 *   comparable: otros parámetros, un escenario que falta, un paso con ERROR, la
 *   máquina de carga saturada o una carga que terminó antes de tiempo sin fallos.
 * QUÉ ESCRIBE: sin `--escribir`, nada (imprime lo que escribiría). Con `--escribir`,
 *   UN archivo nuevo `docs/sistema/mediciones/AAAA-MM-DD_HHMM_<instrumento>.json`
 *   con la fecha UTC de la salida. Nunca pisa uno existente. No toca la red, la
 *   base ni `.env.local`, y nunca escribe `metricas.json`.
 * CÓMO SE EJECUTA:
 *   node scripts/gen-medicion.mjs --instrumento=perfil|escalera|rafaga --desde=<salida.json> [--escribir]
 *   `--raiz=<dir>` cambia la raíz del repo (lo usa `test-metricas.mjs` con una carpeta temporal).
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { validarMetricas, medicionDesdeSalida, validarMedicion } from "./metricas-puro.mjs";

const args = process.argv.slice(2);
const opt = (n) => args.find((a) => a.startsWith(`--${n}=`))?.split("=").slice(1).join("=");
const raiz = path.resolve(opt("raiz") ?? path.join(import.meta.dirname, ".."));
const instrumento = opt("instrumento");
const desde = opt("desde");
const ESCRIBIR = args.includes("--escribir");

function salir(mensaje) {
  console.error(`RECHAZADA: ${mensaje}`);
  console.error("No se escribió nada.");
  process.exit(1);
}

if (!instrumento || !desde) salir("faltan --instrumento=<id> y --desde=<salida.json>");

const rutaMetricas = path.join(raiz, "docs", "sistema", "metricas.json");
let doc;
try {
  doc = JSON.parse(fs.readFileSync(rutaMetricas, "utf8"));
} catch (e) {
  salir(`no se pudo leer docs/sistema/metricas.json (${e.message})`);
}
const errores = validarMetricas(doc);
if (errores.length) salir(`metricas.json mal formado:\n  - ${errores.join("\n  - ")}`);

let bytes;
let salida;
try {
  bytes = fs.readFileSync(path.resolve(desde));
  salida = JSON.parse(bytes.toString("utf8"));
} catch (e) {
  salir(`no se pudo leer la salida ${desde} (${e.message})`);
}

const origen = { archivo: path.basename(desde), sha256: createHash("sha256").update(bytes).digest("hex") };
const r = medicionDesdeSalida({ doc, instrumento, salida, origen });
if (r.error) salir(r.error);

const propios = validarMedicion(r.nombre, r.medicion, doc);
if (propios.length) salir(`la medición generada no pasa su propia validación:\n  - ${propios.join("\n  - ")}`);

const carpeta = path.join(raiz, "docs", "sistema", "mediciones");
const destino = path.join(carpeta, r.nombre);
const relativo = path.relative(raiz, destino).split(path.sep).join("/");
if (fs.existsSync(destino)) salir(`${relativo} ya existe: una medición no se pisa`);

console.log(`Medición «${instrumento}» de ${r.medicion.fecha} → ${relativo}`);
for (const [id, valor] of Object.entries(r.medicion.valores)) {
  const m = doc.metricas.find((x) => x.id === id);
  console.log(`  ${id} = ${valor} ${m.unidad} (umbral ${m.umbral ?? "sin fijar"}, peor si ${m.peor_si})`);
}
console.log("  detalle:");
for (const linea of JSON.stringify(r.medicion.detalle, null, 1).split("\n")) console.log(`    ${linea}`);

if (!ESCRIBIR) {
  console.log("\nSin --escribir: no se escribió nada.");
  process.exit(0);
}
fs.mkdirSync(carpeta, { recursive: true });
// `wx`: crear en exclusiva. Si otro proceso escribió el mismo nombre entre la
// comprobación de arriba y aquí, falla en lugar de pisarlo.
fs.writeFileSync(destino, `${JSON.stringify(r.medicion, null, 1)}\n`, { flag: "wx" });
console.log(`\nEscrita ${relativo}. Siguiente: npm run verificar:metricas`);
