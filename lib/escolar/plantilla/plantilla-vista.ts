import "server-only";

/**
 * plantilla-vista.ts — el I/O de las plantillas de vista (PROMPT AG, Parte B).
 * Supabase únicamente: qué fila existe, qué dice y quién la escribió. TODA regla
 * vive en `plantilla-vista-puro.ts` (forma, precedencia, validación); aquí solo
 * se aplican.
 *
 * ── Leer sin peticiones nuevas (decisión 14) ───────────────────────────────
 * `plantillaVigente` es la que las cuatro vistas llaman en `Promise.all` con sus
 * datos: UNA consulta (`plantel` y `materia` juntas con `.or()`), envuelta en
 * `conCacheReferencia("plantillas", …)` con TTL de 60 s. Si la consulta falla
 * —o la tabla todavía no existe— devuelve la predeterminada y la vista sigue:
 * el error NO se cachea, y el siguiente intento vuelve a preguntar a la base.
 *
 * ── Escribir con control de dos editores (decisiones 5 y 6) ────────────────
 * Guardar y publicar van por las RPC exclusivas de la Parte A
 * (`guardar_borrador_plantilla`, `publicar_plantilla`), que exigen que el
 * `actualizado_en` del borrador siga siendo el que el editor cargó (`base`).
 * `base` viaja tal cual la base lo devolvió —un TEXTO, nunca `new Date()`—:
 * la base lo trunca a milisegundos y la comparación de ida y vuelta es exacta.
 * El `40001` (y el `23505` de crear el primer borrador a la vez) salen como
 * CONFLICTO; el `PGRST205`/`42883` de no haber SQL, como falta de tabla.
 *
 * Publicar, descartar y restablecer llaman a `invalidarCacheReferencia
 * ("plantillas")`: en esta instancia la lectura nueva llega al instante; en las
 * demás, el TTL acota lo que tarda.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { TABLA_PLANTILLAS_VISTA } from "../tables.ts";
import { conCacheReferencia, invalidarCacheReferencia } from "../cache-referencia.ts";
import { duenoActivo, listarMisMaterias } from "../catalogo/mis-materias.ts";
import { obtenerProfesoresPorIds } from "../catalogo/asignaciones-profesor.ts";
import { nombreProfesor } from "../catalogo/profesores.ts";
import {
  plantillaPredeterminada,
  resolverPlantilla,
  validarPlantilla,
  type Alcance,
  type PlantillaVista,
  type Vista,
} from "./plantilla-vista-puro.ts";

/* ── Errores traducidos ─────────────────────────────────────────────────── */

const TABLA_INEXISTENTE = "PGRST205";
const FALTA_SQL =
  "Falta aplicar supabase/crear-plantillas-vista.sql en Supabase: sin esa tabla no se pueden guardar plantillas.";
const MSJ_CONFLICTO = "Otra persona cambió este borrador. Recarga para ver sus cambios.";

export type ResultadoEscritura =
  | { ok: true; actualizadoEn: string | null }
  | { ok: false; error: string; conflicto: boolean; faltaSql: boolean };

type FalloEscritura = Extract<ResultadoEscritura, { ok: false }>;

/** Siempre sale un fallo: la firmo estrecha para que `traducir(e).error` compile. */
function traducir(e: { code?: string | null; message: string }): FalloEscritura {
  if (e.code === "40001" || e.code === "23505") {
    return { ok: false, error: MSJ_CONFLICTO, conflicto: true, faltaSql: false };
  }
  if (e.code === TABLA_INEXISTENTE || e.code === "42883" || e.code === "PGRST202") {
    return { ok: false, error: FALTA_SQL, conflicto: false, faltaSql: true };
  }
  console.error("[plantillas] escritura", e.code, e.message);
  return { ok: false, error: "No se pudo guardar. Inténtalo de nuevo.", conflicto: false, faltaSql: false };
}

/* ── La plantilla vigente (la que viaja en la respuesta de cada vista) ──── */

/** La clave generada del SQL: «boleta:plantel:-» o «calificaciones:materia:<uuid>». */
const claveDe = (vista: Vista, alcance: Alcance, grupoMateriaId: string | null): string =>
  `${vista}:${alcance}:${grupoMateriaId ?? "-"}`;

/**
 * La plantilla publicada que rige AHORA para una vista: materia > plantel >
 * predeterminada (`resolverPlantilla`). La materia solo existe en
 * `calificaciones`; en las otras vistas se ignora aunque llegue.
 */
export async function plantillaVigente(
  supabase: SupabaseClient,
  o: { vista: Vista; grupoMateriaId?: string | null },
): Promise<PlantillaVista> {
  const grupoMateriaId = o.vista === "calificaciones" ? (o.grupoMateriaId ?? null) : null;
  const vista = o.vista;
  try {
    return await conCacheReferencia(
      "plantillas",
      `${vista}:${grupoMateriaId ?? "-"}`,
      async () => {
        const clavePlantel = `clave.eq.${claveDe(vista, "plantel", null)}`;
        const oCon = grupoMateriaId
          ? `${clavePlantel},clave.eq.${claveDe(vista, "materia", grupoMateriaId)}`
          : clavePlantel;
        const { data, error } = await supabase
          .from(TABLA_PLANTILLAS_VISTA)
          .select("grupo_materia_id, contenido")
          .eq("estado", "publicada")
          .or(oCon);
        if (error) throw error; // el error no se cachea; afuera se resuelve con la predeterminada
        const filas = (data ?? []) as { grupo_materia_id: string | null; contenido: unknown }[];
        return resolverPlantilla({
          vista,
          materia: grupoMateriaId
            ? (filas.find((f) => f.grupo_materia_id === grupoMateriaId)?.contenido ?? null)
            : null,
          plantel: filas.find((f) => f.grupo_materia_id === null)?.contenido ?? null,
        }).plantilla;
      },
      () => true,
    );
  } catch (e) {
    console.error("[plantillas] lectura sin plantilla guardada:", e instanceof Error ? e.message : e);
    return plantillaPredeterminada(vista);
  }
}

/* ── Lo que abre el editor ──────────────────────────────────────────────── */

export type VersionGuardada = {
  contenido: PlantillaVista;
  /** El texto de `actualizado_en` tal cual lo devolvió la base. */
  actualizadoEn: string;
  editadoPor: number | null;
  editadoPorNombre: string | null;
};

export type PlantillaParaEditor =
  | {
      ok: true;
      vista: Vista;
      alcance: Alcance;
      grupoMateriaId: string | null;
      /** La que el editor muestra: borrador ?? publicada ?? la del nivel siguiente. */
      plantilla: PlantillaVista;
      /** El `actualizado_en` del borrador cargado; `null` si no hay borrador. */
      base: string | null;
      editandoBorrador: boolean;
      publicada: VersionGuardada | null;
      borrador: VersionGuardada | null;
      /** A qué se vuelve con «Restablecer»: la del plantel o la predeterminada. */
      siguiente: { plantilla: PlantillaVista; origen: "materia" | "plantel" | "predeterminada" };
      faltaSql: boolean;
    }
  | { ok: false; error: string };

/** Una fila guardada, ya validada: la que no valida no se enseña (no se rompe). */
function aVersion(f: { estado: string; contenido: unknown; editado_por: number | null; actualizado_en: string | null }, nombres: Map<number, string>): VersionGuardada | null {
  const vista = VISTA_DE_CONTENIDO(f.contenido);
  if (!vista) return null;
  const v = validarPlantilla(vista, f.contenido);
  if (!v.ok || f.actualizado_en === null) return null;
  return {
    contenido: v.plantilla,
    actualizadoEn: f.actualizado_en,
    editadoPor: f.editado_por ?? null,
    editadoPorNombre: f.editado_por !== null ? (nombres.get(f.editado_por) ?? null) : null,
  };
}

/** La vista que el propio contenido declara; sin ella, la fila no se puede leer. */
function VISTA_DE_CONTENIDO(contenido: unknown): Vista | null {
  if (contenido === null || typeof contenido !== "object") return null;
  const v = (contenido as { vista?: unknown }).vista;
  return v === "boleta" || v === "registro" || v === "calificaciones" || v === "asistencia" ? v : null;
}

async function nombresDe(supabase: SupabaseClient, ids: (number | null)[]): Promise<Map<number, string>> {
  const limpios = ids.filter((x): x is number => typeof x === "number");
  if (limpios.length === 0) return new Map();
  const mapa = await obtenerProfesoresPorIds(supabase, limpios);
  return new Map([...mapa].map(([id, p]) => [id, nombreProfesor(p)]));
}

/**
 * El estado completo de UNA plantilla: su borrador, su publicada, quién y cuándo
 * escribió cada una, y la del nivel siguiente para «Restablecer». La usa
 * `actionAbrirEditorPlantilla` y solo cuando se abre el editor.
 */
export async function plantillaParaEditor(
  supabase: SupabaseClient,
  o: { vista: Vista; alcance: Alcance; grupoMateriaId: string | null },
): Promise<PlantillaParaEditor> {
  const { data, error } = await supabase
    .from(TABLA_PLANTILLAS_VISTA)
    .select("estado, contenido, editado_por, actualizado_en")
    .eq("clave", claveDe(o.vista, o.alcance, o.grupoMateriaId));
  const faltaSql = error?.code === TABLA_INEXISTENTE || error?.code === "42883" || error?.code === "PGRST202";
  if (error && !faltaSql) {
    console.error("[plantillas] plantillaParaEditor", error.code, error.message);
    return { ok: false, error: "No se pudo leer la plantilla. Inténtalo de nuevo." };
  }
  const filas = (data ?? []) as {
    estado: string;
    contenido: unknown;
    editado_por: number | null;
    actualizado_en: string | null;
  }[];
  const nombres = await nombresDe(supabase, filas.map((f) => f.editado_por));
  const publicada = filas.find((f) => f.estado === "publicada")
    ? aVersion(filas.find((f) => f.estado === "publicada")!, nombres)
    : null;
  const borrador = filas.find((f) => f.estado === "borrador")
    ? aVersion(filas.find((f) => f.estado === "borrador")!, nombres)
    : null;

  // El nivel siguiente: para la materia, la publicada del plantel; para el
  // plantel, la predeterminada. Una que no valida se salta (decisión 4).
  let siguiente: { plantilla: PlantillaVista; origen: "materia" | "plantel" | "predeterminada" };
  if (o.alcance === "materia") {
    const { data: delPlantel, error: errorPlantel } = await supabase
      .from(TABLA_PLANTILLAS_VISTA)
      .select("contenido")
      .eq("clave", claveDe(o.vista, "plantel", null))
      .eq("estado", "publicada")
      .maybeSingle();
    const vp = !errorPlantel && delPlantel ? validarPlantilla(o.vista, (delPlantel as { contenido: unknown }).contenido) : { ok: false as const };
    siguiente = vp.ok
      ? { plantilla: vp.plantilla, origen: "plantel" }
      : { plantilla: plantillaPredeterminada(o.vista), origen: "predeterminada" };
  } else {
    siguiente = { plantilla: plantillaPredeterminada(o.vista), origen: "predeterminada" };
  }

  // Lo que el editor muestra como plantilla actual: el borrador SI valida,
  // si no la publicada, si no el nivel siguiente. El borrador crudo queda en
  // `borrador.contenido` (para saber que hay algo que reemplazar), pero el
  // lienzo nunca dibuja algo que no valida.
  const plantaDe = (contenido: unknown): PlantillaVista | null => {
    const r = validarPlantilla(o.vista, contenido);
    return r.ok ? r.plantilla : null;
  };
  const actual = plantaDe(borrador?.contenido) ?? plantaDe(publicada?.contenido) ?? siguiente.plantilla;
  return {
    ok: true,
    vista: o.vista,
    alcance: o.alcance,
    grupoMateriaId: o.grupoMateriaId,
    plantilla: actual,
    base: borrador?.actualizadoEn ?? null,
    editandoBorrador: borrador !== null,
    publicada,
    borrador,
    siguiente,
    faltaSql,
  };
}

/* ── Escrituras ─────────────────────────────────────────────────────────── */

const PARAMETROS_DE = (o: { vista: Vista; alcance: Alcance; grupoMateriaId: string | null }) => ({
  p_vista: o.vista,
  p_alcance: o.alcance,
  p_grupo_materia: o.alcance === "materia" ? o.grupoMateriaId : null,
});

/**
 * Guarda el borrador. El contenido se valida OTRA VEZ aquí (el servidor no se
 * fía de lo que manda el editor) y lo que se escribe es lo validado.
 */
export async function guardarBorrador(
  supabase: SupabaseClient,
  o: {
    vista: Vista;
    alcance: Alcance;
    grupoMateriaId: string | null;
    contenido: unknown;
    base: string | null;
    profesorId: number;
  },
): Promise<ResultadoEscritura> {
  const v = validarPlantilla(o.vista, o.contenido);
  if (!v.ok) {
    return { ok: false, error: v.errores[0]?.mensaje ?? "La plantilla no es válida.", conflicto: false, faltaSql: false };
  }
  const { data, error } = await supabase.rpc("guardar_borrador_plantilla", {
    ...PARAMETROS_DE(o),
    p_contenido: v.plantilla,
    p_base: o.base,
    p_por: o.profesorId,
  });
  if (error) return traducir(error);
  invalidarCacheReferencia("plantillas");
  const nuevo = typeof data === "string" ? data : null;
  if (!nuevo) return traducir({ message: "La base no devolvió la hora del borrador." });
  return { ok: true, actualizadoEn: nuevo };
}

/**
 * Publica: con `contenido` no nulo guarda primero (publicar con cambios sin
 * guardar ES guardar) y luego publica con el `actualizado_en` NUEVO; sin
 * contenido, publica el borrador tal cual con la `base` que trajo el editor.
 */
export async function publicar(
  supabase: SupabaseClient,
  o: {
    vista: Vista;
    alcance: Alcance;
    grupoMateriaId: string | null;
    base: string | null;
    contenido: unknown | null;
    profesorId: number;
  },
): Promise<ResultadoEscritura> {
  let base = o.base;
  if (o.contenido !== null && o.contenido !== undefined) {
    const guardado = await guardarBorrador(supabase, { ...o, contenido: o.contenido, base: o.base });
    if (!guardado.ok) return guardado;
    base = guardado.actualizadoEn;
  }
  const { data, error } = await supabase.rpc("publicar_plantilla", {
    ...PARAMETROS_DE(o),
    p_base: base,
    p_por: o.profesorId,
  });
  if (error) return traducir(error);
  invalidarCacheReferencia("plantillas");
  return { ok: true, actualizadoEn: typeof data === "string" ? data : null };
}

/** Borra el borrador. Con `base`, el `delete` exige que siga siendo el mismo: 0 filas es conflicto. */
export async function descartarBorrador(
  supabase: SupabaseClient,
  o: { vista: Vista; alcance: Alcance; grupoMateriaId: string | null; base: string | null },
): Promise<ResultadoEscritura> {
  const clave = claveDe(o.vista, o.alcance, o.grupoMateriaId);
  if (o.base === null) {
    // El editor no esperaba borrador: si ahora hay uno, lo escribió otra persona.
    const { data } = await supabase
      .from(TABLA_PLANTILLAS_VISTA)
      .select("id")
      .eq("clave", clave)
      .eq("estado", "borrador")
      .limit(1);
    if ((data ?? []).length > 0) return { ok: false, error: MSJ_CONFLICTO, conflicto: true, faltaSql: false };
    return { ok: true, actualizadoEn: null };
  }
  const { data, error } = await supabase
    .from(TABLA_PLANTILLAS_VISTA)
    .delete()
    .eq("clave", clave)
    .eq("estado", "borrador")
    .eq("actualizado_en", o.base)
    .select("id");
  if (error) return traducir(error);
  if (!data || data.length === 0) return { ok: false, error: MSJ_CONFLICTO, conflicto: true, faltaSql: false };
  invalidarCacheReferencia("plantillas");
  return { ok: true, actualizadoEn: null };
}

/** Restablecer: borra la publicada Y el borrador del alcance; se vuelve al nivel siguiente. */
export async function restablecer(
  supabase: SupabaseClient,
  o: { vista: Vista; alcance: Alcance; grupoMateriaId: string | null },
): Promise<ResultadoEscritura> {
  const { error } = await supabase
    .from(TABLA_PLANTILLAS_VISTA)
    .delete()
    .eq("clave", claveDe(o.vista, o.alcance, o.grupoMateriaId));
  if (error) return traducir(error);
  invalidarCacheReferencia("plantillas");
  return { ok: true, actualizadoEn: null };
}

/* ── Copiar a otras materias (decisión 9) ───────────────────────────────── */

export type ResultadoCopia = {
  ok: boolean;
  error?: string;
  copiadas: string[];
  rechazadas: { grupoMateriaId: string; motivo: string }[];
};

/**
 * Lleva la plantilla de UNA materia (la publicada, o el borrador si no hay
 * publicada) a los BORRADORES de las otras. Cada destino tiene que ser de la
 * sesión que copia (dueño activo); el borrador que hubiera se pisa, pero solo
 * si nadie lo cambió desde que el destino lo tenía: si cambió, queda rechazado
 * con el motivo, sin pisar nada.
 */
export async function copiarAMaterias(
  supabase: SupabaseClient,
  o: { origen: string; destinos: string[]; profesorId: number },
): Promise<ResultadoCopia> {
  const vacio: ResultadoCopia = { ok: false, copiadas: [], rechazadas: [] };
  const { data, error } = await supabase
    .from(TABLA_PLANTILLAS_VISTA)
    .select("estado, contenido")
    .eq("clave", claveDe("calificaciones", "materia", o.origen));
  if (error) return { ...vacio, error: traducir(error).error };
  const filas = (data ?? []) as { estado: string; contenido: unknown }[];
  const filaOrigen =
    filas.find((f) => f.estado === "publicada") ?? filas.find((f) => f.estado === "borrador") ?? null;
  if (!filaOrigen) return { ...vacio, error: "Esa materia todavía no tiene plantilla que copiar." };
  const v = validarPlantilla("calificaciones", filaOrigen.contenido);
  if (!v.ok) return { ...vacio, error: "La plantilla de origen no es válida: no se copia." };

  const copiadas: string[] = [];
  const rechazadas: { grupoMateriaId: string; motivo: string }[] = [];
  for (const destino of o.destinos) {
    if (destino === o.origen) continue;
    const dueno = await duenoActivo(supabase, destino);
    if (!dueno || dueno.profesorId !== o.profesorId) {
      rechazadas.push({ grupoMateriaId: destino, motivo: "No eres el dueño activo de esa materia." });
      continue;
    }
    const { data: previo } = await supabase
      .from(TABLA_PLANTILLAS_VISTA)
      .select("actualizado_en")
      .eq("clave", claveDe("calificaciones", "materia", destino))
      .eq("estado", "borrador")
      .maybeSingle();
    const base = previo ? String((previo as { actualizado_en: string }).actualizado_en) : null;
    const g = await guardarBorrador(supabase, {
      vista: "calificaciones",
      alcance: "materia",
      grupoMateriaId: destino,
      contenido: v.plantilla,
      base,
      profesorId: o.profesorId,
    });
    if (g.ok) copiadas.push(destino);
    else rechazadas.push({ grupoMateriaId: destino, motivo: g.error });
  }
  return { ok: copiadas.length > 0, copiadas, rechazadas };
}

/* ── La lista del profesor (decisión 9) ─────────────────────────────────── */

export type MateriaConPlantilla = {
  grupoMateriaId: string;
  materia: string;
  grupo: string;
  /** «sin» plantilla propia, «borrador» o «publicada». */
  estado: "sin" | "borrador" | "publicada";
};

/**
 * Las materias de la sesión con dueño activo (`listarMisMaterias`, estado
 * «mia»), cada una con el estado de SU plantilla de calificaciones.
 */
export async function plantillasDeMisMaterias(
  supabase: SupabaseClient,
  o: { profesorId: number; periodoId: string | null },
): Promise<{ ok: true; materias: MateriaConPlantilla[] } | { ok: false; error: string }> {
  if (!o.periodoId) return { ok: false, error: "No hay ciclo operativo: no se pueden listar las materias." };
  const lista = await listarMisMaterias(supabase, o.profesorId, o.periodoId);
  if (!lista.ok) return { ok: false, error: lista.error };
  const mias = lista.materias.filter((m) => m.estado === "mia");
  if (mias.length === 0) return { ok: true, materias: [] };

  const { data, error } = await supabase
    .from(TABLA_PLANTILLAS_VISTA)
    .select("grupo_materia_id, estado")
    .eq("vista", "calificaciones")
    .eq("alcance", "materia")
    .in("grupo_materia_id", mias.map((m) => m.grupoMateriaId));
  if (error) {
    if (error.code === TABLA_INEXISTENTE || error.code === "42883" || error.code === "PGRST202") {
      return {
        ok: true,
        materias: mias.map((m) => ({ grupoMateriaId: m.grupoMateriaId, materia: m.materia, grupo: m.grupo, estado: "sin" as const })),
      };
    }
    console.error("[plantillas] plantillasDeMisMaterias", error.code, error.message);
    return { ok: false, error: "No se pudo leer el estado de tus plantillas. Inténtalo de nuevo." };
  }
  const filas = (data ?? []) as { grupo_materia_id: string; estado: string }[];
  const borradores = new Set(filas.filter((f) => f.estado === "borrador").map((f) => f.grupo_materia_id));
  const publicadas = new Set(filas.filter((f) => f.estado === "publicada").map((f) => f.grupo_materia_id));
  return {
    ok: true,
    materias: mias.map((m) => ({
      grupoMateriaId: m.grupoMateriaId,
      materia: m.materia,
      grupo: m.grupo,
      estado: borradores.has(m.grupoMateriaId) ? "borrador" : publicadas.has(m.grupoMateriaId) ? "publicada" : "sin",
    })),
  };
}
