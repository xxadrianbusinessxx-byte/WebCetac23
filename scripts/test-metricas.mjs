#!/usr/bin/env node
/**
 * test-metricas.mjs — prueba las métricas de rendimiento con trinquete (PROMPT AJ).
 *
 * QUÉ PRUEBA:
 *   1. `metricas-puro.mjs` (importado): la suma por sesión del perfil, la capacidad
 *      de la escalera, el porcentaje de la ráfaga, cada rechazo de lo que no es
 *      comparable y cómo se juzga cada métrica frente a su umbral.
 *   2. `gen-medicion.mjs` y `verificar-metricas.mjs` (con `spawnSync` y `--raiz` en
 *      una carpeta temporal): que sin `--escribir` no se escribe nada, que una
 *      medición no se pisa y que una cifra que viola su umbral sale con 1.
 * QUÉ ESCRIBE: solo en una carpeta temporal del sistema, que borra al terminar.
 *   Sin red, sin base y sin tocar `docs/sistema/` del repo. Las fixtures son inventadas.
 * CÓMO SE EJECUTA: node scripts/test-metricas.mjs
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  validarMetricas, medicionDesdeSalida, validarMedicion, evaluar, nombreMedicion,
} from "./metricas-puro.mjs";

const root = path.join(import.meta.dirname, "..");
let pasan = 0;
const fallan = [];
function caso(nombre, fn) {
  try {
    fn();
    pasan++;
  } catch (e) {
    fallan.push(`${nombre}: ${e.message}`);
  }
}
function igual(real, esperado, que = "") {
  if (JSON.stringify(real) !== JSON.stringify(esperado)) {
    throw new Error(`${que} esperaba ${JSON.stringify(esperado)} y salió ${JSON.stringify(real)}`);
  }
}
function cierto(cond, que) {
  if (!cond) throw new Error(que);
}
const copia = (x) => JSON.parse(JSON.stringify(x));

// ── Fixtures (inventadas; la forma es la de las salidas reales) ─────────────
const NIVELES = [100, 200, 250, 300, 400, 500, 600, 700, 800];
const DOC = {
  instrumentos: {
    perfil: { tipo: "perfil", comando: "node scripts/fase11-perfil.mjs --sujetos=3 --runs=3", exige: { sujetos: 3, runs: 3 } },
    escalera: { tipo: "carga", comando: "node scripts/fase11-carga.mjs --rampa=30", exige: { procesos: 8, rampa: 30, pausa: 5000, timeoutMs: 30000 }, niveles: NIVELES },
    rafaga: { tipo: "carga", comando: "node scripts/fase11-carga.mjs --rampa=10", exige: { procesos: 8, rampa: 10, pausa: 1000, timeoutMs: 30000 }, niveles: [500] },
  },
  metricas: [
    { id: "peticiones_sesion_alumno", titulo: "alumno", unidad: "peticiones", peor_si: "sube", tipo: "trinquete", umbral: 30, instrumento: "perfil", calculo: "suma_viajes", escenarios: ["portada", "login_alumno", "entrada_alumno"], vigencia_commits: 40, referencia: "informe Z" },
    { id: "peticiones_sesion_tutor", titulo: "tutor", unidad: "peticiones", peor_si: "sube", tipo: "trinquete", umbral: null, instrumento: "perfil", calculo: "suma_viajes", escenarios: ["portada", "login_tutor", "entrada_tutor"], vigencia_commits: 40, referencia: "informe Z" },
    { id: "capacidad_realista_usuarios", titulo: "capacidad", unidad: "usuarios", peor_si: "baja", tipo: "trinquete", umbral: 800, instrumento: "escalera", calculo: "capacidad", vigencia_commits: 150, referencia: "informe Z" },
    { id: "rafaga_sesiones_completas_pct", titulo: "ráfaga", unidad: "%", peor_si: "baja", tipo: "dura", umbral: 100, instrumento: "rafaga", calculo: "pct_sesiones_completas", vigencia_commits: 150, referencia: "informe Z-bis" },
  ],
};
const fila = (paso, viajes, resultados = { ok: 9 }) => ({ paso, p50: 100, max: 200, viajesSupabase: viajes, viajesOtros: 0, bytes: 1000, rutas: {}, resultados });
const PERFIL = {
  fecha: "2026-12-15T18:30:12.000Z", sujetos: 3, runs: 3, conteos: {}, extras: {},
  escenarios: {
    portada: [fila("portada · leerPortadaPublica", 0.3)],
    login_alumno: [fila("login · validarAccesoPortal (alumno)", 4, { rechazo: 9 })],
    entrada_alumno: [fila("alumno · perfil (/oceano)", 2), fila("alumno · boleta", 9.3)],
    login_tutor: [fila("login · validarAccesoPortal (tutor)", 4, { rechazo: 9 })],
    entrada_tutor: [fila("tutor · perfil del hijo", 3), fila("tutor · boleta", 8)],
  },
};
const nivel = (usuarios, extra = {}) => ({ usuarios, duracionS: 60, sesiones: usuarios, sesionesConFallo: 0, pasos: usuarios * 8, pasosFallo: 0, tasaFallo: 0, lagP99MaxMs: 40, ...extra });
const ESCALERA = { fecha: "2026-12-16T03:00:00.000Z", procesos: 8, rampa: 30, pausa: 5000, cloudinaryMs: 300, timeoutMs: 30000, niveles: NIVELES.map((n) => nivel(n)) };
const RAFAGA = { fecha: "2026-12-16T04:00:00.000Z", procesos: 8, rampa: 10, pausa: 1000, cloudinaryMs: 300, timeoutMs: 30000, niveles: [nivel(500, { sesionesConFallo: 3, pasosFallo: 5, tasaFallo: 0.002 })] };
const ORIGEN = { archivo: "salida.json", sha256: "0".repeat(64) };
const medir = (instrumento, salida) => medicionDesdeSalida({ doc: DOC, instrumento, salida, origen: ORIGEN });

// ── 1. metricas.json ────────────────────────────────────────────────────────
caso("el doc de prueba está bien formado", () => igual(validarMetricas(DOC), []));
caso("el metricas.json del repo está bien formado", () => {
  igual(validarMetricas(JSON.parse(fs.readFileSync(path.join(root, "docs/sistema/metricas.json"), "utf8"))), []);
});
caso("peor_si inválido, id repetido e instrumento sin declarar se rechazan", () => {
  const d = copia(DOC);
  d.metricas[0].peor_si = "arriba";
  d.metricas[1].id = d.metricas[0].id;
  d.metricas[2].instrumento = "otro";
  const e = validarMetricas(d).join(" | ");
  cierto(/peor_si/.test(e) && /repetida/.test(e) && /no está declarado/.test(e), e);
});
caso("un cálculo que no casa con el tipo del instrumento se rechaza", () => {
  const d = copia(DOC);
  d.metricas[0].calculo = "capacidad";
  cierto(validarMetricas(d).some((x) => /no vale para un instrumento de tipo perfil/.test(x)), "no lo vio");
});

// ── 2. salida → medición ────────────────────────────────────────────────────
caso("perfil: suma por sesión y nombre con la fecha UTC de la salida", () => {
  const r = medir("perfil", PERFIL);
  igual(r.error, undefined, "error");
  igual(r.nombre, "2026-12-15_1830_perfil.json", "nombre");
  igual(r.medicion.valores, { peticiones_sesion_alumno: 15.6, peticiones_sesion_tutor: 15.3 });
  igual(r.medicion.detalle["alumno · boleta"], 9.3, "detalle");
  igual(validarMedicion(r.nombre, r.medicion, DOC), [], "su propia validación");
});
caso("perfil: un paso con ERROR se rechaza", () => {
  const s = copia(PERFIL);
  s.escenarios.entrada_alumno[1].resultados = { ok: 6, "ERROR fetch failed": 3 };
  cierto(/ERROR fetch failed/.test(medir("perfil", s).error ?? ""), "no rechazó");
});
caso("perfil: un escenario que falta se rechaza", () => {
  const s = copia(PERFIL);
  delete s.escenarios.login_tutor;
  cierto(/login_tutor/.test(medir("perfil", s).error ?? ""), "no rechazó");
});
caso("perfil: otros parámetros (sujetos 2) no son comparables", () => {
  cierto(/sujetos/.test(medir("perfil", { ...PERFIL, sujetos: 2 }).error ?? ""), "no rechazó");
});
caso("escalera completa sin fallos: capacidad 800", () => {
  igual(medir("escalera", ESCALERA).medicion?.valores, { capacidad_realista_usuarios: 800 });
});
caso("escalera: un fallo en 700 deja la capacidad en 600 aunque 800 pase", () => {
  const s = copia(ESCALERA);
  s.niveles[7] = nivel(700, { pasosFallo: 3, tasaFallo: 0.001 });
  igual(medir("escalera", s).medicion?.valores, { capacidad_realista_usuarios: 600 });
});
caso("escalera frenada por fallos en 700: vale, capacidad 600", () => {
  const s = copia(ESCALERA);
  s.niveles = s.niveles.slice(0, 8);
  s.niveles[7] = nivel(700, { sesionesConFallo: 90, pasosFallo: 400, tasaFallo: 0.08 });
  igual(medir("escalera", s).medicion?.valores, { capacidad_realista_usuarios: 600 });
});
caso("escalera que termina en 500 sin freno: incompleta, se rechaza", () => {
  const s = copia(ESCALERA);
  s.niveles = s.niveles.slice(0, 6);
  cierto(/incompleta/.test(medir("escalera", s).error ?? ""), "no rechazó");
});
caso("carga con la máquina saturada (lag 250 ms) se rechaza", () => {
  const s = copia(ESCALERA);
  s.niveles[3].lagP99MaxMs = 250;
  cierto(/saturó/.test(medir("escalera", s).error ?? ""), "no rechazó");
});
caso("una ráfaga no pasa por escalera (rampa distinta)", () => {
  cierto(/rampa/.test(medir("escalera", { ...RAFAGA }).error ?? ""), "no rechazó");
});
caso("ráfaga: porcentaje de sesiones completas", () => {
  igual(medir("rafaga", RAFAGA).medicion?.valores, { rafaga_sesiones_completas_pct: 99.4 });
});
caso("nombreMedicion usa UTC aunque la fecha venga con zona", () => {
  igual(nombreMedicion("2026-12-15T12:05:00-06:00", "perfil"), "2026-12-15_1805_perfil.json");
});

// ── 3. evaluar frente al umbral ─────────────────────────────────────────────
const med = (instrumento, valores, fecha = "2026-12-15T18:30:00.000Z") => ({
  esquema: "medicion/1", instrumento, fecha, comando: "x", origen: ORIGEN, parametros: {}, valores, detalle: {},
});
const estado = (r, id) => r.filas.find((f) => f.id === id)?.estado;

caso("ok dentro del umbral", () => {
  const r = evaluar({ doc: DOC, mediciones: [{ nombre: "2026-12-15_1830_perfil.json", med: med("perfil", { peticiones_sesion_alumno: 29 }) }] });
  igual(estado(r, "M0"), "ok");
  igual(estado(r, "peticiones_sesion_alumno"), "ok");
  igual(r.fallos, 0, "fallos");
});
caso("falla al subir de un umbral con peor_si sube", () => {
  const r = evaluar({ doc: DOC, mediciones: [{ nombre: "2026-12-15_1830_perfil.json", med: med("perfil", { peticiones_sesion_alumno: 31 }) }] });
  igual(estado(r, "peticiones_sesion_alumno"), "falla");
  igual(r.fallos, 1, "fallos");
});
caso("falla al bajar de un umbral con peor_si baja", () => {
  const r = evaluar({ doc: DOC, mediciones: [{ nombre: "2026-12-16_0300_escalera.json", med: med("escalera", { capacidad_realista_usuarios: 700 }) }] });
  igual(estado(r, "capacidad_realista_usuarios"), "falla");
});
caso("un trinquete que mejora más de 5 % pide apretarse", () => {
  const r = evaluar({ doc: DOC, mediciones: [{ nombre: "2026-12-15_1830_perfil.json", med: med("perfil", { peticiones_sesion_alumno: 25 }) }] });
  igual(estado(r, "peticiones_sesion_alumno"), "aviso");
  cierto(/apriétalo/.test(r.filas.find((f) => f.id === "peticiones_sesion_alumno").detalle), "sin «apriétalo»");
});
caso("una métrica dura que mejora no avisa", () => {
  const d = copia(DOC);
  d.metricas[3].umbral = 90;
  const r = evaluar({ doc: d, mediciones: [{ nombre: "2026-12-16_0400_rafaga.json", med: med("rafaga", { rafaga_sesiones_completas_pct: 100 }) }] });
  igual(estado(r, "rafaga_sesiones_completas_pct"), "ok");
});
caso("sin medición y con umbral null: avisos, no fallos", () => {
  const r = evaluar({ doc: DOC, mediciones: [{ nombre: "2026-12-15_1830_perfil.json", med: med("perfil", { peticiones_sesion_tutor: 20 }) }] });
  igual(estado(r, "capacidad_realista_usuarios"), "aviso", "sin medición");
  igual(estado(r, "peticiones_sesion_tutor"), "aviso", "umbral null");
  igual(r.fallos, 0, "fallos");
});
caso("M0 falla con una clave no declarada", () => {
  const r = evaluar({ doc: DOC, mediciones: [{ nombre: "2026-12-15_1830_perfil.json", med: med("perfil", { otra_cosa: 1 }) }] });
  igual(estado(r, "M0"), "falla");
});
caso("M0 falla con un instrumento cruzado", () => {
  const r = evaluar({ doc: DOC, mediciones: [{ nombre: "2026-12-15_1830_perfil.json", med: med("perfil", { capacidad_realista_usuarios: 800 }) }] });
  igual(estado(r, "M0"), "falla");
});
caso("M0 falla con un JSON roto o un nombre fuera de patrón", () => {
  const r = evaluar({ doc: DOC, mediciones: [{ nombre: "2026-12-15_1830_perfil.json", med: null }, { nombre: "perfil.json", med: med("perfil", { peticiones_sesion_alumno: 29 }) }] });
  igual(estado(r, "M0"), "falla");
  igual(r.filas[0].errores.length, 2, "errores");
});
caso("gana la medición más reciente", () => {
  const r = evaluar({
    doc: DOC,
    mediciones: [
      { nombre: "2026-12-20_1000_perfil.json", med: med("perfil", { peticiones_sesion_alumno: 29 }) },
      { nombre: "2026-12-15_1830_perfil.json", med: med("perfil", { peticiones_sesion_alumno: 31 }) },
    ],
  });
  igual(estado(r, "peticiones_sesion_alumno"), "ok");
});
caso("una medición vieja avisa", () => {
  const r = evaluar({ doc: DOC, mediciones: [{ nombre: "2026-12-15_1830_perfil.json", med: med("perfil", { peticiones_sesion_alumno: 29 }) }], vigencia: () => 41 });
  igual(estado(r, "peticiones_sesion_alumno"), "aviso");
  cierto(/vieja/.test(r.filas.find((f) => f.id === "peticiones_sesion_alumno").detalle), "sin «vieja»");
});

// ── 4. Los dos scripts, en una carpeta temporal ─────────────────────────────
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "test-metricas-"));
try {
  fs.mkdirSync(path.join(tmp, "docs", "sistema"), { recursive: true });
  fs.writeFileSync(path.join(tmp, "docs/sistema/metricas.json"), JSON.stringify(DOC));
  const salida = path.join(tmp, "salida-perfil.json");
  fs.writeFileSync(salida, JSON.stringify(PERFIL));
  const correr = (script, ...a) => spawnSync(process.execPath, [path.join(root, "scripts", script), `--raiz=${tmp}`, ...a], { encoding: "utf8" });
  const carpeta = path.join(tmp, "docs/sistema/mediciones");

  caso("gen-medicion sin --escribir no escribe", () => {
    const r = correr("gen-medicion.mjs", "--instrumento=perfil", `--desde=${salida}`);
    igual(r.status, 0, "exit");
    cierto(!fs.existsSync(carpeta), "creó la carpeta");
  });
  caso("gen-medicion --escribir crea la medición", () => {
    const r = correr("gen-medicion.mjs", "--instrumento=perfil", `--desde=${salida}`, "--escribir");
    igual(r.status, 0, `exit (${r.stderr})`);
    const m = JSON.parse(fs.readFileSync(path.join(carpeta, "2026-12-15_1830_perfil.json"), "utf8"));
    igual(m.valores.peticiones_sesion_alumno, 15.6);
    igual(m.origen.archivo, "salida-perfil.json", "origen");
  });
  caso("gen-medicion no pisa una medición", () => {
    const r = correr("gen-medicion.mjs", "--instrumento=perfil", `--desde=${salida}`, "--escribir");
    igual(r.status, 1, "exit");
    cierto(/no se pisa/.test(r.stderr), r.stderr);
  });
  caso("gen-medicion rechaza una salida con ERROR y no escribe", () => {
    const s = copia(PERFIL);
    s.fecha = "2026-12-15T19:00:00.000Z";
    s.escenarios.portada[0].resultados = { "ERROR timeout": 9 };
    const mala = path.join(tmp, "salida-mala.json");
    fs.writeFileSync(mala, JSON.stringify(s));
    const r = correr("gen-medicion.mjs", "--instrumento=perfil", `--desde=${mala}`, "--escribir");
    igual(r.status, 1, "exit");
    cierto(!fs.existsSync(path.join(carpeta, "2026-12-15_1900_perfil.json")), "escribió");
  });
  caso("verificar-metricas en verde con la medición dentro del umbral", () => {
    const r = correr("verificar-metricas.mjs", "--json");
    igual(r.status, 0, `exit (${r.stdout.slice(-300)})`);
    const j = JSON.parse(r.stdout);
    igual(j.conGit, false, "conGit");
    igual(j.filas.find((f) => f.id === "peticiones_sesion_alumno").estado, "aviso", "15,6 frente a 30 pide apretar");
  });
  caso("verificar-metricas sale con 1 si la cifra viola el umbral", () => {
    const d = copia(DOC);
    d.metricas[0].umbral = 10;
    fs.writeFileSync(path.join(tmp, "docs/sistema/metricas.json"), JSON.stringify(d));
    const r = correr("verificar-metricas.mjs");
    igual(r.status, 1, "exit");
    cierto(/viola el umbral 10/.test(r.stdout), r.stdout);
  });
  caso("verificar-metricas sale con 1 si metricas.json no existe", () => {
    fs.rmSync(path.join(tmp, "docs/sistema/metricas.json"));
    igual(correr("verificar-metricas.mjs").status, 1, "exit");
  });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

if (fallan.length) {
  console.error(`FALLAN ${fallan.length}:`);
  for (const f of fallan) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`test-metricas: ${pasan}/${pasan} casos en verde`);
