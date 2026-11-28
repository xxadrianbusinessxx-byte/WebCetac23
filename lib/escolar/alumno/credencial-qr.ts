/**
 * credencial-qr.ts — I/O de la credencial con QR del alumno (PROMPT AE, Parte B).
 *
 * La clave la decide `credencial-qr-puro.ts`; aquí solo se lee y se escribe:
 *   · `asegurarCredenciales` — crea la credencial ACTIVA de cada CURP que aún no
 *     tenga una (RPC `asegurar_credenciales_alumnos`: el índice único es parcial
 *     y PostgREST no sabe apuntarle). Se usa en lote: el paquete del pase de lista
 *     la llama para todo el plantel de una vez, nunca 1×N.
 *   · `credencialDeAlumno` — lo que se imprime: clave, nombre, grado, grupo, carrera.
 *   · `regenerarCredencial` — revoca la activa y crea otra (RPC
 *     `regenerar_credencial_alumno`, una sola transacción).
 *
 * Sobre QUIÉN se puede pedir cada cosa lo decide la action con `exigir()` y
 * `resolverAccesoAlumno`; este módulo confía en la CURP que recibe.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { TABLA_ALUMNO_CREDENCIALES } from "../tables.ts";
import { buscarAlumnoPorCurp, nombreCompletoAlumno } from "./alumnos.ts";
import { resolverGrupoAlumno } from "../catalogo/catalogo-academico-resolucion.ts";
import {
  LARGO_CUERPO,
  claveDesdeValores,
  planCredencialesFaltantes,
  rotuloGrupoCredencial,
} from "./credencial-qr-puro.ts";

export type CredencialAlumno = {
  clave: string;
  curp: string;
  nombre: string;
  /** «1RO A · RH», o vacío si el alumno no tiene inscripción activa. */
  grupo: string;
  /** Nombre del ciclo operativo de la inscripción, o vacío. */
  ciclo: string;
  emitidaEn: string;
};

export type ResultadoCredencial =
  | { ok: true; credencial: CredencialAlumno }
  | { ok: false; error: string };

/** Lote máximo por consulta `in (...)`: la URL de PostgREST tiene límite. */
const LOTE_IN = 150;

/** Mensaje cuando el SQL del PROMPT AE no está aplicado (404 de PostgREST). */
export const ERROR_SIN_ESQUEMA_CREDENCIALES =
  "Las credenciales todavía no están disponibles: falta aplicar el esquema del pase de lista (crear-pase-lista-qr.sql).";

/** Clave nueva con aleatoriedad criptográfica. */
export function generarClaveAleatoria(): string {
  const valores = new Uint8Array(LARGO_CUERPO);
  globalThis.crypto.getRandomValues(valores);
  return claveDesdeValores(valores);
}

function esFaltaEsquema(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === "PGRST205" || error.code === "42P01" || /does not exist|schema cache/i.test(error.message ?? "");
}

/** Credenciales activas de un conjunto de CURPs: curp → clave. En lotes. */
export async function clavesActivasDe(
  supabase: SupabaseClient,
  curps: readonly string[],
): Promise<{ ok: true; porCurp: Map<string, string> } | { ok: false; error: string }> {
  const unicas = [...new Set(curps.map((c) => c.trim().toUpperCase()).filter(Boolean))];
  const porCurp = new Map<string, string>();
  for (let i = 0; i < unicas.length; i += LOTE_IN) {
    const lote = unicas.slice(i, i + LOTE_IN);
    const { data, error } = await supabase
      .from(TABLA_ALUMNO_CREDENCIALES)
      .select("curp, clave")
      .eq("activa", true)
      .in("curp", lote);
    if (error) {
      return { ok: false, error: esFaltaEsquema(error) ? ERROR_SIN_ESQUEMA_CREDENCIALES : error.message };
    }
    for (const r of (data ?? []) as { curp: string; clave: string }[]) porCurp.set(r.curp, r.clave);
  }
  return { ok: true, porCurp };
}

/**
 * Garantiza que cada CURP tenga credencial activa y devuelve curp → clave.
 * Si el lote choca con una clave ya usada (improbable: 32^8), se reintenta una vez
 * con claves nuevas; la RPC salta a quien ya tenga la suya.
 */
export async function asegurarCredenciales(
  supabase: SupabaseClient,
  curps: readonly string[],
): Promise<{ ok: true; porCurp: Map<string, string> } | { ok: false; error: string }> {
  for (let intento = 0; intento < 2; intento++) {
    const leidas = await clavesActivasDe(supabase, curps);
    if (!leidas.ok) return leidas;
    const plan = planCredencialesFaltantes(
      curps,
      new Set(leidas.porCurp.keys()),
      new Set(leidas.porCurp.values()),
      generarClaveAleatoria,
    );
    if (plan.length === 0) return leidas;
    const { error } = await supabase.rpc("asegurar_credenciales_alumnos", { p_filas: plan });
    if (!error) {
      const finales = await clavesActivasDe(supabase, curps);
      return finales;
    }
    if (esFaltaEsquema(error) || error.code === "PGRST202") {
      return { ok: false, error: ERROR_SIN_ESQUEMA_CREDENCIALES };
    }
    // 23505 = clave repetida: otra vuelta con claves nuevas.
    if (error.code !== "23505") return { ok: false, error: error.message };
  }
  return { ok: false, error: "No se pudo generar la credencial. Inténtalo de nuevo." };
}

async function armarCredencial(
  supabase: SupabaseClient,
  curp: string,
  clave: string,
  emitidaEn: string,
): Promise<CredencialAlumno> {
  const [alumno, grupo] = await Promise.all([
    buscarAlumnoPorCurp(supabase, curp),
    resolverGrupoAlumno(supabase, curp),
  ]);
  return {
    clave,
    curp,
    nombre: alumno ? nombreCompletoAlumno(alumno) : curp,
    grupo: grupo
      ? rotuloGrupoCredencial(grupo.grupo.grado, grupo.grupo.nombre, grupo.carrera?.clave ?? null)
      : "",
    ciclo: grupo?.periodo.nombre ?? "",
    emitidaEn,
  };
}

/** La credencial activa del alumno; la crea si aún no tiene. */
export async function credencialDeAlumno(
  supabase: SupabaseClient,
  curp: string,
): Promise<ResultadoCredencial> {
  const c = curp.trim().toUpperCase();
  if (!c) return { ok: false, error: "Falta la CURP del alumno." };
  const asegurada = await asegurarCredenciales(supabase, [c]);
  if (!asegurada.ok) return asegurada;
  const { data, error } = await supabase
    .from(TABLA_ALUMNO_CREDENCIALES)
    .select("clave, emitida_en")
    .eq("curp", c)
    .eq("activa", true)
    .maybeSingle();
  if (error || !data) return { ok: false, error: error?.message ?? "No se encontró la credencial." };
  const fila = data as { clave: string; emitida_en: string };
  return { ok: true, credencial: await armarCredencial(supabase, c, fila.clave, fila.emitida_en) };
}

/** Revoca la credencial activa y emite otra. La anterior deja de registrar a nadie. */
export async function regenerarCredencial(
  supabase: SupabaseClient,
  curp: string,
  porProfesorId: number | null,
): Promise<ResultadoCredencial> {
  const c = curp.trim().toUpperCase();
  if (!c) return { ok: false, error: "Falta la CURP del alumno." };
  const alumno = await buscarAlumnoPorCurp(supabase, c);
  if (!alumno) return { ok: false, error: "No existe un alumno con esa CURP." };
  for (let intento = 0; intento < 2; intento++) {
    const clave = generarClaveAleatoria();
    const { error } = await supabase.rpc("regenerar_credencial_alumno", {
      p_curp: c,
      p_clave: clave,
      p_por: porProfesorId,
    });
    if (!error) {
      return { ok: true, credencial: await armarCredencial(supabase, c, clave, new Date().toISOString()) };
    }
    if (esFaltaEsquema(error) || error.code === "PGRST202") {
      return { ok: false, error: ERROR_SIN_ESQUEMA_CREDENCIALES };
    }
    if (error.code !== "23505") return { ok: false, error: error.message };
  }
  return { ok: false, error: "No se pudo regenerar la credencial. Inténtalo de nuevo." };
}
