/**
 * mis-materias-puro.ts — MÓDULO PURO. Qué puede hacer el profesor con cada
 * materia de grupo desde la app de pase de lista (PROMPT AE, decisión 6).
 *
 * Desde 2026-11-27 el dueño de una materia lo pone el técnico (Técnico ›
 * Asignaciones, `asignacion.editar`) **o** el propio profesor, pero el profesor
 * solo sobre materias SIN dueño (tomar) o SUYAS (soltar). Quitarle una materia a
 * otro sigue siendo del técnico: el profesor le pide el cambio con un motivo
 * (`asignacion_solicitudes`).
 *
 * Sin I/O: lo prueba `scripts/test-mis-materias.mjs`.
 */

export type EstadoMateriaProfesor = "mia" | "sin_dueno" | "de_otro";

export type AccionesMateria = {
  tomar: boolean;
  soltar: boolean;
  pedirCambio: boolean;
  /** Solo en materias propias se pasa lista con QR. */
  pasarLista: boolean;
};

export const MOTIVO_SOLICITUD_MAX = 500;

/** ¿De quién es la materia, visto por `profesorId`? */
export function estadoMateriaParaProfesor(
  duenoActualId: number | null | undefined,
  profesorId: number,
): EstadoMateriaProfesor {
  if (typeof duenoActualId !== "number") return "sin_dueno";
  return duenoActualId === profesorId ? "mia" : "de_otro";
}

/** Botones que corresponden a cada estado. `solicitudPendiente` apaga «pedir cambio». */
export function accionesMateria(
  estado: EstadoMateriaProfesor,
  solicitudPendiente = false,
): AccionesMateria {
  return {
    tomar: estado === "sin_dueno",
    soltar: estado === "mia",
    // Se puede pedir cambio de una ajena (para quedársela) o de una propia que
    // tomó por error y quiere que el técnico pase a otro profesor.
    pedirCambio: estado !== "sin_dueno" && !solicitudPendiente,
    pasarLista: estado === "mia",
  };
}

/** Mensaje para el profesor cuando intenta algo que su estado no permite. */
export function errorAccionMateria(
  accion: "tomar" | "soltar",
  estado: EstadoMateriaProfesor,
): string | null {
  if (accion === "tomar") {
    if (estado === "mia") return "Esta materia ya es tuya.";
    if (estado === "de_otro")
      return "Esta materia ya tiene otro profesor. Pide el cambio al técnico.";
    return null;
  }
  if (estado !== "mia") return "Solo puedes soltar una materia que sea tuya.";
  return null;
}

/** El motivo de la solicitud: obligatorio, recortado y con tope. */
export function validarMotivoSolicitud(
  motivo: unknown,
): { ok: true; motivo: string } | { ok: false; error: string } {
  const t = typeof motivo === "string" ? motivo.trim().replace(/\s+/g, " ") : "";
  if (!t) return { ok: false, error: "Escribe el motivo del cambio para el técnico." };
  if (t.length > MOTIVO_SOLICITUD_MAX) {
    return { ok: false, error: `El motivo no puede pasar de ${MOTIVO_SOLICITUD_MAX} caracteres.` };
  }
  return { ok: true, motivo: t };
}
