// diag-plantillas-excel.mjs — DIAGNÓSTICO (SOLO LECTURA) — PROMPT AH.
//
// Mide las plantillas Excel y los Excel publicados, antes y después de cada parte:
//   - `plantillas_vista`: filas por vista, alcance y estado; materias con plantilla
//     propia; claves con 2+ del mismo estado (la UNIQUE lo impide);
//   - `excels_vista`: Excel publicados por vista y claves repetidas;
//   - el bucket `excels-vista`: si existe y si es PRIVADO (debe serlo);
//   - materias con dueño activo en `asignaciones_profesor`.
// Si la tabla no existe (404), lo dice: el SQL aún no se aplicó.
//
// Solo GET. Imprime CONTEOS: ni nombres, ni ids, ni rutas, ni contenido.
// Lee .env.local igual que scripts/diag-boletas.mjs.
// Uso: node scripts/diag-plantillas-excel.mjs
import fs from "node:fs";
import path from "node:path";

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
const cabeceras = { apikey: key, Authorization: `Bearer ${key}` };

/** Filas, o `null` si la tabla no existe (404: el SQL aún no se aplicó). */
async function get(tabla, select, extra = "") {
  const r = await fetch(`${urlBase}/rest/v1/${encodeURIComponent(tabla)}?select=${encodeURIComponent(select)}${extra}`, {
    headers: cabeceras,
  });
  if (r.status === 404) return null;
  const data = await r.json();
  if (!r.ok) throw new Error(`${tabla} -> ${r.status} ${JSON.stringify(data).slice(0, 300)}`);
  return data;
}

/** El bucket: `null` si no existe; si existe, si es público. */
async function bucket(id) {
  const r = await fetch(`${urlBase}/storage/v1/bucket/${encodeURIComponent(id)}`, { headers: cabeceras });
  if (r.status === 404 || r.status === 400) return null;
  const data = await r.json();
  if (!r.ok) throw new Error(`bucket -> ${r.status}`);
  return { publico: Boolean(data.public) };
}

function contar(filas, campos) {
  const m = new Map();
  for (const f of filas) {
    const k = campos.map((c) => f[c]).join(" · ");
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m.entries()].sort();
}

async function main() {
  const plantillas = await get("plantillas_vista", "vista,alcance,estado,clave,grupo_materia_id", "&limit=10000");
  const excels = await get("excels_vista", "vista,clave", "&limit=100000");
  const b = await bucket("excels-vista");
  const duenos = (await get("asignaciones_profesor", "grupo_materia_id", "&activo=eq.true&limit=100000")) ?? [];
  const materiasConDueno = new Set(duenos.map((d) => d.grupo_materia_id).filter(Boolean)).size;

  console.log("=== PLANTILLAS EXCEL — MEDICIÓN ===");
  if (plantillas === null) {
    console.log("plantillas_vista                  (la tabla no existe: SQL sin aplicar)");
  } else {
    const repetidas = contar(plantillas, ["clave", "estado"]).filter(([, n]) => n > 1).length;
    const materias = new Set(plantillas.filter((f) => f.alcance === "materia").map((f) => f.grupo_materia_id)).size;
    console.log(`plantillas                        ${plantillas.length}`);
    for (const [k, n] of contar(plantillas, ["vista", "alcance", "estado"])) console.log(`  ${k.padEnd(32)}${n}`);
    console.log(`materias con plantilla propia     ${materias}`);
    console.log(`claves con 2+ del mismo estado    ${repetidas} (debe ser 0)`);
  }
  if (excels === null) {
    console.log("excels_vista                      (la tabla no existe: SQL sin aplicar)");
  } else {
    const repetidas = contar(excels, ["clave"]).filter(([, n]) => n > 1).length;
    console.log(`Excel publicados                  ${excels.length}`);
    for (const [k, n] of contar(excels, ["vista"])) console.log(`  ${k.padEnd(32)}${n}`);
    console.log(`claves repetidas                  ${repetidas} (debe ser 0)`);
  }
  console.log(
    `bucket excels-vista               ${b === null ? "no existe" : b.publico ? "PÚBLICO (debe ser privado)" : "privado"}`,
  );
  console.log(`materias con dueño activo         ${materiasConDueno}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
