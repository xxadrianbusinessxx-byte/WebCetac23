#!/usr/bin/env node
/**
 * verificar-metricas.mjs — que el rendimiento ganado no se pierda en silencio (PROMPT AJ).
 *
 * QUÉ MIDE: compara la medición más reciente de cada métrica de
 *   `docs/sistema/metricas.json` (en `docs/sistema/mediciones/`) con su umbral.
 *     M0        metricas.json bien formado y toda medición válida (`medicion/1`,
 *               con comando, solo métricas declaradas y con su instrumento) → falla
 *     dura      falla si la cifra viola el umbral
 *     trinquete falla si la viola; avisa si mejoró más de 5 % para que se apriete
 *     avisos    sin medición · umbral null · medición vieja (más de `vigencia_commits`
 *               commits que tocan lib/ o app/ desde el commit que la agregó)
 *   La lógica vive en `metricas-puro.mjs`; aquí solo se lee.
 * QUÉ ESCRIBE: nada. Solo lee el filesystem y `git log`. Sin red ni base: corre en
 *   el CI, que no tiene credenciales. Medir es aparte: `fase11-perfil.mjs` (y
 *   `fase11-carga.mjs`, solo la persona) con `--salida`, y después `gen-medicion.mjs`.
 * CÓMO SE EJECUTA: node scripts/verificar-metricas.mjs [--json] [--raiz=<dir>]
 *   Sale con 1 si alguna regla falla. `--json` imprime el resultado para otra
 *   herramienta (el panel, si un día la lee, en vez de recalcularlo: R6).
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { evaluar } from "./metricas-puro.mjs";

const args = process.argv.slice(2);
const raiz = path.resolve(args.find((a) => a.startsWith("--raiz="))?.slice("--raiz=".length) ?? path.join(import.meta.dirname, ".."));
const JSON_OUT = args.includes("--json");
const REL_METRICAS = "docs/sistema/metricas.json";
const REL_MEDICIONES = "docs/sistema/mediciones";

let doc = null;
try {
  doc = JSON.parse(fs.readFileSync(path.join(raiz, REL_METRICAS), "utf8"));
} catch (e) {
  doc = { _error: `no se pudo leer ${REL_METRICAS}: ${e.message}` };
}

const carpeta = path.join(raiz, REL_MEDICIONES);
const mediciones = fs.existsSync(carpeta)
  ? fs.readdirSync(carpeta)
      .filter((f) => f.endsWith(".json"))
      .sort()
      .map((nombre) => {
        try {
          return { nombre, med: JSON.parse(fs.readFileSync(path.join(carpeta, nombre), "utf8")) };
        } catch {
          return { nombre, med: null };
        }
      })
  : [];

// ── Vigencia: commits que tocan lib/ o app/ desde que se agregó la medición ──
function git(...a) {
  return execFileSync("git", a, { cwd: raiz, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
}
// Solo si esta raíz ES la del repo: una carpeta temporal dentro de otro repo no cuenta.
const mismaRuta = (a, b) => (process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b);
let conGit = false;
try {
  conGit = mismaRuta(path.resolve(git("rev-parse", "--show-toplevel")), raiz);
} catch {
  conGit = false;
}
function vigencia(nombre) {
  if (!conGit) return null;
  try {
    const sha = git("log", "--diff-filter=A", "--format=%H", "-1", "--", `${REL_MEDICIONES}/${nombre}`);
    if (!sha) return 0; // todavía no está en git: se acaba de medir
    return Number(git("rev-list", "--count", `${sha}..HEAD`, "--", "lib", "app"));
  } catch {
    return null;
  }
}

const r = evaluar({ doc, mediciones, vigencia });
if (doc?._error) r.filas[0].errores.unshift(doc._error);

if (JSON_OUT) {
  console.log(JSON.stringify({ conGit, ...r }, null, 1));
  process.exit(r.fallos ? 1 : 0);
}

console.log("Métricas de rendimiento — docs/sistema/metricas.json frente a docs/sistema/mediciones/\n");
for (const f of r.filas) {
  console.log(`  ${f.estado.padEnd(6)} ${f.id}  ${f.titulo}`);
  console.log(`         ${f.detalle}`);
  for (const e of f.errores ?? []) console.log(`         - ${e}`);
}
if (!conGit) console.log("\n  (sin git en esta raíz: la vigencia de las mediciones no se mide)");
console.log("");
if (r.fallos) {
  console.log(`${r.fallos} regla(s) incumplida(s). Un umbral no se afloja para que pase: se arregla la regresión,`);
  console.log("o la persona decide aflojarlo y lo dice en el informe del cambio.");
  process.exit(1);
}
console.log(`Todo en orden${r.avisos ? ` (${r.avisos} aviso(s))` : ""}.`);
