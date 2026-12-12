// diag-plantillas-vista.mjs — DIAGNÓSTICO (SOLO LECTURA) — PROMPT AG.
//
// Mide las plantillas de vista (el diseño de boleta, registro, calificaciones y
// asistencia), antes y después de cada parte:
//   - si la tabla `plantillas_vista` existe (404 = el SQL aún no se aplicó);
//   - filas por vista, alcance y estado, y cuántas materias tienen plantilla propia;
//   - la regla «dos como máximo»: ninguna clave con más de un borrador o más de una
//     publicada (la UNIQUE lo impide; si sale algo, la UNIQUE no está aplicada);
//   - el contenido más grande, en bytes (la app topa en 32 KB y la base en 64 KB);
//   - materias con dueño activo en `asignaciones_profesor`: son las que un profesor
//     puede diseñar;
//   - cuántas plantillas guardadas NO validan con el puro (Parte B): una que no
//     valida se salta al leer (la vista no se rompe), pero aquí se ven.
//
// Solo GET por REST. Imprime CONTEOS: ni nombres, ni ids, ni el contenido.
// Lee .env.local igual que scripts/diag-boletas.mjs.
// Uso: node scripts/diag-plantillas-vista.mjs
import fs from "node:fs";
import path from "node:path";
import { validarPlantilla } from "../lib/escolar/plantilla/plantilla-vista-puro.ts";

const root = path.join(import.meta.dirname, "..");
const raw = fs.readFileSync(path.join(root, ".env.local"), "utf8");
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

/** Filas, o `null` si la tabla no existe (404: el SQL aún no se aplicó). */
async function get(tabla, select, extra = "") {
  const r = await fetch(`${urlBase}/rest/v1/${encodeURIComponent(tabla)}?select=${encodeURIComponent(select)}${extra}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (r.status === 404) return null;
  const data = await r.json();
  if (!r.ok) throw new Error(`${tabla} -> ${r.status} ${JSON.stringify(data).slice(0, 300)}`);
  return data;
}

async function main() {
  const filas = await get("plantillas_vista", "vista,alcance,estado,clave,grupo_materia_id,contenido", "&limit=10000");
  const duenos = (await get("asignaciones_profesor", "grupo_materia_id", "&activo=eq.true&limit=100000")) ?? [];
  const materiasConDueno = new Set(duenos.map((d) => d.grupo_materia_id).filter(Boolean)).size;

  console.log("=== PLANTILLAS DE VISTA — MEDICIÓN ===");
  if (filas === null) {
    console.log("plantillas_vista                  (la tabla no existe: SQL sin aplicar)");
  } else {
    const conteo = new Map();
    const porClave = new Map();
    let mayor = 0;
    for (const f of filas) {
      const k = `${f.vista} · ${f.alcance} · ${f.estado}`;
      conteo.set(k, (conteo.get(k) ?? 0) + 1);
      const c = `${f.clave}|${f.estado}`;
      porClave.set(c, (porClave.get(c) ?? 0) + 1);
      mayor = Math.max(mayor, Buffer.byteLength(JSON.stringify(f.contenido ?? null), "utf8"));
    }
    const materias = new Set(filas.filter((f) => f.alcance === "materia").map((f) => f.grupo_materia_id)).size;
    const repetidas = [...porClave.values()].filter((n) => n > 1).length;
    const noValidan = filas.filter((f) => !validarPlantilla(f.vista, f.contenido).ok).length;

    console.log(`filas                             ${filas.length}`);
    for (const [k, n] of [...conteo.entries()].sort()) console.log(`  ${k.padEnd(32)}${n}`);
    console.log(`materias con plantilla propia     ${materias}`);
    console.log(`claves con 2+ del mismo estado    ${repetidas} (debe ser 0)`);
    console.log(`contenido más grande              ${mayor} bytes`);
    console.log(`plantillas que NO validan         ${noValidan} (debe ser 0)`);
  }
  console.log(`materias con dueño activo         ${materiasConDueno}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
