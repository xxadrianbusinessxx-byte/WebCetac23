/**
 * excel-subidas.ts — PROMPT AH (2026-12-15), Parte D. Lo que las descargas y
 * subidas QUE YA EXISTÍAN hacen ahora con las plantillas Excel:
 *
 *   · Bajar: la plantilla de calificaciones o de asistencia sale de la plantilla
 *     publicada que toca (materia → escuela) rellenada con el roster; sin
 *     plantilla publicada, la generada de siempre.
 *   · Subir: si la importación salió BIEN y el archivo es .xlsx, se guarda como
 *     el Excel publicado de su clave. Los datos ya se escribieron en su tabla; el
 *     archivo es solo presentación, y un fallo al guardarlo es un aviso, nunca un
 *     error de la subida.
 */
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { generarPlantillaAsistencia, obtenerAlumnosDelGrupo } from "../asistencia/asistencia-plantillas.ts";
import { resolverGrupoMateriaIdSubida } from "../asistencia/asistencia-materia-resolucion.ts";
import type { ContextoAsistencia, ResultadoPlantilla } from "../asistencia/asistencia-comun.ts";
import { generarPlantillaMateriaXlsx } from "../materia/materias.ts";
import { aplicarPlantillaPublicada, guardarExcelPublicado, type ClaveExcel } from "./excel-vista.ts";

/** La plantilla de asistencia: la publicada (si hay) rellenada, o la generada. */
export async function plantillaAsistenciaParaBajar(
  supabase: SupabaseClient,
  ctx: ContextoAsistencia,
): Promise<ResultadoPlantilla> {
  const generada = await generarPlantillaAsistencia(supabase, ctx);
  if (!generada.ok || !generada.plantilla.relleno) return generada;
  const p = generada.plantilla;
  const r = await aplicarPlantillaPublicada(supabase, "asistencia", p.relleno!.materia.grupoMateriaId, {
    alumnos: p.alumnos.map((a) => ({ curp: a.curp, nombre: a.nombre })),
    asistencia: { fechas: p.fechas, clases: p.relleno!.clases, profesor: p.relleno!.profesor, materia: p.relleno!.materia },
  });
  if (r === null) return generada;
  if (!r.ok) return { ok: false, error: r.error };
  const avisos = [p.aviso, ...r.avisos].filter(Boolean).join(" ");
  return { ok: true, plantilla: { ...p, base64: r.base64, aviso: avisos || null } };
}

export type PlantillaMateriaBajada =
  | { ok: true; base64: string; nombreArchivo: string; alumnos: number; aviso?: string | null }
  | { ok: false; error: string };

/**
 * La plantilla de calificaciones de un grupo: la publicada que toca (si se sabe
 * la materia, la de la materia; si no, la de la escuela) rellenada, o la
 * generada (CURP | NOMBRE) de siempre.
 */
export async function plantillaMateriaParaBajar(
  supabase: SupabaseClient,
  ctx: Pick<ContextoAsistencia, "grado" | "grupo" | "carrera" | "ciclo" | "periodoId" | "materiaClave" | "profesorClave" | "profesorNombre">,
): Promise<PlantillaMateriaBajada> {
  const generada = await generarPlantillaMateriaXlsx(supabase, ctx.grado, ctx.grupo, ctx.carrera);
  if (!generada.ok) return generada;
  let grupoMateriaId: string | null = null;
  if (ctx.materiaClave?.trim()) {
    const res = await resolverGrupoMateriaIdSubida(supabase, ctx as ContextoAsistencia);
    if (res.ok) grupoMateriaId = res.grupoMateriaId;
  }
  const alumnos = await obtenerAlumnosDelGrupo(supabase, ctx.grado, ctx.grupo, ctx.carrera);
  const r = await aplicarPlantillaPublicada(supabase, "calificaciones", grupoMateriaId, {
    alumnos: alumnos.map((a) => ({ curp: a.curp, nombre: a.nombre })),
  });
  if (r === null) return generada;
  if (!r.ok) return { ok: false, error: r.error };
  return { ...generada, base64: r.base64, aviso: r.avisos.join(" ") || null };
}

/**
 * Tras una subida que salió bien: guarda el .xlsx como Excel publicado de su
 * clave. Devuelve avisos para quien subió; nunca falla la subida.
 */
export async function publicarExcelTrasSubida(
  supabase: SupabaseClient,
  clave: ClaveExcel,
  archivo: File,
  por: number | null | undefined,
): Promise<string[]> {
  try {
    const bytes = new Uint8Array(await archivo.arrayBuffer());
    const r = await guardarExcelPublicado(supabase, clave, { nombre: archivo.name, bytes }, por ?? null);
    if (!r.ok) return [`El Excel no se publicó: ${r.error}`];
    return r.guardado ? ["Los alumnos verán este Excel tal cual (su propia fila).", ...r.avisos] : r.avisos;
  } catch {
    return ["El Excel no se pudo publicar."];
  }
}
