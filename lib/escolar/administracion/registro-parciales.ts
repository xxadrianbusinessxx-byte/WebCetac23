/**
 * registro-parciales.ts — lecturas y escrituras del registro de calificaciones
 * por parcial (PROMPT AD, 2026-11-26).
 *
 * Aquí solo se JUNTA: el ciclo, sus grupos y parciales y quién está inscrito
 * dónde, para que `registro-parciales-puro.ts` decida; y luego se escribe UNA
 * hoja con la RPC `cargar_registro_parciales`, que es transaccional.
 *
 * No autoriza: quien llama ya pasó `exigir()` y, para la vista, decidió el
 * alcance con `resolverAccesoAlumno` + `alcanceVistaBoleta`.
 *
 * ── Si el SQL no está aplicado ─────────────────────────────────────────────
 * Sin las tablas, PostgREST responde PGRST205 (y PGRST202 sin la función). El
 * análisis sigue funcionando, porque no las necesita. Cargar avisa qué archivo
 * falta ejecutar, y la familia ve «aún no está disponible».
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { buscarAlumnoPorCurp, nombreCompletoAlumno } from "../alumno/alumnos.ts";
import { leerNumeroControl } from "../alumno/numero-control.ts";
import { resolverIdentidadAlumnoInscripcion } from "../asistencia/asistencias.ts";
import { obtenerProfesoresPorIds } from "../catalogo/asignaciones-profesor.ts";
import { nombreProfesor } from "../catalogo/profesores.ts";
// PROMPT AG: el diseño de la hoja viaja dentro de la respuesta (decisión 14).
import { plantillaVigente } from "../plantilla/plantilla-vista.ts";
import type { PlantillaVista } from "../plantilla/plantilla-vista-puro.ts";
import { TABLA_INSCRIPCIONES_ALUMNO, TABLA_REGISTRO_PARCIALES, TABLA_REGISTRO_PARCIALES_CARGAS } from "../tables.ts";
import { cicloDeBoletas, leerActivacionesVigentes } from "./boleta.ts";
import {
  activacionesDe,
  activacionQueAplica,
  etiquetaGrupoBoleta,
  fechaCortaPlantel,
  type AlcanceVista,
} from "./boleta-puro.ts";
import {
  analizarHoja,
  analizarLibro,
  armarRegistro,
  AVISO_REGISTRO_NO_DISPONIBLE,
  hojaCargable,
  parcialesVisibles,
  resumenCarga,
  type ContextoAnalisis,
  type HojaLibro,
  type NotaGuardada,
  type ParcialRegistro,
  type RegistroArmado,
  type ResultadoHoja,
} from "./registro-parciales-puro.ts";

const SQL_PENDIENTE =
  "Falta aplicar supabase/crear-registro-parciales.sql en Supabase: sin eso no se puede cargar el registro.";
const TAMANO_PAGINA = 1000;

function esEsquemaPendiente(error: { code?: string } | null): boolean {
  return Boolean(error) && ["PGRST205", "PGRST202", "42P01", "42883"].includes(error?.code ?? "");
}

/* ── El contexto del análisis ───────────────────────────────────────────── */

type ContextoCiclo =
  | { ok: true; periodo: { id: string; nombre: string }; ctx: ContextoAnalisis }
  | { ok: false; error: string };

/**
 * Grupos y parciales del ciclo operativo y las CURPs inscritas en cada grupo:
 * con eso el puro decide el libro entero. Las inscripciones salen en UNA consulta
 * paginada sobre todos los grupos, no en una por hoja ni por alumno.
 */
export async function contextoAnalisis(supabase: SupabaseClient): Promise<ContextoCiclo> {
  const ciclo = await cicloDeBoletas(supabase);
  if (!ciclo.ok) return ciclo;
  const ids = ciclo.grupos.map((g) => g.id);
  const inscritas = new Map<string, Set<string>>(ids.map((id) => [id, new Set<string>()]));
  for (let desde = 0; ids.length > 0; desde += TAMANO_PAGINA) {
    const { data, error } = await supabase
      .from(TABLA_INSCRIPCIONES_ALUMNO)
      .select("curp, grupo_id")
      .in("grupo_id", ids)
      .eq("activo", true)
      .order("id")
      .range(desde, desde + TAMANO_PAGINA - 1);
    if (error) return { ok: false, error: "No se pudieron leer las inscripciones del ciclo." };
    for (const r of (data ?? []) as { curp: string; grupo_id: string }[]) {
      inscritas.get(r.grupo_id)?.add(String(r.curp ?? "").trim().toUpperCase());
    }
    if (!data || data.length < TAMANO_PAGINA) break;
  }
  const parciales: ParcialRegistro[] = ciclo.parciales.map((p) => ({ id: p.id, numero: p.numero, nombre: p.nombre }));
  return { ok: true, periodo: ciclo.periodo, ctx: { grupos: ciclo.grupos, parciales, inscritas } };
}

/* ── Previsualizar ──────────────────────────────────────────────────────── */

/** Lo que ve dirección de cada hoja. Sin las filas: viajan otra vez al confirmar. */
export type HojaPrevia = Omit<ResultadoHoja, "filas"> & { notas: number; cargable: boolean };

export type Previsualizacion =
  | { ok: true; periodo: string; hojas: HojaPrevia[] }
  | { ok: false; error: string };

const sinFilas = (r: ResultadoHoja): HojaPrevia => {
  const { filas, ...resto } = r;
  return { ...resto, notas: filas.length, cargable: hojaCargable(r) };
};

/** No escribe nada: analiza el libro entero contra el ciclo operativo. */
export async function previsualizarLibro(supabase: SupabaseClient, hojas: readonly HojaLibro[]): Promise<Previsualizacion> {
  const c = await contextoAnalisis(supabase);
  if (!c.ok) return c;
  const r = analizarLibro(hojas, c.ctx);
  if (!r.ok) return r;
  return { ok: true, periodo: c.periodo.nombre, hojas: r.hojas.map(sinFilas) };
}

/* ── Cargar una hoja ────────────────────────────────────────────────────── */

export type ResultadoCarga = { ok: true; mensaje: string; hoja: HojaPrevia } | { ok: false; error: string };

/**
 * Vuelve a ANALIZAR la hoja que mandó el navegador (nunca se fía de la
 * previsualización) y, si sale ✓ o ⚠, la escribe con una sola llamada a la RPC.
 * `por` es `PROFESORES.ID` de la sesión.
 */
export async function cargarHoja(
  supabase: SupabaseClient,
  hoja: HojaLibro,
  archivo: string,
  por: number | null,
): Promise<ResultadoCarga> {
  const c = await contextoAnalisis(supabase);
  if (!c.ok) return c;
  const r = analizarHoja(hoja, c.ctx);
  if (r.estado === "error" || !r.grupo) {
    return { ok: false, error: r.errores[0] ?? "La hoja tiene errores: corrígela y vuelve a subir el libro." };
  }
  if (!hojaCargable(r)) return { ok: false, error: "La hoja no trae ninguna calificación." };

  const { error } = await supabase.rpc("cargar_registro_parciales", {
    p_periodo: c.periodo.id,
    p_grupo: r.grupo.id,
    p_por: por,
    p_archivo: archivo,
    p_hoja: hoja.nombre,
    p_alumnos: r.alumnos,
    p_filas: r.filas.map((f) => ({
      evaluacion_id: f.evaluacionId,
      curp: f.curp,
      materia: f.materia,
      orden: f.orden,
      socioemocional: f.socioemocional,
      valor: f.valor,
      texto: f.texto,
    })),
  });
  if (error) {
    if (esEsquemaPendiente(error)) return { ok: false, error: SQL_PENDIENTE };
    return { ok: false, error: error.message || "No se pudo cargar la hoja." };
  }
  return {
    ok: true,
    mensaje: `${r.grupo.etiqueta}: hoja cargada (${resumenCarga({ alumnos: r.alumnos, notas: r.filas.length })}).`,
    hoja: sinFilas(r),
  };
}

/* ── El recibo ──────────────────────────────────────────────────────────── */

export type CargaReciente = { grupoId: string; grupo: string; fecha: string; por: string; resumen: string; archivo: string };

export type UltimasCargas =
  | { ok: true; esquema: boolean; cargas: CargaReciente[] }
  | { ok: false; error: string };

/** La ÚLTIMA carga de cada grupo del ciclo, para que dirección sepa qué hay. */
export async function ultimasCargas(supabase: SupabaseClient): Promise<UltimasCargas> {
  const ciclo = await cicloDeBoletas(supabase);
  if (!ciclo.ok) return ciclo;
  const { data, error } = await supabase
    .from(TABLA_REGISTRO_PARCIALES_CARGAS)
    .select("grupo_id, archivo, cargada_por, cargada_en, alumnos, notas")
    .eq("periodo_id", ciclo.periodo.id)
    .order("cargada_en", { ascending: false })
    .limit(500);
  if (error) {
    if (esEsquemaPendiente(error)) return { ok: true, esquema: false, cargas: [] };
    return { ok: false, error: "No se pudieron leer las cargas del registro." };
  }
  type Fila = { grupo_id: string; archivo: string; cargada_por: number | null; cargada_en: string; alumnos: number; notas: number };
  const ultimas = new Map<string, Fila>();
  for (const f of (data ?? []) as Fila[]) if (!ultimas.has(f.grupo_id)) ultimas.set(f.grupo_id, f);
  const profesores = await obtenerProfesoresPorIds(
    supabase,
    [...ultimas.values()].map((f) => Number(f.cargada_por)),
  );
  const etiqueta = new Map(ciclo.grupos.map((g) => [g.id, etiquetaGrupoBoleta(g)]));
  const cargas = [...ultimas.values()]
    .map((f) => {
      const p = profesores.get(Number(f.cargada_por));
      return {
        grupoId: f.grupo_id,
        grupo: etiqueta.get(f.grupo_id) ?? "Grupo fuera del ciclo",
        fecha: fechaCortaPlantel(f.cargada_en),
        por: p ? nombreProfesor(p) : "Dirección",
        resumen: resumenCarga(f),
        archivo: f.archivo,
      };
    })
    .sort((a, b) => a.grupo.localeCompare(b.grupo, "es", { numeric: true }));
  return { ok: true, esquema: true, cargas };
}

/* ── El registro de un alumno ───────────────────────────────────────────── */

export type VistaRegistro =
  | {
      ok: true;
      disponible: true;
      registro: RegistroArmado;
      /** Para el personal: ¿la familia ya lo ve?, y hasta qué parcial. */
      activado: boolean;
      hastaActivado: string | null;
      personal: boolean;
      /** PROMPT AG: el diseño de la hoja, ya resuelto (plantel > predeterminada). */
      plantilla: PlantillaVista;
      /** El botón «Editar diseño» solo con `plantilla.editar` (decisión 14). */
      puedeEditarPlantilla: boolean;
    }
  | { ok: true; disponible: false; mensaje: string }
  | { ok: false; error: string };

/**
 * El registro de un alumno. La familia lo ve solo con una activación del
 * documento «registro_parciales» que la cubra, y solo hasta su parcial; el
 * personal lo ve siempre, completo.
 */
export async function registroDeAlumno(
  supabase: SupabaseClient,
  curp: string,
  opciones: { alcance: AlcanceVista; puedeEditarPlantilla: boolean },
): Promise<VistaRegistro> {
  const familia = opciones.alcance === "familia";
  const noDisponible: VistaRegistro = { ok: true, disponible: false, mensaje: AVISO_REGISTRO_NO_DISPONIBLE };
  const sinRegistro = (error: string): VistaRegistro => (familia ? noDisponible : { ok: false, error });

  const [alumno, numeroControl, identidad, ciclo, plantilla] = await Promise.all([
    buscarAlumnoPorCurp(supabase, curp),
    leerNumeroControl(supabase, curp),
    resolverIdentidadAlumnoInscripcion(supabase, curp),
    cicloDeBoletas(supabase),
    // PROMPT AG — el diseño de la hoja, en paralelo con los datos (decisión 14).
    plantillaVigente(supabase, { vista: "registro" }),
  ]);
  if (!alumno) return { ok: false, error: "No hay ningún alumno con esa CURP." };
  if (!ciclo.ok) return sinRegistro(ciclo.error);
  if (!identidad.ok) return sinRegistro(identidad.error);
  const { grado, grupo, carrera, grupoId, periodoId } = identidad.identidad;
  if (periodoId && periodoId !== ciclo.periodo.id) {
    return sinRegistro("La inscripción del alumno pertenece a un periodo distinto del operativo.");
  }

  const parciales: ParcialRegistro[] = ciclo.parciales.map((p) => ({ id: p.id, numero: p.numero, nombre: p.nombre }));
  const [{ activas }, notasLeidas] = await Promise.all([
    leerActivacionesVigentes(supabase, ciclo.periodo.id),
    supabase
      .from(TABLA_REGISTRO_PARCIALES)
      .select("evaluacion_id, materia, orden, socioemocional, valor, texto")
      .eq("curp", alumno.CURP)
      .eq("periodo_id", ciclo.periodo.id)
      .limit(2000),
  ]);
  const aplica = activacionQueAplica(activacionesDe(activas, "registro_parciales"), { grado, grupoId });
  const tope = aplica ? (parciales.find((p) => p.id === aplica.evaluacionId) ?? null) : null;
  if (familia && !tope) return noDisponible;

  if (notasLeidas.error) {
    if (esEsquemaPendiente(notasLeidas.error)) return familia ? noDisponible : { ok: false, error: SQL_PENDIENTE };
    return sinRegistro("No se pudo leer el registro del alumno.");
  }
  type Fila = { evaluacion_id: string; materia: string; orden: number; socioemocional: boolean; valor: number | null; texto: string | null };
  const notas: NotaGuardada[] = ((notasLeidas.data ?? []) as Fila[]).map((n) => ({
    evaluacionId: n.evaluacion_id,
    materia: n.materia,
    orden: n.orden,
    socioemocional: n.socioemocional,
    valor: n.valor,
    texto: n.texto,
  }));

  const registro = armarRegistro({
    nombre: nombreCompletoAlumno(alumno),
    curp: alumno.CURP,
    numeroControl,
    grado,
    grupo,
    carrera,
    periodoNombre: ciclo.periodo.nombre,
    parciales: parcialesVisibles(parciales, familia ? tope : null),
    hasta: familia ? (tope?.nombre ?? null) : null,
    notas,
  });
  if (familia && registro.vacio) return noDisponible;
  return {
    ok: true,
    disponible: true,
    registro,
    activado: Boolean(tope),
    hastaActivado: tope?.nombre ?? null,
    personal: !familia,
    plantilla,
    puedeEditarPlantilla: opciones.puedeEditarPlantilla,
  };
}
