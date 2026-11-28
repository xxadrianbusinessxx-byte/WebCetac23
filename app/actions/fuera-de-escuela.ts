"use server";

/**
 * fuera-de-escuela.ts — la marca «fuera de escuela» de un alumno (PROMPT AE,
 * decisión 7). Autorizar → validar → delegar.
 *
 *   ver     `alumno.ver_perfil` + `resolverAccesoAlumno`: lo ve quien ya ve al
 *           alumno. Dice además si quien mira puede marcar o quitar.
 *   marcar  `alumno.marcar_fuera_escuela` (maestro, Administración, Directivo).
 *           Desde el expediente; el maestro lo hace al pasar lista (Parte D).
 *   quitar  `alumno.quitar_fuera_escuela` (Administración, Directivo).
 */
import { exigir } from "@/lib/auth/exigir";
import { puede } from "@/lib/auth/permisos";
import { createClient } from "@/lib/supabase/server";
import { resolverAccesoAlumno } from "@/lib/escolar/alumno/acceso-alumno";
import { resolverOperativoConParciales } from "@/lib/escolar/ciclo/evaluaciones";
import { hoyEnElPlantel } from "@/lib/escolar/administracion/hora-plantel-puro";
import {
  marcaFueraDeEscuela,
  marcarFueraDeEscuela,
  quitarFueraDeEscuela,
  type MarcaFueraDeEscuela,
} from "@/lib/escolar/alumno/fuera-de-escuela";
import { leerEntrada } from "@/lib/validacion/leer-form-data";
import { esquemaFueraDeEscuela } from "@/lib/validacion/esquemas-puro";

const SIN_PERMISO = { ok: false, error: "No tienes permiso." } as const;

const idProfesor = (x: unknown): number | null => {
  const n = Number(x);
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** ¿Está marcado? Y qué puede hacer quien mira. */
export async function actionEstadoFueraDeEscuela(entrada: unknown): Promise<
  | { ok: true; marca: MarcaFueraDeEscuela | null; puedeMarcar: boolean; puedeQuitar: boolean }
  | { ok: false; error: string }
> {
  const g = await exigir("alumno.ver_perfil");
  if (!g.ok || !g.sesion) return SIN_PERMISO;
  const e = leerEntrada(esquemaFueraDeEscuela, entrada);
  if (!e.ok) return { ok: false, error: e.error };
  const supabase = await createClient();
  const acc = await resolverAccesoAlumno(supabase, g.sesion, e.datos.curp.trim().toUpperCase() || null);
  if (!acc.ok) return { ok: false, error: acc.error };
  return {
    ok: true,
    marca: await marcaFueraDeEscuela(supabase, acc.curp),
    puedeMarcar: puede(g.sesion.rol, "alumno.marcar_fuera_escuela"),
    puedeQuitar: puede(g.sesion.rol, "alumno.quitar_fuera_escuela"),
  };
}

export async function actionMarcarFueraDeEscuela(
  entrada: unknown,
): Promise<{ ok: true; mensaje: string } | { ok: false; error: string }> {
  const g = await exigir("alumno.marcar_fuera_escuela");
  if (!g.ok || !g.sesion) return SIN_PERMISO;
  const por = idProfesor(g.sesion.profesorId);
  if (!por) {
    return { ok: false, error: "Tu sesión no incluye la identidad de profesor. Vuelve a iniciar sesión." };
  }
  const e = leerEntrada(esquemaFueraDeEscuela, entrada);
  if (!e.ok) return { ok: false, error: e.error };
  const supabase = await createClient();
  const acc = await resolverAccesoAlumno(supabase, g.sesion, e.datos.curp.trim().toUpperCase() || null);
  if (!acc.ok) return { ok: false, error: acc.error };
  const op = await resolverOperativoConParciales(supabase, { cache: true });
  if (!op.ok) return { ok: false, error: op.error };
  return marcarFueraDeEscuela(supabase, {
    curp: acc.curp,
    periodoId: op.periodoId,
    desde: hoyEnElPlantel(new Date()),
    motivo: e.datos.motivo || null,
    porProfesorId: por,
  });
}

export async function actionQuitarFueraDeEscuela(
  entrada: unknown,
): Promise<{ ok: true; mensaje: string } | { ok: false; error: string }> {
  const g = await exigir("alumno.quitar_fuera_escuela");
  if (!g.ok || !g.sesion) return SIN_PERMISO;
  const e = leerEntrada(esquemaFueraDeEscuela, entrada);
  if (!e.ok) return { ok: false, error: e.error };
  const supabase = await createClient();
  const acc = await resolverAccesoAlumno(supabase, g.sesion, e.datos.curp.trim().toUpperCase() || null);
  if (!acc.ok) return { ok: false, error: acc.error };
  return quitarFueraDeEscuela(supabase, acc.curp, idProfesor(g.sesion.profesorId));
}
