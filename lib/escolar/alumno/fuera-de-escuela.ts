/**
 * fuera-de-escuela.ts — I/O de la marca «fuera de escuela» (PROMPT AE, decisión 7).
 *
 * Un alumno INSCRITO del que no se sabe si regresará. Mientras la marca esté
 * activa, el pase de lista no le escribe asistencia (sus días quedan
 * `pendiente`, nunca falta) y lo enseña aparte, sin contarlo entre los que faltan.
 *
 *   · marcar  — `alumno.marcar_fuera_escuela` (maestro al pasar lista,
 *               Administración, Directivo). Marcar dos veces no duplica: el
 *               índice único parcial (curp where activo) lo impide y aquí se
 *               trata como «ya estaba marcado».
 *   · quitar  — `alumno.quitar_fuera_escuela` (Administración, Directivo).
 *               Desactiva la marca con quién y cuándo; nunca se borra.
 *
 * No es una etiqueta (§6 de la filosofía): es un dato con significado fijo que
 * el pase de lista lee, así que tiene su tabla.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { TABLA_ALUMNO_FUERA_DE_ESCUELA } from "../tables.ts";

export type MarcaFueraDeEscuela = {
  curp: string;
  desde: string;
  motivo: string | null;
  marcadoEn: string;
};

type Resultado = { ok: true; mensaje: string } | { ok: false; error: string };

const LOTE_IN = 150;

/** Marcas ACTIVAS de un conjunto de CURPs: curp → marca. En lotes. */
export async function marcasActivasDe(
  supabase: SupabaseClient,
  curps: readonly string[],
): Promise<Map<string, MarcaFueraDeEscuela>> {
  const unicas = [...new Set(curps.map((c) => c.trim().toUpperCase()).filter(Boolean))];
  const mapa = new Map<string, MarcaFueraDeEscuela>();
  for (let i = 0; i < unicas.length; i += LOTE_IN) {
    const { data, error } = await supabase
      .from(TABLA_ALUMNO_FUERA_DE_ESCUELA)
      .select("curp, desde, motivo, marcado_en")
      .eq("activo", true)
      .in("curp", unicas.slice(i, i + LOTE_IN));
    if (error) continue;
    for (const r of (data ?? []) as { curp: string; desde: string; motivo: string | null; marcado_en: string }[]) {
      mapa.set(r.curp, { curp: r.curp, desde: r.desde, motivo: r.motivo, marcadoEn: r.marcado_en });
    }
  }
  return mapa;
}

/** La marca activa de un alumno, o null. */
export async function marcaFueraDeEscuela(
  supabase: SupabaseClient,
  curp: string,
): Promise<MarcaFueraDeEscuela | null> {
  return (await marcasActivasDe(supabase, [curp])).get(curp.trim().toUpperCase()) ?? null;
}

/** Marca al alumno como fuera de escuela desde `desde` (YYYY-MM-DD). */
export async function marcarFueraDeEscuela(
  supabase: SupabaseClient,
  entrada: { curp: string; periodoId: string; desde: string; motivo: string | null; porProfesorId: number },
): Promise<Resultado> {
  const curp = entrada.curp.trim().toUpperCase();
  if (!curp) return { ok: false, error: "Falta el alumno." };
  const motivo = (entrada.motivo ?? "").trim().slice(0, 300) || null;
  const { error } = await supabase.from(TABLA_ALUMNO_FUERA_DE_ESCUELA).insert({
    curp,
    periodo_id: entrada.periodoId,
    desde: entrada.desde,
    motivo,
    marcado_por: entrada.porProfesorId,
  });
  if (error) {
    if (error.code === "23505") return { ok: true, mensaje: "El alumno ya estaba marcado como fuera de escuela." };
    return { ok: false, error: error.message };
  }
  return { ok: true, mensaje: "Alumno marcado como fuera de escuela." };
}

/** Levanta la marca activa del alumno. */
export async function quitarFueraDeEscuela(
  supabase: SupabaseClient,
  curp: string,
  porProfesorId: number | null,
): Promise<Resultado> {
  const c = curp.trim().toUpperCase();
  const { data, error } = await supabase
    .from(TABLA_ALUMNO_FUERA_DE_ESCUELA)
    .update({ activo: false, levantado_por: porProfesorId, levantado_en: new Date().toISOString() })
    .eq("curp", c)
    .eq("activo", true)
    .select("id");
  if (error) return { ok: false, error: error.message };
  if (!data || data.length === 0) return { ok: false, error: "El alumno no estaba marcado como fuera de escuela." };
  return { ok: true, mensaje: "Se quitó la marca: el alumno vuelve a contar en el pase de lista." };
}
