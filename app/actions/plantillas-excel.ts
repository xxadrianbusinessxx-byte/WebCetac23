"use server";

/**
 * plantillas-excel.ts — PROMPT AH (2026-12-15). Las plantillas Excel de
 * calificaciones y asistencia, de la escuela o de una materia: bajar, subir
 * (borrador), vista previa, publicar y restablecer. Autorizar → validar → delegar.
 *
 *   · `plantilla.editar` (directivo, administración): la de la escuela y la de
 *     cualquier materia.
 *   · `plantilla.editar_materia` (+ maestro): la de una materia; al maestro se
 *     le exige además ser el DUEÑO ACTIVO (`autorizarClavePlantilla`).
 * Quién edita es `PROFESORES.ID` de la sesión, nunca del cliente.
 */
import { exigir } from "@/lib/auth/exigir";
import { puede } from "@/lib/auth/permisos";
import type { PortalSessionPayload } from "@/lib/auth/types";
import { createClient } from "@/lib/supabase/server";
import { resolverOperativoConParciales } from "@/lib/escolar/ciclo/evaluaciones";
import {
  autorizarClavePlantilla,
  plantillaParaEditar,
  estadoPlantillas,
  materiasDelDueno,
  publicarPlantilla,
  restablecerPlantilla,
  subirPlantilla,
  vistaPreviaPlantilla,
  type ClavePlantilla,
  type EstadoPlantillas,
  type MateriaConPlantilla,
} from "@/lib/escolar/excel-vista/excel-vista";
import type { RecorteAlumno } from "@/lib/escolar/excel-vista/hoja-excel-puro";
import { leerEntrada, leerFormData } from "@/lib/validacion/leer-form-data";
import {
  esquemaClavePlantilla,
  esquemaSubirPlantilla,
  esquemaVistaPreviaPlantilla,
} from "@/lib/validacion/esquemas-puro";

const SIN_PERMISO = { ok: false, error: "No tienes permiso para editar plantillas." } as const;
const SIN_ID = "Tu sesión no incluye la identidad de profesor (PROFESORES.ID). Vuelve a iniciar sesión.";
const FALLO = "No se pudo completar. Inténtalo de nuevo.";

type Error = { ok: false; error: string };

const profesorDe = (x: unknown): number | null => {
  const n = Number(x);
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** La sesión y la clave ya autorizadas, o el error que se devuelve tal cual. */
async function sesionYClave(
  g: Awaited<ReturnType<typeof exigir>>,
  entrada: { vista: "calificaciones" | "asistencia"; alcance: "plantel" | "materia"; grupoMateriaId: string },
): Promise<
  | { ok: true; clave: ClavePlantilla; por: number; puedeEscuela: boolean; supabase: Awaited<ReturnType<typeof createClient>> }
  | Error
> {
  if (!g.ok || !g.sesion) return SIN_PERMISO;
  const sesion: PortalSessionPayload = g.sesion;
  const por = profesorDe(sesion.profesorId);
  if (!por) return { ok: false, error: SIN_ID };
  const supabase = await createClient();
  const a = await autorizarClavePlantilla(supabase, entrada, {
    tieneEditar: puede(sesion.rol, "plantilla.editar"),
    tieneEditarMateria: true,
    profesorId: por,
  });
  if (!a.ok) return a;
  return { ok: true, clave: a.clave, por, puedeEscuela: puede(sesion.rol, "plantilla.editar"), supabase };
}

/** Qué plantilla hay de cada nivel (escuela y, si se pide, la materia). */
export async function actionEstadoPlantillas(
  entrada: unknown,
): Promise<{ ok: true; estado: EstadoPlantillas; puedeEscuela: boolean } | Error> {
  const e = leerEntrada(esquemaClavePlantilla, entrada);
  if (!e.ok) return { ok: false, error: e.error };
  const s = await sesionYClave(await exigir("plantilla.editar_materia"), e.datos);
  if (!s.ok) return s;
  try {
    const estado = await estadoPlantillas(s.supabase, s.clave.vista, s.clave.grupoMateriaId);
    return { ok: true, estado, puedeEscuela: s.puedeEscuela };
  } catch (err) {
    console.error("[plantillas-excel] actionEstadoPlantillas", err instanceof Error ? err.message : "error");
    return { ok: false, error: FALLO };
  }
}

/** Las materias del profesor (dueño activo) en el ciclo operativo. */
export async function actionPlantillasDeMisMaterias(): Promise<
  { ok: true; materias: MateriaConPlantilla[] } | Error
> {
  const g = await exigir("plantilla.editar_materia");
  if (!g.ok || !g.sesion) return SIN_PERMISO;
  const por = profesorDe(g.sesion.profesorId);
  if (!por) return { ok: false, error: SIN_ID };
  try {
    const supabase = await createClient();
    const op = await resolverOperativoConParciales(supabase, { cache: true });
    if (!op.ok) return { ok: false, error: op.error };
    return await materiasDelDueno(supabase, por, op.periodoId);
  } catch (err) {
    console.error("[plantillas-excel] actionPlantillasDeMisMaterias", err instanceof Error ? err.message : "error");
    return { ok: false, error: FALLO };
  }
}

/** Sube una plantilla como borrador. FormData: vista, alcance, grupoMateriaId, archivo. */
export async function actionSubirPlantilla(formData: FormData): Promise<{ ok: true; avisos: string[] } | Error> {
  const e = leerFormData(esquemaSubirPlantilla, formData);
  if (!e.ok) return { ok: false, error: e.error };
  const s = await sesionYClave(await exigir("plantilla.editar_materia"), e.datos);
  if (!s.ok) return s;
  try {
    const bytes = new Uint8Array(await e.datos.archivo.arrayBuffer());
    return await subirPlantilla(s.supabase, s.clave, { nombre: e.datos.archivo.name, bytes }, s.por);
  } catch (err) {
    console.error("[plantillas-excel] actionSubirPlantilla", err instanceof Error ? err.message : "error");
    return { ok: false, error: FALLO };
  }
}

export async function actionPublicarPlantilla(entrada: unknown): Promise<{ ok: true } | Error> {
  const e = leerEntrada(esquemaClavePlantilla, entrada);
  if (!e.ok) return { ok: false, error: e.error };
  const s = await sesionYClave(await exigir("plantilla.editar_materia"), e.datos);
  if (!s.ok) return s;
  try {
    return await publicarPlantilla(s.supabase, s.clave, s.por);
  } catch (err) {
    console.error("[plantillas-excel] actionPublicarPlantilla", err instanceof Error ? err.message : "error");
    return { ok: false, error: FALLO };
  }
}

export async function actionRestablecerPlantilla(entrada: unknown): Promise<{ ok: true } | Error> {
  const e = leerEntrada(esquemaClavePlantilla, entrada);
  if (!e.ok) return { ok: false, error: e.error };
  const s = await sesionYClave(await exigir("plantilla.editar_materia"), e.datos);
  if (!s.ok) return s;
  try {
    return await restablecerPlantilla(s.supabase, s.clave);
  } catch (err) {
    console.error("[plantillas-excel] actionRestablecerPlantilla", err instanceof Error ? err.message : "error");
    return { ok: false, error: FALLO };
  }
}

/** La plantilla rellenada con un alumno de ejemplo y recortada como la vería él. */
export async function actionVistaPreviaPlantilla(
  entrada: unknown,
): Promise<{ ok: true; recorte: RecorteAlumno; avisos: string[] } | Error> {
  const e = leerEntrada(esquemaVistaPreviaPlantilla, entrada);
  if (!e.ok) return { ok: false, error: e.error };
  const s = await sesionYClave(await exigir("plantilla.editar_materia"), e.datos);
  if (!s.ok) return s;
  try {
    return await vistaPreviaPlantilla(s.supabase, s.clave, e.datos.estado);
  } catch (err) {
    console.error("[plantillas-excel] actionVistaPreviaPlantilla", err instanceof Error ? err.message : "error");
    return { ok: false, error: FALLO };
  }
}

/** El .xlsx de la plantilla tal cual se subió (para cambiarlo en Excel). */
export async function actionBajarPlantilla(
  entrada: unknown,
): Promise<{ ok: true; base64: string; nombreArchivo: string } | Error> {
  const e = leerEntrada(esquemaVistaPreviaPlantilla, entrada);
  if (!e.ok) return { ok: false, error: e.error };
  const s = await sesionYClave(await exigir("plantilla.editar_materia"), e.datos);
  if (!s.ok) return s;
  try {
    return await plantillaParaEditar(s.supabase, s.clave, e.datos.estado);
  } catch (err) {
    console.error("[plantillas-excel] actionBajarPlantilla", err instanceof Error ? err.message : "error");
    return { ok: false, error: FALLO };
  }
}
