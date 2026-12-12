/**
 * mis-materias.ts — I/O de «Mis materias» de la app de pase de lista (PROMPT AE,
 * Parte C). La regla la decide `mis-materias-puro.ts`; aquí se lee y se escribe.
 *
 * NO es un segundo camino de asignación (R6): tomar una materia llama a
 * `crearAsignacion` —la misma que usa Técnico › Asignaciones— con `reemplazar:
 * false`, así que jamás le quita la materia a otro profesor; soltarla llama a
 * `desactivarAsignacion` (activo=false + hasta, sin DELETE). El índice único de
 * un dueño activo por materia resuelve la carrera de dos profesores a la vez.
 *
 * La solicitud de cambio al técnico va a `asignacion_solicitudes` (la mensajería
 * interna está apagada desde 2026-11-12, pendiente `mensajeria-apagada`).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { TABLA_ASIGNACION_SOLICITUDES, TABLA_ASIGNACIONES_PROFESOR } from "../tables.ts";
import {
  crearAsignacion,
  desactivarAsignacion,
  listarGruposMateriasParaAsignacion,
  obtenerProfesoresPorIds,
} from "./asignaciones-profesor.ts";
import { nombreProfesor } from "./profesores.ts";
import {
  accionesMateria,
  errorAccionMateria,
  estadoMateriaParaProfesor,
  validarMotivoSolicitud,
  type AccionesMateria,
  type EstadoMateriaProfesor,
} from "./mis-materias-puro.ts";

export type MateriaDelProfesor = {
  grupoMateriaId: string;
  grupoId: string | null;
  /** «1RO A RH». */
  grupo: string;
  materia: string;
  estado: EstadoMateriaProfesor;
  /** Nombre del dueño cuando es de otro profesor. */
  dueno: string | null;
  solicitudPendiente: boolean;
  acciones: AccionesMateria;
};

export type SolicitudAsignacion = {
  id: string;
  grupoMateriaId: string;
  grupo: string;
  materia: string;
  solicitante: string;
  solicitanteId: number;
  duenoActual: string | null;
  motivo: string;
  creadaEn: string;
};

type Resultado = { ok: true; mensaje: string } | { ok: false; error: string };

/** Solicitudes pendientes de un profesor: grupoMateriaId del que ya pidió cambio. */
async function solicitudesPendientesDe(
  supabase: SupabaseClient,
  profesorId: number,
): Promise<Set<string>> {
  const { data } = await supabase
    .from(TABLA_ASIGNACION_SOLICITUDES)
    .select("grupo_materia_id")
    .eq("solicitante_id", profesorId)
    .eq("estado", "pendiente");
  return new Set(((data ?? []) as { grupo_materia_id: string }[]).map((r) => r.grupo_materia_id));
}

/** Toda la oferta del ciclo operativo, con lo que el profesor puede hacer en cada materia. */
export async function listarMisMaterias(
  supabase: SupabaseClient,
  profesorId: number,
  periodoId: string,
): Promise<{ ok: true; materias: MateriaDelProfesor[] } | { ok: false; error: string }> {
  const oferta = await listarGruposMateriasParaAsignacion(supabase);
  if (!Array.isArray(oferta)) return oferta;
  const pendientes = await solicitudesPendientesDe(supabase, profesorId);
  const materias = oferta
    .filter((m) => m.periodoId === periodoId)
    .map((m) => {
      const estado = estadoMateriaParaProfesor(m.profesorActual?.id ?? null, profesorId);
      const solicitudPendiente = pendientes.has(m.grupoMateriaId);
      return {
        grupoMateriaId: m.grupoMateriaId,
        grupoId: m.grupoId,
        grupo: m.descripcion,
        materia: m.materiaNombre,
        estado,
        dueno: estado === "de_otro" ? (m.profesorActual?.nombre ?? null) : null,
        solicitudPendiente,
        acciones: accionesMateria(estado, solicitudPendiente),
      };
    })
    .sort((a, b) => a.grupo.localeCompare(b.grupo, "es") || a.materia.localeCompare(b.materia, "es"));
  return { ok: true, materias };
}

/** Dueño activo de una materia (o null). PROMPT AG: también la usan las actions
 *  de plantillas de vista para autorizar al maestro dueño. */
export async function duenoActivo(supabase: SupabaseClient, grupoMateriaId: string): Promise<{ id: string; profesorId: number | null } | null> {
  const { data } = await supabase
    .from(TABLA_ASIGNACIONES_PROFESOR)
    .select("id, profesor_id")
    .eq("grupo_materia_id", grupoMateriaId)
    .eq("activo", true)
    .maybeSingle();
  if (!data) return null;
  const fila = data as { id: string; profesor_id: number | null };
  return { id: fila.id, profesorId: fila.profesor_id };
}

/** El profesor toma una materia SIN dueño. */
export async function tomarMateria(
  supabase: SupabaseClient,
  profesorId: number,
  grupoMateriaId: string,
): Promise<Resultado> {
  const actual = await duenoActivo(supabase, grupoMateriaId);
  const error = errorAccionMateria("tomar", estadoMateriaParaProfesor(actual?.profesorId ?? null, profesorId));
  if (error) return { ok: false, error };
  const r = await crearAsignacion(supabase, { profesorId, grupoMateriaId, reemplazar: false });
  if (!r.ok) {
    // La UNIQUE de un dueño activo: otro profesor la tomó entre la lectura y la escritura.
    if (/duplicate key|un_dueno_activo|23505/i.test(r.error)) {
      return { ok: false, error: "Otro profesor la tomó primero. Si es tuya, pide el cambio al técnico." };
    }
    return { ok: false, error: r.error };
  }
  return { ok: true, mensaje: "La materia ya es tuya: puedes pasar lista en ella." };
}

/** El profesor suelta una materia suya: queda sin dueño. */
export async function soltarMateria(
  supabase: SupabaseClient,
  profesorId: number,
  grupoMateriaId: string,
): Promise<Resultado> {
  const actual = await duenoActivo(supabase, grupoMateriaId);
  const error = errorAccionMateria("soltar", estadoMateriaParaProfesor(actual?.profesorId ?? null, profesorId));
  if (error || !actual) return { ok: false, error: error ?? "La materia no tiene dueño." };
  const r = await desactivarAsignacion(supabase, actual.id);
  if (!r.ok) return { ok: false, error: r.error };
  return { ok: true, mensaje: "Soltaste la materia: queda sin dueño." };
}

/** El profesor pide al técnico corregir el dueño de una materia. */
export async function solicitarCambioMateria(
  supabase: SupabaseClient,
  profesorId: number,
  grupoMateriaId: string,
  motivo: unknown,
): Promise<Resultado> {
  const m = validarMotivoSolicitud(motivo);
  if (!m.ok) return m;
  const { error } = await supabase.from(TABLA_ASIGNACION_SOLICITUDES).insert({
    grupo_materia_id: grupoMateriaId,
    solicitante_id: profesorId,
    motivo: m.motivo,
  });
  if (error) {
    if (error.code === "23505") return { ok: false, error: "Ya pediste este cambio; el técnico lo tiene pendiente." };
    if (error.code === "23503") return { ok: false, error: "La materia no existe." };
    return { ok: false, error: error.message };
  }
  return { ok: true, mensaje: "Solicitud enviada al técnico. La verás resuelta en Mis materias." };
}

/** Técnico: solicitudes pendientes, con grupo, materia, solicitante y dueño actual. */
export async function listarSolicitudesAsignacion(
  supabase: SupabaseClient,
): Promise<{ ok: true; solicitudes: SolicitudAsignacion[] } | { ok: false; error: string }> {
  const { data, error } = await supabase
    .from(TABLA_ASIGNACION_SOLICITUDES)
    .select("id, grupo_materia_id, solicitante_id, motivo, creada_en")
    .eq("estado", "pendiente")
    .order("creada_en", { ascending: true })
    .limit(200);
  if (error) return { ok: false, error: error.message };
  const filas = (data ?? []) as {
    id: string;
    grupo_materia_id: string;
    solicitante_id: number;
    motivo: string;
    creada_en: string;
  }[];
  if (filas.length === 0) return { ok: true, solicitudes: [] };
  const oferta = await listarGruposMateriasParaAsignacion(supabase);
  const porGm = new Map((Array.isArray(oferta) ? oferta : []).map((m) => [m.grupoMateriaId, m]));
  const profesores = await obtenerProfesoresPorIds(supabase, [...new Set(filas.map((f) => f.solicitante_id))]);
  return {
    ok: true,
    solicitudes: filas.map((f) => {
      const gm = porGm.get(f.grupo_materia_id);
      const p = profesores.get(f.solicitante_id);
      return {
        id: f.id,
        grupoMateriaId: f.grupo_materia_id,
        grupo: gm?.descripcion ?? "—",
        materia: gm?.materiaNombre ?? "—",
        solicitante: (p && nombreProfesor(p)) || `ID ${f.solicitante_id}`,
        solicitanteId: f.solicitante_id,
        duenoActual: gm?.profesorActual?.nombre ?? null,
        motivo: f.motivo,
        creadaEn: f.creada_en,
      };
    }),
  };
}

/** Técnico: marca una solicitud como resuelta o descartada. */
export async function cerrarSolicitudAsignacion(
  supabase: SupabaseClient,
  solicitudId: string,
  estado: "resuelta" | "descartada",
  porProfesorId: number | null,
): Promise<Resultado> {
  const { data, error } = await supabase
    .from(TABLA_ASIGNACION_SOLICITUDES)
    .update({ estado, resuelta_por: porProfesorId, resuelta_en: new Date().toISOString() })
    .eq("id", solicitudId)
    .eq("estado", "pendiente")
    .select("id");
  if (error) return { ok: false, error: error.message };
  if (!data || data.length === 0) return { ok: false, error: "La solicitud ya no está pendiente." };
  return { ok: true, mensaje: estado === "resuelta" ? "Solicitud marcada como resuelta." : "Solicitud descartada." };
}
