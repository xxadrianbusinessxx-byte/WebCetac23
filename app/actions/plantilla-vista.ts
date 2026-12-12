"use server";

/**
 * plantilla-vista.ts — Server Actions de las plantillas de vista (PROMPT AG,
 * Parte B). Editan el DISEÑO de boleta, registro, calificaciones y asistencia;
 * los datos siguen saliendo de las actions de siempre.
 *
 * El orden en cada una es el de la casa: AUTORIZAR (`exigir`, visible en cada
 * action — la matriz de permisos lo lee del cuerpo), VALIDAR la forma
 * (`leerEntrada`), AUTORIZAR el alcance (el puro `autorizarEdicionPlantilla`,
 * que para el maestro exige ser dueño activo vía `duenoActivo`) y DELEGAR en
 * `lib/escolar/plantilla/plantilla-vista.ts`, que aplica las reglas del puro y
 * habla con la base. Aquí no hay lógica.
 *
 * Puerta común: `plantilla.editar_materia` (maestro, directivo y
 * Administración). La puerta del ALCANCE la pone el puro: para `plantel` exige
 * `plantilla.editar` —un maestro no edita la plantilla de la escuela—, y para
 * `materia`, ser dueño activo si el rol es maestro. La capacidad dice QUÉ; el
 * puro dice SOBRE QUÉ.
 *
 * Quién editó: `PROFESORES.ID` de la sesión (`sesion.profesorId`). Nunca llega
 * del cliente; sin él la action responde error y no escribe (decisión 8).
 *
 * Nada de `export type` (C14): los tipos que necesita la UI se importan de
 * `lib/escolar/plantilla/` con `import type`.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { exigir, type ResultadoExigir } from "@/lib/auth/exigir";
import type { PortalSessionPayload } from "@/lib/auth/types";
import { createClient } from "@/lib/supabase/server";
import { leerEntrada } from "@/lib/validacion/leer-form-data";
import {
  esquemaAbrirEditorPlantilla,
  esquemaCopiarPlantillaAMaterias,
  esquemaDescartarBorradorPlantilla,
  esquemaGuardarBorradorPlantilla,
  esquemaPublicarPlantilla,
  esquemaRestablecerPlantilla,
} from "@/lib/validacion/esquemas-puro";
import { autorizarEdicionPlantilla } from "@/lib/escolar/plantilla/plantilla-vista-puro";
import { duenoActivo } from "@/lib/escolar/catalogo/mis-materias";
import { obtenerCicloOperativoGlobal } from "@/lib/escolar/ciclo/ciclo-estado";
import {
  copiarAMaterias,
  descartarBorrador,
  guardarBorrador,
  plantillaParaEditor,
  plantillasDeMisMaterias,
  publicar,
  restablecer,
} from "@/lib/escolar/plantilla/plantilla-vista";

const SIN_PERMISO = "No tienes permiso.";
const FALTA_QUIEN = "No se identificó quién edita la plantilla.";

type Fallo = { ok: false; error: string };
const fallo = (error: string): Fallo => ({ ok: false, error });

/** `""` (el opcional del esquema) es «sin materia», igual que `null`. */
const limpiarMateria = (x: string | undefined | null): string | null =>
  x && x.trim() ? x.trim() : null;

/**
 * La sesión de una edición, a partir de la puerta ya abierta: sesión válida y
 * `PROFESORES.ID`. Sin ese id no se sabe QUIÉN editó (decisión 8): no escribe.
 */
function sesionDeEscritura(g: ResultadoExigir): { ok: true; sesion: PortalSessionPayload; profesorId: number } | Fallo {
  if (!g.ok) return fallo(g.error);
  if (!g.sesion) return fallo(SIN_PERMISO);
  const { profesorId } = g.sesion;
  if (typeof profesorId !== "number") return fallo(FALTA_QUIEN);
  return { ok: true, sesion: g.sesion, profesorId };
}

/**
 * La regla del puro con el dato que solo el servidor sabe: ¿la sesión es dueña
 * activa de la materia? El puro lo ignora para directivo y Administración;
 * consultarlo aquí cuesta una lectura y evita comparar roles en las actions
 * (los roles se deciden en `permisos.ts` y en el puro).
 */
async function autorizar(
  supabase: SupabaseClient,
  sesion: PortalSessionPayload,
  alcance: "plantel" | "materia",
  grupoMateriaId: string | null,
): Promise<Fallo | null> {
  const esDueno =
    alcance === "materia" && grupoMateriaId
      ? (await duenoActivo(supabase, grupoMateriaId))?.profesorId === sesion.profesorId
      : true;
  if (!autorizarEdicionPlantilla({ rol: sesion.rol, alcance, esDuenoActivo: esDueno })) {
    return fallo(SIN_PERMISO);
  }
  return null;
}

/**
 * Lo que carga el editor: su borrador, la publicada del alcance, quién y cuándo
 * escribió cada una, y la del nivel siguiente para «Restablecer».
 */
export async function actionAbrirEditorPlantilla(entrada: unknown): Promise<unknown> {
  const g = await exigir("plantilla.editar_materia");
  if (!g.ok) return fallo(g.error);
  if (!g.sesion) return fallo(SIN_PERMISO);
  const e = leerEntrada(esquemaAbrirEditorPlantilla, entrada);
  if (!e.ok) return e;
  const alcance = e.datos.alcance;
  const grupoMateriaId = limpiarMateria(e.datos.grupoMateriaId);
  if (alcance === "materia" && !grupoMateriaId) return fallo("Falta la materia.");
  const supabase = await createClient();
  const permiso = await autorizar(supabase, g.sesion, alcance, grupoMateriaId);
  if (permiso) return permiso;
  try {
    return await plantillaParaEditor(supabase, { vista: e.datos.vista, alcance, grupoMateriaId });
  } catch (x) {
    console.error("[plantillas] abrir editor", x);
    return fallo("No se pudo abrir el editor. Inténtalo de nuevo.");
  }
}

/** Guarda el borrador. El contenido lo vuelve a validar el I/O con el puro. */
export async function actionGuardarBorradorPlantilla(entrada: unknown): Promise<unknown> {
  const g = await exigir("plantilla.editar_materia");
  const s = sesionDeEscritura(g);
  if (!s.ok) return s;
  const e = leerEntrada(esquemaGuardarBorradorPlantilla, entrada);
  if (!e.ok) return e;
  const grupoMateriaId = limpiarMateria(e.datos.grupoMateriaId);
  if (e.datos.alcance === "materia" && !grupoMateriaId) return fallo("Falta la materia.");
  const supabase = await createClient();
  const permiso = await autorizar(supabase, s.sesion, e.datos.alcance, grupoMateriaId);
  if (permiso) return permiso;
  try {
    return await guardarBorrador(supabase, {
      vista: e.datos.vista,
      alcance: e.datos.alcance,
      grupoMateriaId,
      contenido: e.datos.contenido,
      base: e.datos.base ?? null,
      profesorId: s.profesorId,
    });
  } catch (x) {
    console.error("[plantillas] guardar borrador", x);
    return fallo("No se pudo guardar el borrador. Inténtalo de nuevo.");
  }
}

/**
 * Publica: lo verán alumnos y tutores al instante. Con `contenido` guarda
 * primero —publicar con cambios sin guardar ES guardar— y luego publica.
 */
export async function actionPublicarPlantilla(entrada: unknown): Promise<unknown> {
  const g = await exigir("plantilla.editar_materia");
  const s = sesionDeEscritura(g);
  if (!s.ok) return s;
  const e = leerEntrada(esquemaPublicarPlantilla, entrada);
  if (!e.ok) return e;
  const grupoMateriaId = limpiarMateria(e.datos.grupoMateriaId);
  if (e.datos.alcance === "materia" && !grupoMateriaId) return fallo("Falta la materia.");
  const supabase = await createClient();
  const permiso = await autorizar(supabase, s.sesion, e.datos.alcance, grupoMateriaId);
  if (permiso) return permiso;
  try {
    return await publicar(supabase, {
      vista: e.datos.vista,
      alcance: e.datos.alcance,
      grupoMateriaId,
      base: e.datos.base ?? null,
      contenido: e.datos.contenido ?? null,
      profesorId: s.profesorId,
    });
  } catch (x) {
    console.error("[plantillas] publicar", x);
    return fallo("No se pudo publicar la plantilla. Inténtalo de nuevo.");
  }
}

/** Descarta el borrador: lo que se ve vuelve a ser la publicada. */
export async function actionDescartarBorradorPlantilla(entrada: unknown): Promise<unknown> {
  const g = await exigir("plantilla.editar_materia");
  const s = sesionDeEscritura(g);
  if (!s.ok) return s;
  const e = leerEntrada(esquemaDescartarBorradorPlantilla, entrada);
  if (!e.ok) return e;
  const grupoMateriaId = limpiarMateria(e.datos.grupoMateriaId);
  if (e.datos.alcance === "materia" && !grupoMateriaId) return fallo("Falta la materia.");
  const supabase = await createClient();
  const permiso = await autorizar(supabase, s.sesion, e.datos.alcance, grupoMateriaId);
  if (permiso) return permiso;
  try {
    return await descartarBorrador(supabase, {
      vista: e.datos.vista,
      alcance: e.datos.alcance,
      grupoMateriaId,
      base: e.datos.base ?? null,
    });
  } catch (x) {
    console.error("[plantillas] descartar borrador", x);
    return fallo("No se pudo descartar el borrador. Inténtalo de nuevo.");
  }
}

/**
 * Restablece: borra la publicada Y el borrador del alcance; se vuelve a ver la
 * del nivel siguiente (la del plantel, o la predeterminada).
 */
export async function actionRestablecerPlantilla(entrada: unknown): Promise<unknown> {
  const g = await exigir("plantilla.editar_materia");
  const s = sesionDeEscritura(g);
  if (!s.ok) return s;
  const e = leerEntrada(esquemaRestablecerPlantilla, entrada);
  if (!e.ok) return e;
  const grupoMateriaId = limpiarMateria(e.datos.grupoMateriaId);
  if (e.datos.alcance === "materia" && !grupoMateriaId) return fallo("Falta la materia.");
  const supabase = await createClient();
  const permiso = await autorizar(supabase, s.sesion, e.datos.alcance, grupoMateriaId);
  if (permiso) return permiso;
  try {
    return await restablecer(supabase, {
      vista: e.datos.vista,
      alcance: e.datos.alcance,
      grupoMateriaId,
    });
  } catch (x) {
    console.error("[plantillas] restablecer", x);
    return fallo("No se pudo restablecer la plantilla. Inténtalo de nuevo.");
  }
}

/**
 * La copia de la pieza del profesor: la plantilla del origen (publicada, o el
 * borrador si no hay publicada) va a los BORRADORES de las materias elegidas.
 * El servidor comprueba dueño activo en CADA destino, nunca se fía de la lista.
 */
export async function actionCopiarPlantillaAMaterias(entrada: unknown): Promise<unknown> {
  const g = await exigir("plantilla.editar_materia");
  const s = sesionDeEscritura(g);
  if (!s.ok) return s;
  const e = leerEntrada(esquemaCopiarPlantillaAMaterias, entrada);
  if (!e.ok) return e;
  const supabase = await createClient();
  const permiso = await autorizar(supabase, s.sesion, "materia", e.datos.origenGrupoMateriaId);
  if (permiso) return permiso;
  try {
    return await copiarAMaterias(supabase, {
      origen: e.datos.origenGrupoMateriaId,
      destinos: e.datos.destinos,
      profesorId: s.profesorId,
    });
  } catch (x) {
    console.error("[plantillas] copiar a materias", x);
    return fallo("No se pudo copiar la plantilla. Inténtalo de nuevo.");
  }
}

/**
 * La lista de «Materias › Plantilla del alumno»: solo materias con dueño activo
 * = la sesión, cada una con el estado de su plantilla.
 */
export async function actionPlantillasDeMisMaterias(): Promise<unknown> {
  const g = await exigir("plantilla.editar_materia");
  const s = sesionDeEscritura(g);
  if (!s.ok) return s;
  const supabase = await createClient();
  const ciclo = await obtenerCicloOperativoGlobal(supabase, { cache: true });
  const periodoId = ciclo.periodo ? ciclo.periodo.id : null;
  try {
    return await plantillasDeMisMaterias(supabase, { profesorId: s.profesorId, periodoId });
  } catch (x) {
    console.error("[plantillas] mis materias", x);
    return fallo("No se pudo leer la lista de tus materias. Inténtalo de nuevo.");
  }
}
