"use server";

/**
 * registro-parciales.ts — el registro de calificaciones por parcial (PROMPT AD,
 * 2026-11-26). Autorizar → validar → delegar.
 *
 * ── Dos capacidades, y no son intercambiables ──────────────────────────────
 *   cargar  `registro_parciales.cargar`, solo directivo. El ciclo, el grupo y el
 *           parcial los decide el servidor al analizar la hoja: el cliente nunca
 *           los manda. Quien carga es `PROFESORES.ID` de la sesión.
 *   ver     `calificacion.ver` + alcance, igual que la boleta: SOBRE QUIÉN lo
 *           decide `resolverAccesoAlumno` y QUÉ VISTA le toca a ese modo,
 *           `alcanceVistaBoleta` (lista BLANCA: el maestro no ve nada).
 * Activar el registro para la familia es `boleta.activar` con documento
 * «registro_parciales» (app/actions/boletas.ts).
 */
import { exigir } from "@/lib/auth/exigir";
import { createClient } from "@/lib/supabase/server";
import { resolverAccesoAlumno } from "@/lib/escolar/alumno/acceso-alumno";
import { alcanceVistaBoleta } from "@/lib/escolar/administracion/boleta-puro";
import {
  cargarHoja,
  previsualizarLibro,
  registroDeAlumno,
  ultimasCargas,
  type Previsualizacion,
  type ResultadoCarga,
  type UltimasCargas,
  type VistaRegistro,
} from "@/lib/escolar/administracion/registro-parciales";
import { leerEntrada, leerFormData } from "@/lib/validacion/leer-form-data";
import {
  esquemaGuardarLibroExcel,
  esquemaHojaRegistro,
  esquemaLibroRegistro,
  esquemaRegistroAlumno,
} from "@/lib/validacion/esquemas-puro";
import { resolverOperativoConParciales } from "@/lib/escolar/ciclo/evaluaciones";
import { publicarExcelTrasSubida } from "@/lib/escolar/excel-vista/excel-subidas";

const SIN_PERMISO = "No tienes permiso para cargar el registro de calificaciones.";

/** `PROFESORES.ID` de la sesión, o null si la sesión es vieja y no lo trae. */
const profesorDe = (id: unknown): number | null => {
  const n = Number(id);
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** Analiza el libro entero. NO escribe. */
export async function actionPrevisualizarRegistro(entrada: unknown): Promise<Previsualizacion> {
  const g = await exigir("registro_parciales.cargar");
  if (!g.ok) return { ok: false, error: SIN_PERMISO };
  const e = leerEntrada(esquemaLibroRegistro, entrada);
  if (!e.ok) return { ok: false, error: e.error };
  try {
    const supabase = await createClient();
    return await previsualizarLibro(supabase, e.datos.hojas);
  } catch (err) {
    console.error("[registro-parciales] actionPrevisualizarRegistro", err);
    return { ok: false, error: "No se pudo revisar el libro. Inténtalo de nuevo." };
  }
}

/** Carga UNA hoja: el servidor la vuelve a analizar antes de escribir. */
export async function actionCargarHojaRegistro(entrada: unknown): Promise<ResultadoCarga> {
  const g = await exigir("registro_parciales.cargar");
  if (!g.ok || !g.sesion) return { ok: false, error: SIN_PERMISO };
  const e = leerEntrada(esquemaHojaRegistro, entrada);
  if (!e.ok) return { ok: false, error: e.error };
  try {
    const supabase = await createClient();
    return await cargarHoja(supabase, e.datos.hoja, e.datos.archivo, profesorDe(g.sesion.profesorId));
  } catch (err) {
    console.error("[registro-parciales] actionCargarHojaRegistro", err);
    return { ok: false, error: "No se pudo cargar la hoja. Inténtalo de nuevo." };
  }
}

/**
 * PROMPT AH: publica el libro COMPLETO como el Excel que ven los alumnos (cada
 * uno, el encabezado de la hoja de su grupo y su fila). El panel lo ofrece solo
 * cuando ya se cargaron todas las hojas cargables: los datos van primero.
 */
export async function actionPublicarLibroExcel(
  formData: FormData,
): Promise<{ ok: true; avisos: string[] } | { ok: false; error: string }> {
  const g = await exigir("registro_parciales.cargar");
  if (!g.ok || !g.sesion) return { ok: false, error: SIN_PERMISO };
  const e = leerFormData(esquemaGuardarLibroExcel, formData);
  if (!e.ok) return { ok: false, error: e.error };
  try {
    const supabase = await createClient();
    const op = await resolverOperativoConParciales(supabase, { cache: true });
    if (!op.ok) return { ok: false, error: op.error };
    const avisos = await publicarExcelTrasSubida(
      supabase,
      { vista: "libro", periodoId: op.periodoId },
      e.datos.archivo,
      profesorDe(g.sesion.profesorId),
    );
    return { ok: true, avisos };
  } catch (err) {
    console.error("[registro-parciales] actionPublicarLibroExcel", err instanceof Error ? err.message : "error");
    return { ok: false, error: "No se pudo publicar el libro. Inténtalo de nuevo." };
  }
}

/** La última carga de cada grupo: el recibo. */
export async function actionUltimasCargasRegistro(): Promise<UltimasCargas> {
  const g = await exigir("registro_parciales.cargar");
  if (!g.ok) return { ok: false, error: SIN_PERMISO };
  try {
    const supabase = await createClient();
    return await ultimasCargas(supabase);
  } catch (err) {
    console.error("[registro-parciales] actionUltimasCargasRegistro", err);
    return { ok: false, error: "No se pudieron leer las cargas. Inténtalo de nuevo." };
  }
}

/** El registro de un alumno. Se pide cada vez que se entra. */
export async function actionRegistroAlumno(entrada: unknown): Promise<VistaRegistro> {
  const g = await exigir("calificacion.ver");
  if (!g.ok || !g.sesion) return { ok: false, error: "No tienes permiso para ver el registro." };
  const e = leerEntrada(esquemaRegistroAlumno, entrada);
  if (!e.ok) return { ok: false, error: e.error };
  try {
    const supabase = await createClient();
    const acc = await resolverAccesoAlumno(supabase, g.sesion, e.datos.curp || null);
    if (!acc.ok) return { ok: false, error: acc.error };
    const alcance = acc.acceso.puedeLeer ? alcanceVistaBoleta(acc.acceso.modo) : null;
    if (!alcance) return { ok: false, error: "No tienes permiso para ver el registro." };
    return await registroDeAlumno(supabase, acc.curp, { alcance });
  } catch (err) {
    console.error("[registro-parciales] actionRegistroAlumno", err);
    return { ok: false, error: "No se pudo armar el registro. Inténtalo de nuevo." };
  }
}
