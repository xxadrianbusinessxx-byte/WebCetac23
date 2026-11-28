// diag-pase-lista-qr.mjs — DIAGNÓSTICO (SOLO LECTURA). 2026-11-27 · PROMPT AE.
//
// QUÉ MIDE: si el esquema del pase de lista con QR está aplicado y cuánto se usa:
//   1. las cuatro tablas nuevas responden (200) o faltan (404 = falta el SQL);
//   2. credenciales activas contra inscritos activos (cuántos alumnos aún no
//      tienen QR; se generan solos la primera vez que se piden);
//   3. filas de asistencia_bloques, alumnos fuera de escuela activos y
//      solicitudes de cambio de dueño pendientes;
//   4. resumen de asistencia por `origen` (excel / qr / legado), o «sin columna»
//      si la columna aún no existe.
// QUÉ ESCRIBE: nada (solo GET; C6).
// CÓMO SE EJECUTA: node scripts/diag-pase-lista-qr.mjs
import fs from "node:fs";
import path from "node:path";

const ROOT = path.join(import.meta.dirname, "..");
const raw = fs.readFileSync(path.join(ROOT, ".env.local"), "utf8");
const env = {};
for (const line of raw.split("\n")) {
  const t = line.trim();
  if (!t || t.startsWith("#")) continue;
  const i = t.indexOf("=");
  if (i < 1) continue;
  let v = t.slice(i + 1).trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  env[t.slice(0, i).trim()] = v;
}
const urlBase = (env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
const key = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
if (!urlBase || !key) {
  console.error("Falta NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en .env.local");
  process.exit(1);
}
const H = { apikey: key, Authorization: `Bearer ${key}`, Prefer: "count=exact" };

/** Cuenta filas con un filtro; devuelve { estado, total }. Solo GET con Range 0-0. */
async function contar(tabla, filtro = "") {
  const res = await fetch(`${urlBase}/rest/v1/${tabla}?select=id${filtro ? `&${filtro}` : ""}`, {
    headers: { ...H, Range: "0-0" },
  });
  const rango = res.headers.get("content-range") ?? "";
  const total = Number(rango.split("/")[1]);
  return { estado: res.status, total: Number.isFinite(total) ? total : null };
}

console.log("1) Esquema del PROMPT AE");
const tablas = ["alumno_credenciales", "asistencia_bloques", "alumno_fuera_de_escuela", "asignacion_solicitudes"];
const estado = {};
for (const t of tablas) {
  const r = await contar(t);
  estado[t] = r;
  console.log(`   ${t.padEnd(26)} ${r.estado === 200 || r.estado === 206 ? "OK" : `FALTA (HTTP ${r.estado})`}`);
}
const aplicado = tablas.every((t) => estado[t].estado === 200 || estado[t].estado === 206);

const inscritos = await contar("inscripciones_alumno", "activo=eq.true");
console.log("");
console.log("2) Credenciales");
if (aplicado) {
  const activas = await contar("alumno_credenciales", "activa=eq.true");
  const revocadas = await contar("alumno_credenciales", "activa=eq.false");
  console.log(`   inscritos activos: ${inscritos.total} · credenciales activas: ${activas.total} · revocadas: ${revocadas.total}`);
} else {
  console.log(`   inscritos activos: ${inscritos.total} · (sin esquema)`);
}

console.log("");
console.log("3) Uso");
if (aplicado) {
  console.log(`   filas de asistencia_bloques:        ${estado.asistencia_bloques.total}`);
  console.log(`   fuera de escuela activos:           ${(await contar("alumno_fuera_de_escuela", "activo=eq.true")).total}`);
  console.log(`   solicitudes de dueño pendientes:    ${(await contar("asignacion_solicitudes", "estado=eq.pendiente")).total}`);
} else {
  console.log("   (sin esquema)");
}

console.log("");
console.log("4) asistencia_alumnos por origen");
const qr = await contar("asistencia_alumnos", "origen=eq.qr");
if (qr.estado >= 400) {
  console.log("   sin columna `origen` (falta el SQL)");
} else {
  const excel = await contar("asistencia_alumnos", "origen=eq.excel");
  const legado = await contar("asistencia_alumnos", "origen=is.null");
  console.log(`   qr: ${qr.total} · excel: ${excel.total} · legado (NULL): ${legado.total}`);
}
