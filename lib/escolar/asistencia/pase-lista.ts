/**
 * pase-lista.ts — I/O del pase de lista con QR (PROMPT AE, Parte D).
 *
 * Dos operaciones, las dos con el profesor de la SESIÓN (`PROFESORES.ID`):
 *
 *   · `paqueteDelDia` — lo que el celular guarda para trabajar sin red
 *     (decisión 10): sus materias PROPIAS con los bloques del horario por día,
 *     los días de clase de los parciales activos, los bloques ya registrados y el
 *     mapa `clave QR → { nombre, grupo }` de TODO el plantel (un QR de otro grupo
 *     se reconoce sin red). **Sin CURPs**: el teléfono nunca las guarda. Las
 *     credenciales que falten se crean aquí, en lote.
 *
 *   · `subirPaseLista` — un bloque: valida el día (puro), resuelve claves → CURP
 *     solo entre credenciales activas, marca los nuevos fuera de escuela, detecta
 *     el conflicto con Excel, arma el plan (puro) y lo escribe con la RPC
 *     `registrar_pase_lista` (bloques → clases → asistencias en UNA transacción).
 *     El `loteId` del celular hace idempotente el reintento.
 *
 * Fuentes únicas (R6): alumno→grupo por `inscripciones_alumno`; ciclo por
 * `periodos.id`; calendario por `obtenerCalendarioDePeriodo`; dueño por
 * `asignaciones_profesor`. Sin consultas 1×N por alumno.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  TABLA_ALUMNO_CREDENCIALES,
  TABLA_ASIGNACIONES_PROFESOR,
  TABLA_ASISTENCIA_ALUMNOS,
  TABLA_ASISTENCIA_BLOQUES,
  TABLA_CARRERAS,
  TABLA_GRUPO_MATERIAS,
  TABLA_GRUPOS,
  TABLA_INSCRIPCIONES_ALUMNO,
} from "../tables.ts";
import { resolverOperativoConParciales } from "../ciclo/evaluaciones.ts";
import { obtenerCalendarioDePeriodo } from "../ciclo/calendario.ts";
import { obtenerBloquesHorario } from "../horario/horario-semanal.ts";
import { listarNombresCompletosPorCurp } from "../alumno/alumnos.ts";
import { asegurarCredenciales } from "../alumno/credencial-qr.ts";
import { normalizarClave } from "../alumno/credencial-qr-puro.ts";
import { marcarFueraDeEscuela, marcasActivasDe } from "../alumno/fuera-de-escuela.ts";
import { listarGruposMateriasParaAsignacion } from "../catalogo/asignaciones-profesor.ts";
import { hoyEnElPlantel } from "../administracion/hora-plantel-puro.ts";
import {
  bloquesDeMateriaEnDia,
  bloquesDeMateriaPorDia,
  clavePase,
  hayConflictoConExcel,
  planPaseLista,
  validarDiaPaseLista,
  type BloqueHorarioPase,
  type InscritoPase,
  type MateriaCatalogoPase,
  type ResumenPase,
} from "./pase-lista-puro.ts";

// ── Tipos ──────────────────────────────────────────────────────────────────

export type MateriaPaquete = {
  grupoMateriaId: string;
  grupoId: string;
  /** «1RO A RH». */
  grupo: string;
  materia: string;
  /** Día de la semana → bloques de la materia ese día. */
  bloquesPorDia: Record<string, { inicio: string; fin: string }[]>;
};

export type AlumnoPaquete = {
  clave: string;
  nombre: string;
  grupoId: string;
  grupo: string;
  fueraDeEscuela: boolean;
};

export type PaqueteDelDia = {
  generadoEn: string;
  hoy: string;
  ciclo: string;
  parciales: { id: string; nombre: string; inicio: string; fin: string }[];
  /** Fechas (YYYY-MM-DD) de clase dentro de los parciales activos. */
  diasClase: string[];
  materias: MateriaPaquete[];
  alumnos: AlumnoPaquete[];
  /** Bloques ya registrados con QR: `grupoMateriaId|fecha` → [bloques]. */
  registrados: Record<string, number[]>;
  /**
   * Quiénes quedaron PRESENTES en cada bloque ya registrado:
   * `grupoMateriaId|fecha|bloque` → claves QR (nunca CURPs). Con esto «Continuar
   * escaneo» arranca contando a los que ya estaban.
   */
  presentesPorBloque: Record<string, string[]>;
};

export type EntradaSubida = {
  loteId: string;
  grupoMateriaId: string;
  fecha: string;
  bloque: number;
  /** Claves QR presentes (escaneadas o marcadas a mano). */
  presentes: string[];
  /** Claves QR que el profesor marcó como fuera de escuela en este pase. */
  fueraDeEscuela: string[];
  reemplazar: boolean;
};

export type ResultadoSubida =
  | {
      ok: true;
      resumen: ResumenPase & { clavesDesconocidas: number; regresaronNombres: string[] };
    }
  | { ok: false; error: string; conflicto?: { fecha: string; filas: number } };

// ── Helpers de lectura ─────────────────────────────────────────────────────

type GrupoInfo = { id: string; grado: string; nombre: string; carrera: string; etiqueta: string };

async function gruposDelPeriodo(supabase: SupabaseClient, periodoId: string): Promise<Map<string, GrupoInfo>> {
  const { data } = await supabase
    .from(TABLA_GRUPOS)
    .select("id, grado, nombre, carrera_id")
    .eq("periodo_id", periodoId)
    .eq("activo", true);
  const filas = (data ?? []) as { id: string; grado: string; nombre: string; carrera_id: string | null }[];
  const carreraIds = [...new Set(filas.map((f) => f.carrera_id).filter((x): x is string => Boolean(x)))];
  const carreras = new Map<string, string>();
  if (carreraIds.length) {
    const { data: cs } = await supabase.from(TABLA_CARRERAS).select("id, clave").in("id", carreraIds);
    for (const c of (cs ?? []) as { id: string; clave: string }[]) carreras.set(c.id, c.clave);
  }
  return new Map(
    filas.map((f) => {
      const carrera = f.carrera_id ? (carreras.get(f.carrera_id) ?? "") : "";
      return [f.id, { id: f.id, grado: f.grado, nombre: f.nombre, carrera, etiqueta: `${f.grado} ${f.nombre}${carrera ? ` ${carrera}` : ""}` }];
    }),
  );
}

/** Inscripciones activas de unos grupos: curp → grupoId. Una consulta. */
async function inscritosDeGrupos(supabase: SupabaseClient, grupoIds: readonly string[]): Promise<Map<string, string>> {
  const mapa = new Map<string, string>();
  if (grupoIds.length === 0) return mapa;
  const { data } = await supabase
    .from(TABLA_INSCRIPCIONES_ALUMNO)
    .select("curp, grupo_id")
    .eq("activo", true)
    .in("grupo_id", [...grupoIds])
    .limit(5000);
  for (const r of (data ?? []) as { curp: string; grupo_id: string }[]) {
    mapa.set(r.curp.trim().toUpperCase(), r.grupo_id);
  }
  return mapa;
}

/** Nombres por CURP en lotes (la URL de PostgREST tiene límite). */
async function nombresPorCurp(supabase: SupabaseClient, curps: readonly string[]): Promise<Map<string, string>> {
  const mapa = new Map<string, string>();
  for (let i = 0; i < curps.length; i += 150) {
    const parte = await listarNombresCompletosPorCurp(supabase, curps.slice(i, i + 150));
    for (const [k, v] of parte) mapa.set(k, v);
  }
  return mapa;
}

/** Materia del catálogo de cada grupo_materia (para casar con el horario). */
async function materiasDeGrupoMaterias(
  supabase: SupabaseClient,
  ids: readonly string[],
): Promise<Map<string, { grupoId: string; materia: MateriaCatalogoPase }>> {
  const mapa = new Map<string, { grupoId: string; materia: MateriaCatalogoPase }>();
  if (ids.length === 0) return mapa;
  const { data } = await supabase
    .from(TABLA_GRUPO_MATERIAS)
    .select("id, grupo_id, materias(id, clave, nombre)")
    .in("id", [...ids]);
  for (const r of (data ?? []) as unknown as {
    id: string;
    grupo_id: string;
    materias: MateriaCatalogoPase | MateriaCatalogoPase[] | null;
  }[]) {
    const m = Array.isArray(r.materias) ? r.materias[0] : r.materias;
    if (m) mapa.set(r.id, { grupoId: r.grupo_id, materia: m });
  }
  return mapa;
}

// ── Paquete del día ────────────────────────────────────────────────────────

/** Filas por página al leer los bloques ya registrados (tope de PostgREST: 1000). */
const TAMANO_PAGINA_BLOQUES = 1000;

export async function paqueteDelDia(
  supabase: SupabaseClient,
  profesorId: number,
): Promise<{ ok: true; paquete: PaqueteDelDia } | { ok: false; error: string }> {
  const op = await resolverOperativoConParciales(supabase, { cache: true });
  if (!op.ok) return { ok: false, error: op.error };
  const parcialesActivos = op.parciales.filter((p) => p.activo !== false && p.fecha_inicio && p.fecha_fin);

  const [oferta, grupos, calendario] = await Promise.all([
    listarGruposMateriasParaAsignacion(supabase),
    gruposDelPeriodo(supabase, op.periodoId),
    obtenerCalendarioDePeriodo(supabase, op.periodoId, op.periodoNombre, { cache: true }),
  ]);
  if (!Array.isArray(oferta)) return oferta;
  const propias = oferta.filter((m) => m.periodoId === op.periodoId && m.profesorActual?.id === profesorId);
  const catalogo = await materiasDeGrupoMaterias(supabase, propias.map((m) => m.grupoMateriaId));

  // Horario: una consulta por grupo propio (pocos), nunca por alumno.
  const gruposPropios = [...new Set(propias.map((m) => m.grupoId).filter((x): x is string => Boolean(x)))];
  const horarios = new Map<string, BloqueHorarioPase[]>();
  await Promise.all(
    gruposPropios.map(async (gid) => {
      horarios.set(gid, await obtenerBloquesHorario(supabase, { periodoId: op.periodoId, grupoId: gid }));
    }),
  );
  const materias: MateriaPaquete[] = propias.flatMap((m) => {
    const cat = catalogo.get(m.grupoMateriaId);
    if (!cat || !m.grupoId) return [];
    return [
      {
        grupoMateriaId: m.grupoMateriaId,
        grupoId: m.grupoId,
        grupo: m.descripcion,
        materia: m.materiaNombre,
        bloquesPorDia: bloquesDeMateriaPorDia(horarios.get(m.grupoId) ?? [], cat.materia),
      },
    ];
  });

  // Todo el plantel del ciclo: claves (se crean las que falten), nombres, marcas.
  const inscritos = await inscritosDeGrupos(supabase, [...grupos.keys()]);
  const curps = [...inscritos.keys()];
  const [claves, nombres, marcas] = await Promise.all([
    asegurarCredenciales(supabase, curps),
    nombresPorCurp(supabase, curps),
    marcasActivasDe(supabase, curps),
  ]);
  if (!claves.ok) return { ok: false, error: claves.error };
  const alumnos: AlumnoPaquete[] = curps.flatMap((curp) => {
    const clave = claves.porCurp.get(curp);
    const gid = inscritos.get(curp)!;
    if (!clave) return [];
    return [
      {
        clave,
        nombre: nombres.get(curp) ?? "(sin nombre)",
        grupoId: gid,
        grupo: grupos.get(gid)?.etiqueta ?? "",
        fueraDeEscuela: marcas.has(curp),
      },
    ];
  });
  alumnos.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

  const diasClase = calendario
    .filter((d) => d.tipo === "clase")
    .map((d) => d.fecha.slice(0, 10))
    .filter((f) => parcialesActivos.some((p) => p.fecha_inicio.slice(0, 10) <= f && f <= p.fecha_fin.slice(0, 10)))
    .sort();

  const registrados: Record<string, number[]> = {};
  const presentesPorBloque: Record<string, string[]> = {};
  if (materias.length) {
    // Paginado: una lista de presentes recortada haría que «Continuar escaneo»
    // diera por ausente a quien sí vino. Si una página falla, no se manda
    // ninguna lista de presentes (la app ofrece solo reemplazar).
    let lecturaCompleta = true;
    for (let desde = 0; ; desde += TAMANO_PAGINA_BLOQUES) {
      const { data, error } = await supabase
        .from(TABLA_ASISTENCIA_BLOQUES)
        .select("grupo_materia_id, fecha, bloque, curp, presente")
        .in("grupo_materia_id", materias.map((m) => m.grupoMateriaId))
        .gte("fecha", diasClase[0] ?? "1900-01-01")
        .order("fecha")
        .order("grupo_materia_id")
        .order("bloque")
        .order("curp")
        .range(desde, desde + TAMANO_PAGINA_BLOQUES - 1);
      if (error) {
        lecturaCompleta = false;
        break;
      }
      const filas = (data ?? []) as { grupo_materia_id: string; fecha: string; bloque: number; curp: string; presente: boolean }[];
      for (const r of filas) {
        const k = `${r.grupo_materia_id}|${r.fecha}`;
        const lista = (registrados[k] ??= []);
        if (!lista.includes(r.bloque)) lista.push(r.bloque);
        // Al celular viaja la clave QR del presente, nunca su CURP.
        const kp = clavePase(r.grupo_materia_id, r.fecha, r.bloque);
        presentesPorBloque[kp] ??= [];
        const clave = r.presente ? claves.porCurp.get(r.curp) : undefined;
        if (clave) presentesPorBloque[kp].push(clave);
      }
      if (filas.length < TAMANO_PAGINA_BLOQUES) break;
    }
    for (const k of Object.keys(registrados)) registrados[k]!.sort((a, b) => a - b);
    if (!lecturaCompleta) for (const k of Object.keys(presentesPorBloque)) delete presentesPorBloque[k];
  }

  return {
    ok: true,
    paquete: {
      generadoEn: new Date().toISOString(),
      hoy: hoyEnElPlantel(new Date()),
      ciclo: op.periodoNombre,
      parciales: parcialesActivos.map((p) => ({
        id: p.id,
        nombre: p.nombre,
        inicio: p.fecha_inicio.slice(0, 10),
        fin: p.fecha_fin.slice(0, 10),
      })),
      diasClase,
      materias,
      alumnos,
      registrados,
      presentesPorBloque,
    },
  };
}

// ── Subida de un bloque ────────────────────────────────────────────────────

export async function subirPaseLista(
  supabase: SupabaseClient,
  profesorId: number,
  e: EntradaSubida,
): Promise<ResultadoSubida> {
  const op = await resolverOperativoConParciales(supabase, { cache: true });
  if (!op.ok) return { ok: false, error: op.error };

  // 1) La materia es del profesor de la sesión (dueño activo).
  const { data: dueno } = await supabase
    .from(TABLA_ASIGNACIONES_PROFESOR)
    .select("id")
    .eq("grupo_materia_id", e.grupoMateriaId)
    .eq("profesor_id", profesorId)
    .eq("activo", true)
    .maybeSingle();
  if (!dueno) {
    return { ok: false, error: "Esta materia no es tuya. Tómala en Mis materias o pide el cambio al técnico." };
  }

  // 2) Grupo del ciclo operativo, materia del catálogo y bloques del día.
  const catalogo = (await materiasDeGrupoMaterias(supabase, [e.grupoMateriaId])).get(e.grupoMateriaId);
  const grupos = await gruposDelPeriodo(supabase, op.periodoId);
  const grupo = catalogo ? grupos.get(catalogo.grupoId) : undefined;
  if (!catalogo || !grupo) return { ok: false, error: "La materia no pertenece al ciclo operativo." };
  const [bloques, calendario] = await Promise.all([
    obtenerBloquesHorario(supabase, { periodoId: op.periodoId, grupoId: grupo.id }),
    obtenerCalendarioDePeriodo(supabase, op.periodoId, op.periodoNombre, { cache: true }),
  ]);
  const bloquesDia = bloquesDeMateriaEnDia(bloques, catalogo.materia, e.fecha);
  const dia = validarDiaPaseLista({
    fecha: e.fecha,
    hoy: hoyEnElPlantel(new Date()),
    parciales: op.parciales,
    tipoDia: calendario.find((d) => d.fecha.slice(0, 10) === e.fecha)?.tipo ?? null,
    totalBloquesDia: bloquesDia.length,
    bloque: e.bloque,
  });
  if (!dia.ok) return dia;

  // 3) Inscritos del grupo (fuente única) con nombre.
  const inscritosMapa = await inscritosDeGrupos(supabase, [grupo.id]);
  const curpsGrupo = [...inscritosMapa.keys()];
  const nombres = await nombresPorCurp(supabase, curpsGrupo);
  const inscritos: InscritoPase[] = curpsGrupo.map((curp) => ({
    curp,
    nombre: nombres.get(curp) ?? "",
    grado: grupo.grado,
    grupo: grupo.nombre,
    carrera: grupo.carrera,
  }));

  // 4) Claves → CURP, solo credenciales ACTIVAS y solo de este grupo.
  const clavesPedidas = [...new Set([...e.presentes, ...e.fueraDeEscuela].map((c) => normalizarClave(c)).filter((c): c is string => Boolean(c)))];
  const curpPorClave = new Map<string, string>();
  for (let i = 0; i < clavesPedidas.length; i += 150) {
    const { data } = await supabase
      .from(TABLA_ALUMNO_CREDENCIALES)
      .select("clave, curp")
      .eq("activa", true)
      .in("clave", clavesPedidas.slice(i, i + 150));
    for (const r of (data ?? []) as { clave: string; curp: string }[]) curpPorClave.set(r.clave, r.curp);
  }
  const enGrupo = new Set(curpsGrupo);
  const aCurps = (lista: string[]) =>
    new Set(
      lista
        .map((c) => curpPorClave.get(normalizarClave(c) ?? ""))
        .filter((c): c is string => Boolean(c) && enGrupo.has(c!)),
    );
  const presentes = aCurps(e.presentes);
  const nuevosFuera = [...aCurps(e.fueraDeEscuela)].filter((c) => !presentes.has(c));
  const clavesDesconocidas =
    [...e.presentes, ...e.fueraDeEscuela].length - [...presentes].length - nuevosFuera.length;

  // 5) Conflicto con Excel (decisión 11): no se escribe nada sin `reemplazar`.
  const { data: existentes } = await supabase
    .from(TABLA_ASISTENCIA_ALUMNOS)
    .select("origen")
    .eq("grupo_materia_id", e.grupoMateriaId)
    .eq("fecha", e.fecha)
    .limit(500);
  const origenes = ((existentes ?? []) as { origen: string | null }[]).map((r) => r.origen);
  const conflicto = hayConflictoConExcel(origenes);
  if (conflicto && !e.reemplazar) {
    return {
      ok: false,
      error: `El ${e.fecha} ya tiene asistencia subida por Excel para esta materia. ¿Reemplazarla?`,
      conflicto: { fecha: e.fecha, filas: origenes.length },
    };
  }

  // 6) Fuera de escuela: los nuevos se marcan; luego se leen todas las marcas.
  for (const curp of nuevosFuera) {
    const r = await marcarFueraDeEscuela(supabase, {
      curp,
      periodoId: op.periodoId,
      desde: e.fecha,
      motivo: "Marcado al pasar lista",
      porProfesorId: profesorId,
    });
    if (!r.ok) return { ok: false, error: r.error };
  }
  const marcas = await marcasActivasDe(supabase, curpsGrupo);

  // 7) Bloques previos del día (al reemplazar un Excel no hay detalle QR previo).
  const { data: previosData } = await supabase
    .from(TABLA_ASISTENCIA_BLOQUES)
    .select("curp, bloque, presente")
    .eq("grupo_materia_id", e.grupoMateriaId)
    .eq("fecha", e.fecha);
  const previos = conflicto ? [] : ((previosData ?? []) as { curp: string; bloque: number; presente: boolean }[]);

  // 8) Plan puro y escritura atómica.
  const plan = planPaseLista({
    grupoMateriaId: e.grupoMateriaId,
    periodoId: op.periodoId,
    fecha: e.fecha,
    bloque: e.bloque,
    totalBloquesDia: bloquesDia.length,
    profesorId,
    loteId: e.loteId,
    inscritos,
    fueraDeEscuela: new Set(marcas.keys()),
    presentes,
    previos,
  });
  const { error } = await supabase.rpc("registrar_pase_lista", {
    p_bloques: plan.bloques,
    p_clases: plan.clases,
    p_asistencias: plan.asistencias,
  });
  if (error) return { ok: false, error: `No se pudo guardar el pase de lista: ${error.message}` };

  return {
    ok: true,
    resumen: {
      ...plan.resumen,
      clavesDesconocidas: Math.max(clavesDesconocidas, 0),
      regresaronNombres: plan.resumen.regresaron.map((c) => nombres.get(c) ?? c),
    },
  };
}
