import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { hojasAXlsxBase64 } from "../exportar-xlsx.ts";
import {
  TABLA_ALUMNOS,
  TABLA_ETIQUETAS_PERSONALES,
  TABLA_SEGUIMIENTO_MEDICO_ETIQUETAS,
  TABLA_SEGUIMIENTO_MEDICO_VALORES,
} from "../tables.ts";
import { CAMPOS_SEGUIMIENTO_MEDICO } from "./grupos-campos-personales.ts";
import { leerRosterDelCiclo } from "./roster-ciclo.ts";
import { nombreDeFila } from "./roster-ciclo-puro.ts";
import type { EditorSeguimientoMedico } from "./seguimiento-medico-puro.ts";
import {
  leerLibroMedico,
  nombreArchivoPlantillaMedica,
  planLotesImportacion,
  planPlantillaMedica,
  previsualizarImportacionMedica,
  type CampoMedico,
  type EtiquetaMedicaExtra,
  type FormatoPlantillaMedica,
  type HojaLibro,
  type MedicoActual,
  type PrevisualizacionMedica,
} from "./seguimiento-medico-importar-puro.ts";

/**
 * seguimiento-medico-importar.ts — I/O de la subida masiva del seguimiento
 * médico por Excel (Administración escolar, 2026-11-30).
 *
 *   generar     la plantilla en sus tres formatos, desde el padrón del ciclo
 *               operativo (`leerRosterDelCiclo`, por `periodos.id`).
 *   previsualizar  lee el libro y lo cruza con lo guardado. NO escribe.
 *   aplicar     vuelve a leer el libro (nunca se fía de la vista previa del
 *               navegador) y escribe por lotes con `importar_seguimiento_medico`
 *               (supabase/crear-seguimiento-medico-etiquetas.sql): alta de
 *               etiquetas nuevas, datos e historial, cada lote en UNA transacción.
 *
 * Qué es cada columna y qué dice cada celda lo decide el módulo puro. Quién
 * puede hacer esto lo decide la action (`alumno.importar_seguimiento_medico`).
 */

export const ERROR_IMPORTACION_MEDICA_NO_DESPLEGADA =
  "Falta aplicar supabase/crear-seguimiento-medico-etiquetas.sql en Supabase. Sin él no se puede subir el seguimiento médico.";

export type PlantillaMedica =
  | { ok: true; base64: string; nombreArchivo: string; alumnos: number; hojas: number }
  | { ok: false; error: string };

export type ResultadoImportacionMedica =
  | {
      ok: true;
      etiquetasCreadas: number;
      alumnosRevisados: number;
      alumnosConCambios: number;
      /** Lotes aplicados de los planeados; si falta alguno, `error` dice por qué. */
      lotesAplicados: number;
      lotesTotales: number;
      error: string | null;
    }
  | { ok: false; error: string };

const TAMANO_LOTE_LECTURA = 100;
const RPC_IMPORTAR = "importar_seguimiento_medico";

/** El catálogo de etiquetas extra. Sin la tabla, vacío y `desplegado: false`. */
export async function listarEtiquetasMedicasExtra(
  supabase: SupabaseClient,
): Promise<{ ok: true; etiquetas: EtiquetaMedicaExtra[]; desplegado: boolean } | { ok: false; error: string }> {
  const { data, error } = await supabase
    .from(TABLA_SEGUIMIENTO_MEDICO_ETIQUETAS)
    .select("clave, nombre, orden")
    .order("orden", { ascending: true })
    .order("id", { ascending: true });
  if (error) {
    if (tablaAusente(error)) return { ok: true, etiquetas: [], desplegado: false };
    return { ok: false, error: `No se pudieron leer las etiquetas médicas: ${error.message}` };
  }
  return {
    ok: true,
    desplegado: true,
    etiquetas: (data ?? []).map((e) => ({
      clave: String(e.clave),
      nombre: String(e.nombre),
      orden: Number(e.orden) || 0,
    })),
  };
}

/** La plantilla `.xlsx`: alumnos del ciclo con CURP y nombre, celdas médicas vacías. */
export async function generarPlantillaSeguimientoMedico(
  supabase: SupabaseClient,
  formato: FormatoPlantillaMedica,
): Promise<PlantillaMedica> {
  const roster = await leerRosterDelCiclo(supabase);
  if (!roster.ok) return { ok: false, error: roster.error };
  const catalogo = await listarEtiquetasMedicasExtra(supabase);
  if (!catalogo.ok) return catalogo;

  const alumnos = roster.filas.map((f) => ({
    curp: f.curp,
    nombre: nombreDeFila(f),
    grado: f.grado,
    grupo: f.grupo,
    carrera: f.carrera,
  }));
  const hojas = planPlantillaMedica(formato, alumnos, catalogo.etiquetas);
  return {
    ok: true,
    base64: hojasAXlsxBase64(hojas),
    nombreArchivo: nombreArchivoPlantillaMedica(formato, roster.ciclo),
    alumnos: alumnos.length,
    hojas: hojas.length,
  };
}

/** Lee el libro y lo cruza con lo guardado. NO escribe. */
export async function previsualizarImportacionSeguimientoMedico(
  supabase: SupabaseClient,
  hojas: readonly HojaLibro[],
): Promise<PrevisualizacionMedica | { ok: false; error: string }> {
  const r = await analizar(supabase, hojas);
  if (!r.ok) return r;
  return r.previa;
}

/** Vuelve a leer el libro y escribe lo que cambia, lote a lote. */
export async function aplicarImportacionSeguimientoMedico(
  supabase: SupabaseClient,
  hojas: readonly HojaLibro[],
  editor: EditorSeguimientoMedico,
): Promise<ResultadoImportacionMedica> {
  const r = await analizar(supabase, hojas);
  if (!r.ok) return r;
  if (!r.desplegado) return { ok: false, error: ERROR_IMPORTACION_MEDICA_NO_DESPLEGADA };
  if (r.previa.bloqueo) return { ok: false, error: r.previa.bloqueo };
  if (!r.previa.puedeAplicar) return { ok: false, error: "El archivo no cambia nada de lo que ya está guardado." };

  const lotes = planLotesImportacion(r.filasConCambios);
  // Sin alumnos con cambios pero con etiquetas nuevas: un lote vacío las da de alta.
  if (lotes.length === 0) lotes.push([]);

  let etiquetasCreadas = 0;
  let alumnosConCambios = 0;
  let lotesAplicados = 0;
  for (const lote of lotes) {
    const { data, error } = await supabase.rpc(RPC_IMPORTAR, {
      // Todas en cada lote: la función las crea solo si faltan.
      p_etiquetas_nuevas: r.etiquetasNuevas,
      p_filas: lote,
      p_editor_rol: editor.rol,
      p_editor_profesor_id: editor.profesorId,
      p_editor_nombre: editor.nombre,
    });
    if (error) {
      const msg = String(error.message ?? "");
      console.error(`[${RPC_IMPORTAR}]`, msg);
      const texto = /PGRST202|Could not find the function|does not exist/i.test(msg)
        ? ERROR_IMPORTACION_MEDICA_NO_DESPLEGADA
        : "Un grupo de alumnos no se pudo guardar y se deshizo entero. Vuelve a subir el archivo: lo ya guardado no se duplica.";
      if (lotesAplicados === 0) return { ok: false, error: texto };
      return {
        ok: true,
        etiquetasCreadas,
        alumnosRevisados: r.previa.encontrados,
        alumnosConCambios,
        lotesAplicados,
        lotesTotales: lotes.length,
        error: texto,
      };
    }
    const d = (data ?? {}) as { etiquetas_creadas?: unknown; alumnos_con_cambios?: unknown };
    etiquetasCreadas += Number(d.etiquetas_creadas) || 0;
    alumnosConCambios += Number(d.alumnos_con_cambios) || 0;
    lotesAplicados++;
  }

  return {
    ok: true,
    etiquetasCreadas,
    alumnosRevisados: r.previa.encontrados,
    alumnosConCambios,
    lotesAplicados,
    lotesTotales: lotes.length,
    error: null,
  };
}

// ── Helpers privados ───────────────────────────────────────────────────────

async function analizar(supabase: SupabaseClient, hojas: readonly HojaLibro[]) {
  const catalogo = await listarEtiquetasMedicasExtra(supabase);
  if (!catalogo.ok) return catalogo;
  const lectura = leerLibroMedico(hojas, catalogo.etiquetas);
  const actuales = await leerActuales(
    supabase,
    [...new Set(lectura.filas.map((f) => f.curp))],
    catalogo.desplegado,
  );
  if (!actuales.ok) return actuales;
  const { previa, filasConCambios } = previsualizarImportacionMedica(lectura, actuales.mapa);
  if (!catalogo.desplegado && previa.bloqueo === null) {
    previa.bloqueo = ERROR_IMPORTACION_MEDICA_NO_DESPLEGADA;
    previa.puedeAplicar = false;
  }
  return {
    ok: true as const,
    previa,
    filasConCambios,
    etiquetasNuevas: lectura.etiquetasNuevas,
    desplegado: catalogo.desplegado,
  };
}

/** Nombre, columnas fijas y extras de los alumnos que EXISTEN en ALUMNOS. */
async function leerActuales(
  supabase: SupabaseClient,
  curps: readonly string[],
  conExtras: boolean,
): Promise<{ ok: true; mapa: Map<string, MedicoActual> } | { ok: false; error: string }> {
  const mapa = new Map<string, MedicoActual>();
  const columnas = ["CURP", ...CAMPOS_SEGUIMIENTO_MEDICO].map((c) => (c.includes(" ") ? `"${c}"` : c)).join(",");

  for (let i = 0; i < curps.length; i += TAMANO_LOTE_LECTURA) {
    const lote = curps.slice(i, i + TAMANO_LOTE_LECTURA);

    const alumnos = await supabase.from(TABLA_ALUMNOS).select("CURP, NOMBRE, P_APELLIDO, S_APELLIDO").in("CURP", lote);
    if (alumnos.error) return { ok: false, error: `No se pudo leer ALUMNOS: ${alumnos.error.message}` };
    for (const a of alumnos.data ?? []) {
      const curp = String(a.CURP ?? "").trim().toUpperCase();
      const nombre = [a.P_APELLIDO, a.S_APELLIDO, a.NOMBRE]
        .map((x) => String(x ?? "").trim())
        .filter(Boolean)
        .join(" ");
      if (curp) mapa.set(curp, { nombre, fijos: {}, extras: {} });
    }

    const fichas = await supabase.from(TABLA_ETIQUETAS_PERSONALES).select(columnas).in("CURP", lote);
    if (fichas.error) return { ok: false, error: `No se pudo leer el seguimiento médico: ${fichas.error.message}` };
    for (const f of (fichas.data ?? []) as unknown as Record<string, unknown>[]) {
      const actual = mapa.get(String(f.CURP ?? "").trim().toUpperCase());
      if (!actual) continue;
      for (const campo of CAMPOS_SEGUIMIENTO_MEDICO) {
        actual.fijos[campo as CampoMedico] = f[campo] == null ? null : String(f[campo]);
      }
    }

    if (!conExtras) continue;
    const valores = await supabase
      .from(TABLA_SEGUIMIENTO_MEDICO_VALORES)
      .select(`curp, valor, ${TABLA_SEGUIMIENTO_MEDICO_ETIQUETAS}(clave)`)
      .in("curp", lote);
    if (valores.error) return { ok: false, error: `No se pudieron leer las etiquetas médicas: ${valores.error.message}` };
    for (const v of (valores.data ?? []) as unknown as {
      curp: string;
      valor: string;
      seguimiento_medico_etiquetas: { clave: string } | { clave: string }[] | null;
    }[]) {
      const actual = mapa.get(String(v.curp ?? "").trim().toUpperCase());
      const rel = v.seguimiento_medico_etiquetas;
      const clave = (Array.isArray(rel) ? rel[0] : rel)?.clave;
      if (actual && clave) actual.extras[clave] = v.valor;
    }
  }
  return { ok: true, mapa };
}

function tablaAusente(error: { code?: string; message?: string }): boolean {
  return error.code === "PGRST205" || /does not exist|Could not find the table/i.test(String(error.message ?? ""));
}
