// diag-registro-parciales.mjs — DIAGNÓSTICO (SOLO LECTURA) — PROMPT AD.
//
// Mide lo que lee y escribe el registro de calificaciones por parcial, antes y
// después:
//   - el periodo OPERATIVO y sus parciales activos;
//   - filas de registro_parciales por parcial y cargas por grupo. Si la tabla no
//     existe todavía, lo dice: es la medición previa al SQL;
//   - activaciones VIGENTES de boletas_activacion por documento y alcance. Sin la
//     columna `documento`, todas cuentan como boleta;
//   - alumnos con inscripción activa, por grupo del operativo.
// Solo GET por REST. Imprime CONTEOS: ni CURP, ni nombres, ni notas.
// Lee .env.local igual que scripts/diag-boletas.mjs.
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
const key = env.SUPABASE_SERVICE_ROLE_KEY?.trim() || env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

/** Filas, o `null` si la tabla (o la columna pedida) no existe: el SQL aún no se aplicó. */
async function get(tabla, select, extra = "") {
  const r = await fetch(`${urlBase}/rest/v1/${encodeURIComponent(tabla)}?select=${encodeURIComponent(select)}${extra}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (r.status === 404) return null;
  const data = await r.json();
  if (r.status === 400 && /does not exist|42703/.test(JSON.stringify(data))) return null;
  if (!r.ok) throw new Error(`${tabla} -> ${r.status} ${JSON.stringify(data).slice(0, 300)}`);
  return data;
}

async function main() {
  const periodos = (await get("periodos", "id,nombre,estado", "&limit=50")) ?? [];
  const operativos = periodos.filter((p) => String(p.estado ?? "").toLowerCase() === "operativo");
  const operativo = operativos.length === 1 ? operativos[0] : null;
  if (!operativo) {
    console.log("=== REGISTRO POR PARCIAL — MEDICIÓN ===\nperiodo operativo                 (ninguno único)");
    return;
  }
  const parciales =
    (await get("periodos_evaluacion", "id,numero", `&periodo_id=eq.${operativo.id}&activo=eq.true&order=numero`)) ?? [];
  const grupos = (await get("grupos", "id", `&periodo_id=eq.${operativo.id}&limit=1000`)) ?? [];
  const ids = grupos.map((g) => g.id);

  const filas = await get("registro_parciales", "evaluacion_id", `&periodo_id=eq.${operativo.id}&limit=100000`);
  const cargas = await get("registro_parciales_cargas", "grupo_id", `&periodo_id=eq.${operativo.id}&limit=100000`);

  let activaciones = await get("boletas_activacion", "documento,alcance", `&periodo_id=eq.${operativo.id}&activa=eq.true`);
  let conDocumento = true;
  if (activaciones === null) {
    conDocumento = false;
    activaciones = await get("boletas_activacion", "alcance", `&periodo_id=eq.${operativo.id}&activa=eq.true`);
  }

  const inscritos = new Map();
  for (let desde = 0; ids.length > 0; desde += 1000) {
    const lote =
      (await get(
        "inscripciones_alumno",
        "grupo_id",
        `&activo=eq.true&grupo_id=in.(${ids.join(",")})&order=id&limit=1000&offset=${desde}`,
      )) ?? [];
    for (const r of lote) inscritos.set(r.grupo_id, (inscritos.get(r.grupo_id) ?? 0) + 1);
    if (lote.length < 1000) break;
  }
  const totalInscritos = [...inscritos.values()].reduce((s, n) => s + n, 0);

  console.log("=== REGISTRO POR PARCIAL — MEDICIÓN ===");
  console.log(`periodo operativo                 ${operativo.nombre}`);
  console.log(`parciales activos                 ${parciales.length} (${parciales.map((p) => `P${p.numero}`).join(", ")})`);
  if (filas === null) {
    console.log("registro_parciales                (la tabla no existe: SQL sin aplicar)");
  } else {
    const porParcial = parciales.map((p) => `P${p.numero} ${filas.filter((f) => f.evaluacion_id === p.id).length}`);
    console.log(`filas de registro_parciales       ${filas.length} (${porParcial.join(" · ")})`);
  }
  if (cargas === null) {
    console.log("registro_parciales_cargas         (la tabla no existe: SQL sin aplicar)");
  } else {
    console.log(`cargas                            ${cargas.length} (en ${new Set(cargas.map((c) => c.grupo_id)).size} grupos)`);
  }
  if (activaciones === null) {
    console.log("boletas_activacion                (la tabla no existe)");
  } else {
    const cuenta = {};
    for (const a of activaciones) {
      const doc = conDocumento ? a.documento : "boleta";
      cuenta[doc] = cuenta[doc] ?? { plantel: 0, grado: 0, grupo: 0 };
      cuenta[doc][a.alcance] = (cuenta[doc][a.alcance] ?? 0) + 1;
    }
    if (!conDocumento) console.log("boletas_activacion.documento      (la columna no existe: SQL sin aplicar; todo es boleta)");
    for (const doc of ["boleta", "registro_parciales"]) {
      const c = cuenta[doc] ?? { plantel: 0, grado: 0, grupo: 0 };
      const total = c.plantel + c.grado + c.grupo;
      console.log(`vigentes de ${doc.padEnd(21)} ${total} (plantel ${c.plantel} · grado ${c.grado} · grupo ${c.grupo})`);
    }
  }
  console.log(`alumnos inscritos (activos)       ${totalInscritos} en ${inscritos.size} grupos con alumnos`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
