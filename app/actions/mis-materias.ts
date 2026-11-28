"use server";

/**
 * mis-materias.ts — «Mis materias» de la app de pase de lista y las solicitudes
 * de cambio de dueño que resuelve el técnico (PROMPT AE, Parte C).
 * Autorizar → validar → delegar.
 *
 *   profesor  `materia.tomar_propia`: lista la oferta del ciclo operativo, toma
 *             una materia SIN dueño, suelta una suya y pide cambios al técnico.
 *             El profesor es `PROFESORES.ID` de la sesión, nunca del cliente.
 *   técnico   `asignacion.ver` lista las solicitudes; `asignacion.editar` las
 *             cierra. El cambio de dueño en sí lo hace en Asignaciones, como
 *             siempre: la solicitud no asigna nada.
 */
import { exigir } from "@/lib/auth/exigir";
import { createClient } from "@/lib/supabase/server";
import { resolverOperativoConParciales } from "@/lib/escolar/ciclo/evaluaciones";
import { esUuid } from "@/lib/escolar/asistencia/atribucion-profesor";
import {
  cerrarSolicitudAsignacion,
  listarMisMaterias,
  listarSolicitudesAsignacion,
  soltarMateria,
  solicitarCambioMateria,
  tomarMateria,
  type MateriaDelProfesor,
  type SolicitudAsignacion,
} from "@/lib/escolar/catalogo/mis-materias";
import { leerEntrada } from "@/lib/validacion/leer-form-data";
import {
  esquemaCerrarSolicitudAsignacion,
  esquemaMateriaProfesor,
  esquemaSolicitudCambioMateria,
} from "@/lib/validacion/esquemas-puro";

const SIN_PERMISO = { ok: false, error: "No tienes permiso." } as const;
const SIN_ID =
  "Tu sesión no incluye la identidad de profesor (PROFESORES.ID). Vuelve a iniciar sesión.";

const idProfesor = (x: unknown): number | null => {
  const n = Number(x);
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** La oferta del ciclo operativo con lo que el profesor puede hacer en cada materia. */
export async function actionListarMisMaterias(): Promise<
  { ok: true; materias: MateriaDelProfesor[] } | { ok: false; error: string }
> {
  const g = await exigir("materia.tomar_propia");
  if (!g.ok || !g.sesion) return SIN_PERMISO;
  const profesorId = idProfesor(g.sesion.profesorId);
  if (!profesorId) return { ok: false, error: SIN_ID };
  const supabase = await createClient();
  const op = await resolverOperativoConParciales(supabase, { cache: true });
  if (!op.ok) return { ok: false, error: op.error };
  return listarMisMaterias(supabase, profesorId, op.periodoId);
}

export async function actionTomarMateria(
  entrada: unknown,
): Promise<{ ok: true; mensaje: string } | { ok: false; error: string }> {
  const g = await exigir("materia.tomar_propia");
  if (!g.ok || !g.sesion) return SIN_PERMISO;
  const profesorId = idProfesor(g.sesion.profesorId);
  if (!profesorId) return { ok: false, error: SIN_ID };
  const e = leerEntrada(esquemaMateriaProfesor, entrada);
  if (!e.ok) return { ok: false, error: e.error };
  if (!esUuid(e.datos.grupoMateriaId)) return { ok: false, error: "La materia no es válida." };
  return tomarMateria(await createClient(), profesorId, e.datos.grupoMateriaId);
}

export async function actionSoltarMateria(
  entrada: unknown,
): Promise<{ ok: true; mensaje: string } | { ok: false; error: string }> {
  const g = await exigir("materia.tomar_propia");
  if (!g.ok || !g.sesion) return SIN_PERMISO;
  const profesorId = idProfesor(g.sesion.profesorId);
  if (!profesorId) return { ok: false, error: SIN_ID };
  const e = leerEntrada(esquemaMateriaProfesor, entrada);
  if (!e.ok) return { ok: false, error: e.error };
  if (!esUuid(e.datos.grupoMateriaId)) return { ok: false, error: "La materia no es válida." };
  return soltarMateria(await createClient(), profesorId, e.datos.grupoMateriaId);
}

export async function actionSolicitarCambioMateria(
  entrada: unknown,
): Promise<{ ok: true; mensaje: string } | { ok: false; error: string }> {
  const g = await exigir("materia.tomar_propia");
  if (!g.ok || !g.sesion) return SIN_PERMISO;
  const profesorId = idProfesor(g.sesion.profesorId);
  if (!profesorId) return { ok: false, error: SIN_ID };
  const e = leerEntrada(esquemaSolicitudCambioMateria, entrada);
  if (!e.ok) return { ok: false, error: e.error };
  if (!esUuid(e.datos.grupoMateriaId)) return { ok: false, error: "La materia no es válida." };
  return solicitarCambioMateria(await createClient(), profesorId, e.datos.grupoMateriaId, e.datos.motivo);
}

/** Técnico: solicitudes de cambio de dueño pendientes. */
export async function actionListarSolicitudesAsignacion(): Promise<
  { ok: true; solicitudes: SolicitudAsignacion[] } | { ok: false; error: string }
> {
  const g = await exigir("asignacion.ver");
  if (!g.ok) return SIN_PERMISO;
  return listarSolicitudesAsignacion(await createClient());
}

/** Técnico: cierra una solicitud (resuelta o descartada). */
export async function actionCerrarSolicitudAsignacion(
  entrada: unknown,
): Promise<{ ok: true; mensaje: string } | { ok: false; error: string }> {
  const g = await exigir("asignacion.editar");
  if (!g.ok || !g.sesion) return SIN_PERMISO;
  const e = leerEntrada(esquemaCerrarSolicitudAsignacion, entrada);
  if (!e.ok) return { ok: false, error: e.error };
  if (!esUuid(e.datos.solicitudId)) return { ok: false, error: "La solicitud no es válida." };
  const estado =
    e.datos.estado === "descartada" ? "descartada" : e.datos.estado === "resuelta" ? "resuelta" : null;
  if (!estado) return { ok: false, error: "El estado no es válido." };
  return cerrarSolicitudAsignacion(
    await createClient(),
    e.datos.solicitudId,
    estado,
    idProfesor(g.sesion.profesorId),
  );
}
