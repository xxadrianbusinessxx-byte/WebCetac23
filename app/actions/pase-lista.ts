"use server";

/**
 * pase-lista.ts — la app de pase de lista con QR (PROMPT AE, Parte D).
 * Autorizar → validar → delegar. Las dos exigen `asistencia.pase_qr`, que solo
 * tiene el maestro: Servicio Escolar y el directivo siguen subiendo por Excel.
 *
 * El profesor es `PROFESORES.ID` de la SESIÓN, nunca del cliente. El cliente
 * solo manda claves QR, la materia, la fecha y el bloque; la CURP la resuelve
 * el servidor.
 */
import { exigir } from "@/lib/auth/exigir";
import { createClient } from "@/lib/supabase/server";
import { esUuid } from "@/lib/escolar/asistencia/atribucion-profesor";
import {
  paqueteDelDia,
  subirPaseLista,
  type PaqueteDelDia,
  type ResultadoSubida,
} from "@/lib/escolar/asistencia/pase-lista";
import { leerEntrada } from "@/lib/validacion/leer-form-data";
import { esquemaSubirPaseLista } from "@/lib/validacion/esquemas-puro";

const SIN_PERMISO = { ok: false, error: "La app de pase de lista es solo para profesores." } as const;
const SIN_ID =
  "Tu sesión no incluye la identidad de profesor (PROFESORES.ID). Vuelve a iniciar sesión.";

const idProfesor = (x: unknown): number | null => {
  const n = Number(x);
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** Lo que el celular guarda para pasar lista sin red. Sin CURPs. */
export async function actionPaqueteDelDia(): Promise<
  { ok: true; paquete: PaqueteDelDia } | { ok: false; error: string }
> {
  const g = await exigir("asistencia.pase_qr");
  if (!g.ok || !g.sesion) return SIN_PERMISO;
  const profesorId = idProfesor(g.sesion.profesorId);
  if (!profesorId) return { ok: false, error: SIN_ID };
  try {
    return await paqueteDelDia(await createClient(), profesorId);
  } catch (err) {
    console.error("[pase-lista] actionPaqueteDelDia", err);
    return { ok: false, error: "No se pudo preparar el paquete del día. Inténtalo de nuevo." };
  }
}

/** Sube un bloque del pase de lista. Reintentar con el mismo `loteId` no duplica. */
export async function actionSubirPaseLista(entrada: unknown): Promise<ResultadoSubida> {
  const g = await exigir("asistencia.pase_qr");
  if (!g.ok || !g.sesion) return SIN_PERMISO;
  const profesorId = idProfesor(g.sesion.profesorId);
  if (!profesorId) return { ok: false, error: SIN_ID };
  const e = leerEntrada(esquemaSubirPaseLista, entrada);
  if (!e.ok) return { ok: false, error: e.error };
  if (!esUuid(e.datos.loteId) || !esUuid(e.datos.grupoMateriaId)) {
    return { ok: false, error: "El pase de lista no es válido. Recarga la app." };
  }
  try {
    return await subirPaseLista(await createClient(), profesorId, e.datos);
  } catch (err) {
    console.error("[pase-lista] actionSubirPaseLista", err);
    return { ok: false, error: "No se pudo guardar el pase de lista. Quedó en la cola; se reintentará." };
  }
}
