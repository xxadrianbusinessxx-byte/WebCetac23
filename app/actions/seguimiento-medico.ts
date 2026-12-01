"use server";

/**
 * SERVER ACTIONS DEL SEGUIMIENTO MÉDICO.
 *
 * Historial (2026-10-01): el guardado de las diez etiquetas fijas sigue siendo
 * `actionGuardarCamposPersonales` (app/actions/etiquetas-dinamicas.ts), que deja
 * el historial en la misma transacción. Aquí se LEE: lo ve quien ve el
 * apartado, con la misma capacidad y el mismo alcance que el perfil
 * (`alumno.ver_perfil` + `resolverAccesoAlumno`).
 *
 * Etiquetas extra (2026-11-30): las que da de alta la subida por Excel. Se leen
 * con el mismo alcance que el apartado y se editan con el mismo que las fijas
 * (`alumno.editar_datos_personales` + `puedeEditarDatosPersonales`). Quién firma
 * sale de la sesión, nunca del navegador.
 *
 * Subida masiva (2026-11-30): `alumno.importar_seguimiento_medico`,
 * Administración escolar y Dirección. Previsualizar no escribe; aplicar vuelve a leer el
 * libro en el servidor antes de escribir.
 */
import { exigir } from "@/lib/auth/exigir";
import { resolverAccesoAlumno } from "@/lib/escolar/alumno/acceso-alumno";
import {
  guardarEtiquetasMedicasDeAlumno,
  listarEtiquetasMedicasDeAlumno,
  listarHistorialSeguimientoMedico,
  type EtiquetaMedicaDeAlumno,
} from "@/lib/escolar/alumno/seguimiento-medico";
import {
  aplicarImportacionSeguimientoMedico,
  generarPlantillaSeguimientoMedico,
  previsualizarImportacionSeguimientoMedico,
  type PlantillaMedica,
  type ResultadoImportacionMedica,
} from "@/lib/escolar/alumno/seguimiento-medico-importar";
import type { PrevisualizacionMedica } from "@/lib/escolar/alumno/seguimiento-medico-importar-puro";
import { editorDesdeSesion, type EntradaHistorialMedico } from "@/lib/escolar/alumno/seguimiento-medico-puro";
import { createClient } from "@/lib/supabase/server";
import { leerEntrada } from "@/lib/validacion/leer-form-data";
import {
  esquemaEtiquetasMedicasAlumno,
  esquemaLibroSeguimientoMedico,
  esquemaPlantillaSeguimientoMedico,
} from "@/lib/validacion/esquemas-puro";

const SIN_PERMISO_MASIVO = "No tienes permiso para subir el seguimiento médico por Excel.";

export async function actionListarHistorialSeguimientoMedico(
  curp: string,
): Promise<{ ok: true; entradas: EntradaHistorialMedico[] } | { ok: false; error: string }> {
  const g = await exigir("alumno.ver_perfil");
  if (!g.ok) return { ok: false, error: g.error };
  try {
    const supabase = await createClient();
    const res = await resolverAccesoAlumno(supabase, g.sesion, curp);
    if (!res.ok) return { ok: false, error: res.error };
    if (!res.acceso.puedeLeer) return { ok: false, error: "No tienes permiso." };
    return await listarHistorialSeguimientoMedico(supabase, res.curp);
  } catch (e) {
    console.error("[actionListarHistorialSeguimientoMedico]", e);
    return { ok: false, error: "No se pudo leer el historial." };
  }
}

/** Las etiquetas extra del seguimiento médico con el valor de este alumno. */
export async function actionListarEtiquetasMedicasAlumno(
  curp: string,
): Promise<{ ok: true; etiquetas: EtiquetaMedicaDeAlumno[] } | { ok: false; error: string }> {
  const g = await exigir("alumno.ver_perfil");
  if (!g.ok) return { ok: false, error: g.error };
  try {
    const supabase = await createClient();
    const res = await resolverAccesoAlumno(supabase, g.sesion, curp);
    if (!res.ok) return { ok: false, error: res.error };
    if (!res.acceso.puedeLeer) return { ok: false, error: "No tienes permiso." };
    return await listarEtiquetasMedicasDeAlumno(supabase, res.curp);
  } catch (e) {
    console.error("[actionListarEtiquetasMedicasAlumno]", e);
    return { ok: false, error: "No se pudieron leer las etiquetas médicas." };
  }
}

/** Guarda las etiquetas extra de UN alumno ("" = quitar el dato), con historial. */
export async function actionGuardarEtiquetasMedicasAlumno(
  entrada: unknown,
): Promise<{ ok: true; camposRegistrados: string[] } | { ok: false; error: string }> {
  const g = await exigir("alumno.editar_datos_personales");
  if (!g.ok) return { ok: false, error: g.error };
  const e = leerEntrada(esquemaEtiquetasMedicasAlumno, entrada);
  if (!e.ok) return { ok: false, error: e.error };
  try {
    const supabase = await createClient();
    const res = await resolverAccesoAlumno(supabase, g.sesion, e.datos.curp);
    if (!res.ok) return { ok: false, error: res.error };
    if (!res.acceso.puedeEditarDatosPersonales) return { ok: false, error: "No tienes permiso." };
    const editor = editorDesdeSesion(g.sesion);
    if (!editor) return { ok: false, error: "No se pudo identificar quién edita. Vuelve a iniciar sesión." };
    return await guardarEtiquetasMedicasDeAlumno(supabase, { curp: res.curp, extras: e.datos.valores, editor });
  } catch (err) {
    console.error("[actionGuardarEtiquetasMedicasAlumno]", err);
    return { ok: false, error: "No se pudieron guardar los datos. Inténtalo de nuevo." };
  }
}

/** La plantilla `.xlsx` en uno de sus tres formatos. Solo lectura. */
export async function actionDescargarPlantillaSeguimientoMedico(entrada: unknown): Promise<PlantillaMedica> {
  const g = await exigir("alumno.importar_seguimiento_medico");
  if (!g.ok) return { ok: false, error: SIN_PERMISO_MASIVO };
  const e = leerEntrada(esquemaPlantillaSeguimientoMedico, entrada);
  if (!e.ok) return { ok: false, error: e.error };
  try {
    const supabase = await createClient();
    return await generarPlantillaSeguimientoMedico(supabase, e.datos.formato);
  } catch (err) {
    console.error("[actionDescargarPlantillaSeguimientoMedico]", err);
    return { ok: false, error: "No se pudo generar la plantilla. Inténtalo de nuevo." };
  }
}

/** Analiza el libro: qué se crea, a quién se aplica y qué no se entiende. NO escribe. */
export async function actionPrevisualizarSeguimientoMedico(
  entrada: unknown,
): Promise<PrevisualizacionMedica | { ok: false; error: string }> {
  const g = await exigir("alumno.importar_seguimiento_medico");
  if (!g.ok) return { ok: false, error: SIN_PERMISO_MASIVO };
  const e = leerEntrada(esquemaLibroSeguimientoMedico, entrada);
  if (!e.ok) return { ok: false, error: e.error };
  try {
    const supabase = await createClient();
    return await previsualizarImportacionSeguimientoMedico(supabase, e.datos.hojas);
  } catch (err) {
    console.error("[actionPrevisualizarSeguimientoMedico]", err);
    return { ok: false, error: "No se pudo revisar el archivo. Inténtalo de nuevo." };
  }
}

/** Aplica el libro: el servidor lo vuelve a analizar antes de escribir. */
export async function actionAplicarSeguimientoMedico(entrada: unknown): Promise<ResultadoImportacionMedica> {
  const g = await exigir("alumno.importar_seguimiento_medico");
  if (!g.ok) return { ok: false, error: SIN_PERMISO_MASIVO };
  const e = leerEntrada(esquemaLibroSeguimientoMedico, entrada);
  if (!e.ok) return { ok: false, error: e.error };
  const editor = editorDesdeSesion(g.sesion);
  if (!editor) return { ok: false, error: "No se pudo identificar quién sube el archivo. Vuelve a iniciar sesión." };
  try {
    const supabase = await createClient();
    return await aplicarImportacionSeguimientoMedico(supabase, e.datos.hojas, editor);
  } catch (err) {
    console.error("[actionAplicarSeguimientoMedico]", err);
    return { ok: false, error: "No se pudo guardar el archivo. Inténtalo de nuevo." };
  }
}
