"use server";

/**
 * credenciales.ts — la credencial con QR del alumno (PROMPT AE, Parte B).
 * Autorizar → validar → delegar.
 *
 * ── Dos capacidades ────────────────────────────────────────────────────────
 *   ver        `credencial.ver_propia` (alumno, tutor) — SOBRE QUIÉN lo decide
 *              `resolverAccesoAlumno`: el alumno la suya, el tutor la de su
 *              vinculado. `actionCredencialAlumnoGestion` es la del expediente:
 *              `credencial.gestionar` (Administración, Técnico), cualquier alumno.
 *   regenerar  `credencial.gestionar`. Quien regenera es `PROFESORES.ID` de la
 *              sesión, nunca del cliente.
 */
import { exigir } from "@/lib/auth/exigir";
import { createClient } from "@/lib/supabase/server";
import { resolverAccesoAlumno } from "@/lib/escolar/alumno/acceso-alumno";
import { credencialDeAlumno, regenerarCredencial } from "@/lib/escolar/alumno/credencial-qr";
import type { CredencialAlumno } from "@/lib/escolar/alumno/credencial-qr";
import { leerEntrada } from "@/lib/validacion/leer-form-data";
import { esquemaCredencialAlumno } from "@/lib/validacion/esquemas-puro";

const SIN_PERMISO = "No tienes permiso para ver esta credencial.";

/** La credencial del alumno o de su vinculado (se crea sola la primera vez). */
export async function actionCredencialAlumno(
  entrada: unknown,
): Promise<{ ok: true; credencial: CredencialAlumno } | { ok: false; error: string }> {
  const g = await exigir("credencial.ver_propia");
  if (!g.ok || !g.sesion) return { ok: false, error: SIN_PERMISO };
  const e = leerEntrada(esquemaCredencialAlumno, entrada);
  if (!e.ok) return { ok: false, error: e.error };
  try {
    const supabase = await createClient();
    const acc = await resolverAccesoAlumno(supabase, g.sesion, e.datos.curp.trim().toUpperCase() || null);
    if (!acc.ok) return { ok: false, error: acc.error };
    return await credencialDeAlumno(supabase, acc.curp);
  } catch (err) {
    console.error("[credenciales] actionCredencialAlumno", err);
    return { ok: false, error: "No se pudo cargar la credencial. Inténtalo de nuevo." };
  }
}

/** La credencial de CUALQUIER alumno, desde el expediente (Administración, Técnico). */
export async function actionCredencialAlumnoGestion(
  entrada: unknown,
): Promise<{ ok: true; credencial: CredencialAlumno } | { ok: false; error: string }> {
  const g = await exigir("credencial.gestionar");
  if (!g.ok || !g.sesion) return { ok: false, error: SIN_PERMISO };
  const e = leerEntrada(esquemaCredencialAlumno, entrada);
  if (!e.ok) return { ok: false, error: e.error };
  const curp = e.datos.curp.trim().toUpperCase();
  if (!curp) return { ok: false, error: "Indica la CURP del alumno." };
  try {
    const supabase = await createClient();
    return await credencialDeAlumno(supabase, curp);
  } catch (err) {
    console.error("[credenciales] actionCredencialAlumnoGestion", err);
    return { ok: false, error: "No se pudo cargar la credencial. Inténtalo de nuevo." };
  }
}

/** Revoca la credencial activa del alumno y emite otra. */
export async function actionRegenerarCredencial(
  entrada: unknown,
): Promise<{ ok: true; credencial: CredencialAlumno } | { ok: false; error: string }> {
  const g = await exigir("credencial.gestionar");
  if (!g.ok || !g.sesion) return { ok: false, error: "No tienes permiso para regenerar credenciales." };
  const e = leerEntrada(esquemaCredencialAlumno, entrada);
  if (!e.ok) return { ok: false, error: e.error };
  const curp = e.datos.curp.trim().toUpperCase();
  if (!curp) return { ok: false, error: "Indica la CURP del alumno." };
  const n = Number(g.sesion.profesorId);
  const por = Number.isInteger(n) && n > 0 ? n : null;
  try {
    const supabase = await createClient();
    return await regenerarCredencial(supabase, curp, por);
  } catch (err) {
    console.error("[credenciales] actionRegenerarCredencial", err);
    return { ok: false, error: "No se pudo regenerar la credencial. Inténtalo de nuevo." };
  }
}
