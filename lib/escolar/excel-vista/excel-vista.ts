/**
 * excel-vista.ts — PROMPT AH (2026-12-15). La I/O de las plantillas Excel y de
 * los Excel publicados: Storage (bucket privado `excels-vista`), `plantillas_vista`
 * y `excels_vista`. Las decisiones viven en `hoja-excel-puro.ts`.
 *
 *   · Plantillas (decisión 9): subir como borrador, publicar, restablecer y la
 *     que toca al bajar (la de la materia, si no la de la escuela).
 *   · Excel publicados (decisión 11): las subidas que ya existen guardan su
 *     .xlsx DESPUÉS de importar bien; el alumno ve el recorte de su fila.
 *
 * El archivo es PRESENTACIÓN: las notas y la asistencia siguen en sus tablas.
 * Si las tablas no existen (SQL sin aplicar) todo devuelve «no hay Excel».
 * Ningún log imprime CURPs, nombres ni contenido de celdas.
 */
import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { conCacheReferencia } from "../cache-referencia.ts";
import { TABLA_EXCELS_VISTA, TABLA_PLANTILLAS_VISTA, TABLA_REGISTRO_PARCIALES } from "../tables.ts";
import { materiasDelAlumno } from "../materia/calificaciones.ts";
import { listarDuenosActivosDeMaterias } from "../catalogo/asignaciones-profesor.ts";
import { listarMisMaterias } from "../catalogo/mis-materias.ts";
import {
  AVISO_SIN_CURP,
  AVISO_SIN_RESULTADO,
  SOLO_XLSX,
  autorizarPlantillaExcel,
  esNombreXlsx,
  recortarLibroParaAlumno,
  ubicarCurp,
  type AlcancePlantilla,
  type ArchivoGuardado,
  type EstadoPlantillas,
  type HojaAsistenciaAlumno,
  type MateriaConPlantilla,
  type HojaLeida,
  type RecorteAlumno,
} from "./hoja-excel-puro.ts";
import { leerLibroXlsx } from "./leer-xlsx.ts";
import { rellenarPlantillaXlsx, type DatosRelleno } from "./escribir-xlsx.ts";

export const BUCKET_EXCELS = "excels-vista";
const MIME_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export type VistaPlantilla = "calificaciones" | "asistencia";
export type VistaExcel = "libro" | "calificaciones" | "asistencia";

export type ClaveExcel = {
  vista: VistaExcel;
  periodoId?: string | null;
  grupoMateriaId?: string | null;
  evaluacionId?: string | null;
};

export type ClavePlantilla = {
  vista: VistaPlantilla;
  alcance: AlcancePlantilla;
  grupoMateriaId: string | null;
};


type Resultado<T = object> = ({ ok: true } & T) | { ok: false; error: string };

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function tablaAusente(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === "42P01" || error.code === "PGRST205" || /does not exist|schema cache/i.test(error.message ?? "");
}

/* ── Lectura de un .xlsx guardado, con caché por contenido ──────────────── */

export async function descargar(supabase: SupabaseClient, ruta: string): Promise<Uint8Array | null> {
  const { data, error } = await supabase.storage.from(BUCKET_EXCELS).download(ruta);
  if (error || !data) return null;
  return new Uint8Array(await data.arrayBuffer());
}

/**
 * El libro leído. La caché va por `sha256` (subir otro archivo cambia la clave,
 * así que nunca hay que invalidarla) y guarda la hoja LEÍDA de todo el grupo,
 * nunca el recorte de un alumno: el recorte se hace en cada petición.
 */
async function libroGuardado(supabase: SupabaseClient, ruta: string, hash: string): Promise<HojaLeida[] | null> {
  const r = await conCacheReferencia(
    "excels",
    hash,
    async () => {
      const bytes = await descargar(supabase, ruta);
      if (!bytes) return null;
      const leido = await leerLibroXlsx(bytes);
      return leido.ok ? leido.hojas : null;
    },
    (v) => v !== null,
  );
  return r;
}

/* ── Validar un archivo antes de guardarlo ──────────────────────────────── */

/**
 * Lee y valida un .xlsx: tipo, cotas y al menos una hoja con `CURP`. Devuelve
 * las hojas y los avisos que no bloquean (fórmulas sin calcular).
 */
export async function validarXlsx(
  nombre: string,
  bytes: Uint8Array,
  opciones: { exigirNombre?: boolean } = {},
): Promise<Resultado<{ hojas: HojaLeida[]; avisos: string[] }>> {
  if (!esNombreXlsx(nombre)) return { ok: false, error: SOLO_XLSX };
  const leido = await leerLibroXlsx(bytes);
  if (!leido.ok) return leido;
  const conCurp = leido.hojas.filter((h) => ubicarCurp(h));
  if (conCurp.length === 0) return { ok: false, error: AVISO_SIN_CURP };
  if (opciones.exigirNombre) {
    const tieneNombre = conCurp.some((h) => {
      const pos = ubicarCurp(h)!;
      return (h.celdas[pos.fila] ?? []).some((c) => (c?.texto ?? "").trim().toUpperCase() === "NOMBRE");
    });
    if (!tieneNombre) return { ok: false, error: "La plantilla de asistencia debe incluir una columna «NOMBRE»." };
  }
  const sinCalcular = leido.hojas.some((h) => h.celdas.some((f) => f.some((c) => c?.sinResultado)));
  return { ok: true, hojas: leido.hojas, avisos: sinCalcular ? [AVISO_SIN_RESULTADO] : [] };
}

/* ── Excel publicados (decisión 11) ─────────────────────────────────────── */

function textoClave(c: ClaveExcel): string {
  return [c.periodoId ?? "-", c.grupoMateriaId ?? "-", c.evaluacionId ?? "-"].join("_");
}

/**
 * Guarda el .xlsx de una subida que YA se importó bien y lo publica para su
 * clave (reemplaza al anterior y borra su archivo). Un archivo que no es .xlsx
 * no se guarda (`guardado: false`) y no es error: se importó como siempre.
 */
export async function guardarExcelPublicado(
  supabase: SupabaseClient,
  clave: ClaveExcel,
  archivo: { nombre: string; bytes: Uint8Array },
  por: number | null,
): Promise<Resultado<{ guardado: boolean; avisos: string[] }>> {
  if (!esNombreXlsx(archivo.nombre)) return { ok: true, guardado: false, avisos: [] };
  if (!por) return { ok: true, guardado: false, avisos: ["El Excel no se guardó: vuelve a iniciar sesión."] };
  const v = await validarXlsx(archivo.nombre, archivo.bytes);
  if (!v.ok) return { ok: true, guardado: false, avisos: [`El Excel no se publicó: ${v.error}`] };

  const hash = sha256(archivo.bytes);
  const ruta = `excels/${clave.vista}/${textoClave(clave)}/${hash}.xlsx`;
  const subida = await supabase.storage
    .from(BUCKET_EXCELS)
    .upload(ruta, archivo.bytes, { upsert: true, contentType: MIME_XLSX });
  if (subida.error) return { ok: true, guardado: false, avisos: ["El Excel no se pudo guardar."] };

  const { data, error } = await supabase.rpc("publicar_excel_vista", {
    p_vista: clave.vista,
    p_periodo: clave.periodoId ?? null,
    p_grupo_materia: clave.grupoMateriaId ?? null,
    p_evaluacion: clave.evaluacionId ?? null,
    p_ruta: ruta,
    p_nombre: archivo.nombre.slice(0, 200),
    p_bytes: archivo.bytes.byteLength,
    p_sha256: hash,
    p_por: por,
  });
  if (error) {
    await supabase.storage.from(BUCKET_EXCELS).remove([ruta]);
    return { ok: true, guardado: false, avisos: ["El Excel no se pudo publicar."] };
  }
  if (typeof data === "string" && data) await supabase.storage.from(BUCKET_EXCELS).remove([data]);
  return { ok: true, guardado: true, avisos: v.avisos };
}

/**
 * El recorte de UN alumno del Excel publicado de una clave: el encabezado y su
 * fila. `null` si no hay Excel, si la tabla no existe o si el alumno no está.
 */
export async function recorteDeAlumno(
  supabase: SupabaseClient,
  clave: ClaveExcel,
  curp: string,
): Promise<RecorteAlumno | null> {
  try {
    let q = supabase.from(TABLA_EXCELS_VISTA).select("ruta, sha256").eq("vista", clave.vista);
    q = clave.periodoId ? q.eq("periodo_id", clave.periodoId) : q.is("periodo_id", null);
    q = clave.grupoMateriaId ? q.eq("grupo_materia_id", clave.grupoMateriaId) : q.is("grupo_materia_id", null);
    q = clave.evaluacionId ? q.eq("evaluacion_id", clave.evaluacionId) : q.is("evaluacion_id", null);
    const { data, error } = await q.maybeSingle();
    if (error || !data) return null;
    const fila = data as { ruta: string; sha256: string };
    const hojas = await libroGuardado(supabase, fila.ruta, fila.sha256);
    return hojas ? recortarLibroParaAlumno(hojas, curp) : null;
  } catch {
    return null;
  }
}

/** El .xlsx publicado de una clave, tal cual (para abrirlo en el editor). */
export async function bytesExcelPublicado(
  supabase: SupabaseClient,
  clave: ClaveExcel,
): Promise<{ nombre: string; bytes: Uint8Array } | null> {
  let q = supabase.from(TABLA_EXCELS_VISTA).select("ruta, nombre").eq("vista", clave.vista);
  q = clave.periodoId ? q.eq("periodo_id", clave.periodoId) : q.is("periodo_id", null);
  q = clave.grupoMateriaId ? q.eq("grupo_materia_id", clave.grupoMateriaId) : q.is("grupo_materia_id", null);
  q = clave.evaluacionId ? q.eq("evaluacion_id", clave.evaluacionId) : q.is("evaluacion_id", null);
  const { data, error } = await q.maybeSingle();
  if (error || !data) return null;
  const fila = data as { ruta: string; nombre: string };
  const bytes = await descargar(supabase, fila.ruta);
  return bytes ? { nombre: fila.nombre, bytes } : null;
}

/* ── Plantillas (decisión 9) ────────────────────────────────────────────── */

type FilaPlantilla = {
  alcance: AlcancePlantilla;
  grupo_materia_id: string | null;
  estado: "borrador" | "publicada";
  contenido: ArchivoGuardado;
  actualizado_en: string;
};

async function filasPlantilla(
  supabase: SupabaseClient,
  vista: VistaPlantilla,
  grupoMateriaId: string | null,
): Promise<{ filas: FilaPlantilla[]; sinTabla: boolean }> {
  let q = supabase
    .from(TABLA_PLANTILLAS_VISTA)
    .select("alcance, grupo_materia_id, estado, contenido, actualizado_en")
    .eq("vista", vista);
  q = grupoMateriaId
    ? q.or(`alcance.eq.plantel,grupo_materia_id.eq.${grupoMateriaId}`)
    : q.eq("alcance", "plantel");
  const { data, error } = await q;
  if (error) return { filas: [], sinTabla: tablaAusente(error) };
  return { filas: (data ?? []) as FilaPlantilla[], sinTabla: false };
}

function elegir(filas: FilaPlantilla[], alcance: AlcancePlantilla, estado: FilaPlantilla["estado"]): FilaPlantilla | null {
  return filas.find((f) => f.alcance === alcance && f.estado === estado) ?? null;
}

/** Qué plantilla hay de cada nivel, para el panel. */
export async function estadoPlantillas(
  supabase: SupabaseClient,
  vista: VistaPlantilla,
  grupoMateriaId: string | null,
): Promise<EstadoPlantillas> {
  const { filas, sinTabla } = await filasPlantilla(supabase, vista, grupoMateriaId);
  const nivel = (alcance: AlcancePlantilla) => ({
    publicada: elegir(filas, alcance, "publicada")?.contenido ?? null,
    borrador: elegir(filas, alcance, "borrador")?.contenido ?? null,
  });
  return { sinTabla, escuela: nivel("plantel"), materia: grupoMateriaId ? nivel("materia") : null };
}

/** La plantilla PUBLICADA que toca al bajar: la de la materia, si no la de la escuela. */
async function plantillaPublicadaQueToca(
  supabase: SupabaseClient,
  vista: VistaPlantilla,
  grupoMateriaId: string | null,
): Promise<ArchivoGuardado | null> {
  const { filas } = await filasPlantilla(supabase, vista, grupoMateriaId);
  return (
    (grupoMateriaId ? elegir(filas, "materia", "publicada")?.contenido : null) ??
    elegir(filas, "plantel", "publicada")?.contenido ??
    null
  );
}

async function actualizadoDelBorrador(supabase: SupabaseClient, c: ClavePlantilla): Promise<string | null> {
  let q = supabase
    .from(TABLA_PLANTILLAS_VISTA)
    .select("actualizado_en")
    .eq("vista", c.vista)
    .eq("alcance", c.alcance)
    .eq("estado", "borrador");
  q = c.grupoMateriaId ? q.eq("grupo_materia_id", c.grupoMateriaId) : q.is("grupo_materia_id", null);
  const { data } = await q.maybeSingle();
  return (data as { actualizado_en: string } | null)?.actualizado_en ?? null;
}

function rutasDe(filas: FilaPlantilla[]): Set<string> {
  return new Set(filas.map((f) => f.contenido?.ruta).filter((r): r is string => Boolean(r)));
}

/** Sube una plantilla como BORRADOR de su nivel. */
export async function subirPlantilla(
  supabase: SupabaseClient,
  c: ClavePlantilla,
  archivo: { nombre: string; bytes: Uint8Array },
  por: number,
): Promise<Resultado<{ avisos: string[] }>> {
  const v = await validarXlsx(archivo.nombre, archivo.bytes, { exigirNombre: c.vista === "asistencia" });
  if (!v.ok) return v;
  const hash = sha256(archivo.bytes);
  const nivel = c.alcance === "plantel" ? "plantel" : c.grupoMateriaId;
  const ruta = `plantillas/${c.vista}/${nivel}/${hash}.xlsx`;
  const antes = await filasPlantilla(supabase, c.vista, c.grupoMateriaId);
  if (antes.sinTabla) return { ok: false, error: "Las plantillas aún no están instaladas en la base." };

  const subida = await supabase.storage.from(BUCKET_EXCELS).upload(ruta, archivo.bytes, { upsert: true, contentType: MIME_XLSX });
  if (subida.error) return { ok: false, error: "No se pudo guardar el archivo." };
  const contenido: ArchivoGuardado = { ruta, nombre: archivo.nombre.slice(0, 200), bytes: archivo.bytes.byteLength, sha256: hash };
  const { error } = await supabase.rpc("guardar_borrador_plantilla", {
    p_vista: c.vista,
    p_alcance: c.alcance,
    p_grupo_materia: c.grupoMateriaId,
    p_contenido: contenido,
    p_base: await actualizadoDelBorrador(supabase, c),
    p_por: por,
  });
  if (error) {
    const enUso = rutasDe(antes.filas);
    if (!enUso.has(ruta)) await supabase.storage.from(BUCKET_EXCELS).remove([ruta]);
    return { ok: false, error: error.code === "40001" ? "Otra persona cambió esta plantilla. Vuelve a intentarlo." : "No se pudo guardar la plantilla." };
  }
  // El borrador anterior, si era otro archivo y no es el publicado, ya no se usa.
  const mismoNivel = antes.filas.filter((f) => f.alcance === c.alcance);
  const anterior = elegir(mismoNivel, c.alcance, "borrador")?.contenido.ruta;
  const publicada = elegir(mismoNivel, c.alcance, "publicada")?.contenido.ruta;
  if (anterior && anterior !== ruta && anterior !== publicada) {
    await supabase.storage.from(BUCKET_EXCELS).remove([anterior]);
  }
  return { ok: true, avisos: v.avisos };
}

/** Publica el borrador de su nivel. */
export async function publicarPlantilla(supabase: SupabaseClient, c: ClavePlantilla, por: number): Promise<Resultado> {
  const antes = await filasPlantilla(supabase, c.vista, c.grupoMateriaId);
  const mismoNivel = antes.filas.filter((f) => f.alcance === c.alcance);
  const borrador = elegir(mismoNivel, c.alcance, "borrador");
  if (!borrador) return { ok: false, error: "No hay un borrador que publicar." };
  const { error } = await supabase.rpc("publicar_plantilla", {
    p_vista: c.vista,
    p_alcance: c.alcance,
    p_grupo_materia: c.grupoMateriaId,
    p_base: borrador.actualizado_en,
    p_por: por,
  });
  if (error) {
    return { ok: false, error: error.code === "40001" ? "Otra persona cambió esta plantilla. Vuelve a intentarlo." : "No se pudo publicar la plantilla." };
  }
  const vieja = elegir(mismoNivel, c.alcance, "publicada")?.contenido.ruta;
  if (vieja && vieja !== borrador.contenido.ruta) await supabase.storage.from(BUCKET_EXCELS).remove([vieja]);
  return { ok: true };
}

/** Borra borrador y publicada de su nivel: vuelve a regir el nivel siguiente. */
export async function restablecerPlantilla(supabase: SupabaseClient, c: ClavePlantilla): Promise<Resultado> {
  const antes = await filasPlantilla(supabase, c.vista, c.grupoMateriaId);
  const mismoNivel = antes.filas.filter((f) => f.alcance === c.alcance);
  let q = supabase.from(TABLA_PLANTILLAS_VISTA).delete().eq("vista", c.vista).eq("alcance", c.alcance);
  q = c.grupoMateriaId ? q.eq("grupo_materia_id", c.grupoMateriaId) : q.is("grupo_materia_id", null);
  const { error } = await q;
  if (error) return { ok: false, error: "No se pudo restablecer la plantilla." };
  const rutas = [...rutasDe(mismoNivel)];
  if (rutas.length) await supabase.storage.from(BUCKET_EXCELS).remove(rutas);
  return { ok: true };
}

/** Los bytes de la plantilla de un nivel y estado (para la vista previa y para bajarla). */
export async function bytesDePlantilla(
  supabase: SupabaseClient,
  c: ClavePlantilla,
  estado: "borrador" | "publicada",
): Promise<{ archivo: ArchivoGuardado; bytes: Uint8Array } | null> {
  const { filas } = await filasPlantilla(supabase, c.vista, c.grupoMateriaId);
  const fila = elegir(filas.filter((f) => f.alcance === c.alcance), c.alcance, estado);
  if (!fila) return null;
  const bytes = await descargar(supabase, fila.contenido.ruta);
  return bytes ? { archivo: fila.contenido, bytes } : null;
}

/**
 * La plantilla que se abre en el editor web para un nivel (PROMPT AI): su
 * borrador; si no, su publicada; si es de materia, la publicada de la escuela.
 * `null`: no hay ninguna y se empieza de una hoja con CURP y NOMBRE.
 */
export async function plantillaParaEditorWeb(
  supabase: SupabaseClient,
  c: ClavePlantilla,
): Promise<{ archivo: ArchivoGuardado; bytes: Uint8Array } | null> {
  const { filas } = await filasPlantilla(supabase, c.vista, c.grupoMateriaId);
  const fila =
    elegir(filas, c.alcance, "borrador") ??
    elegir(filas, c.alcance, "publicada") ??
    (c.alcance === "materia" ? elegir(filas, "plantel", "publicada") : null);
  if (!fila) return null;
  const bytes = await descargar(supabase, fila.contenido.ruta);
  return bytes ? { archivo: fila.contenido, bytes } : null;
}

/** El .xlsx de una plantilla tal cual se subió, en base64, para cambiarlo en Excel. */
export async function plantillaParaEditar(
  supabase: SupabaseClient,
  c: ClavePlantilla,
  estado: "borrador" | "publicada",
): Promise<Resultado<{ base64: string; nombreArchivo: string }>> {
  const r = await bytesDePlantilla(supabase, c, estado);
  if (!r) return { ok: false, error: "No hay plantilla que bajar." };
  return { ok: true, base64: Buffer.from(r.bytes).toString("base64"), nombreArchivo: r.archivo.nombre };
}

/**
 * Aplica la plantilla publicada que toca (materia → escuela) a una descarga
 * GENERADA. Sin plantilla publicada, devuelve `null` y se baja la generada de hoy.
 */
export async function aplicarPlantillaPublicada(
  supabase: SupabaseClient,
  vista: VistaPlantilla,
  grupoMateriaId: string | null,
  datos: DatosRelleno,
): Promise<Resultado<{ base64: string; avisos: string[] }> | null> {
  const archivo = await plantillaPublicadaQueToca(supabase, vista, grupoMateriaId);
  if (!archivo) return null;
  const bytes = await descargar(supabase, archivo.ruta);
  if (!bytes) return { ok: false, error: "No se pudo leer la plantilla publicada." };
  const r = await rellenarPlantillaXlsx(bytes, datos);
  if (!r.ok) return r;
  return { ok: true, base64: Buffer.from(r.bytes).toString("base64"), avisos: r.avisos };
}

/** Alumno de ejemplo para la vista previa: nunca uno real. */
export const ALUMNO_EJEMPLO = { curp: "XEXX010101HNEXXXA4", nombre: "ALUMNO DE EJEMPLO" } as const;

/**
 * La vista previa de una plantilla: rellenada con el alumno de ejemplo y
 * recortada como la vería él. No escribe nada.
 */
export async function vistaPreviaPlantilla(
  supabase: SupabaseClient,
  c: ClavePlantilla,
  estado: "borrador" | "publicada",
): Promise<Resultado<{ recorte: RecorteAlumno; avisos: string[] }>> {
  const guardada = await bytesDePlantilla(supabase, c, estado);
  if (!guardada) return { ok: false, error: "No hay plantilla que enseñar." };
  const relleno = await rellenarPlantillaXlsx(guardada.bytes, {
    alumnos: [ALUMNO_EJEMPLO],
    asistencia:
      c.vista === "asistencia"
        ? { fechas: [], clases: [], profesor: "", materia: { nombre: "", grupoMateriaId: "" } }
        : undefined,
  });
  if (!relleno.ok) return relleno;
  const leido = await leerLibroXlsx(relleno.bytes);
  if (!leido.ok) return leido;
  const recorte = recortarLibroParaAlumno(leido.hojas, ALUMNO_EJEMPLO.curp);
  if (!recorte) return { ok: false, error: AVISO_SIN_CURP };
  return { ok: true, recorte, avisos: relleno.avisos };
}

/* ── Quién toca qué plantilla (decisión 13) ─────────────────────────────── */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * La clave pedida es coherente y la sesión puede tocarla. La matriz ya dio la
 * capacidad; aquí se lee el DUEÑO ACTIVO de la materia (cuando hace falta) y
 * decide `autorizarPlantillaExcel`.
 */
export async function autorizarClavePlantilla(
  supabase: SupabaseClient,
  entrada: { vista: VistaPlantilla; alcance: AlcancePlantilla; grupoMateriaId: string },
  sesion: { tieneEditar: boolean; tieneEditarMateria: boolean; profesorId: number | null },
): Promise<Resultado<{ clave: ClavePlantilla }>> {
  const gm = entrada.grupoMateriaId.trim();
  if (entrada.alcance === "plantel" && gm) return { ok: false, error: "La plantilla de la escuela no lleva materia." };
  if (entrada.alcance === "materia" && !UUID.test(gm)) return { ok: false, error: "La materia no es válida." };
  let esDuenoActivo = false;
  if (entrada.alcance === "materia" && !sesion.tieneEditar && sesion.profesorId) {
    const duenos = await listarDuenosActivosDeMaterias(supabase, [gm]);
    esDuenoActivo = duenos.get(gm) === sesion.profesorId;
  }
  const ok = autorizarPlantillaExcel({
    tieneEditar: sesion.tieneEditar,
    tieneEditarMateria: sesion.tieneEditarMateria,
    alcance: entrada.alcance,
    esDuenoActivo,
  });
  if (!ok) return { ok: false, error: "No tienes permiso para esta plantilla." };
  return { ok: true, clave: { vista: entrada.vista, alcance: entrada.alcance, grupoMateriaId: gm || null } };
}


/** Las materias de las que el profesor es dueño activo en el ciclo operativo. */
export async function materiasDelDueno(
  supabase: SupabaseClient,
  profesorId: number,
  periodoId: string,
): Promise<Resultado<{ materias: MateriaConPlantilla[] }>> {
  const r = await listarMisMaterias(supabase, profesorId, periodoId);
  if (!r.ok) return r;
  return {
    ok: true,
    materias: r.materias
      .filter((m) => m.estado === "mia")
      .map((m) => ({ grupoMateriaId: m.grupoMateriaId, grupo: m.grupo, materia: m.materia })),
  };
}

/* ── Lo que ven el alumno y su tutor (decisión 8) ───────────────────────── */

/**
 * El libro de SISEMS del ciclo, recortado para el alumno. A la FAMILIA solo se
 * le enseña si el libro no trae notas de un parcial posterior al que tiene
 * activado (`hastaNumero`): el libro lleva todas las columnas de parciales y no
 * se pueden ocultar las de uno que dirección aún no liberó. `hastaNumero` null
 * = personal, sin tope.
 */
export async function libroDeAlumno(
  supabase: SupabaseClient,
  periodoId: string,
  curp: string,
  tope: { hastaNumero: number | null; parciales: readonly { id: string; numero: number }[] },
): Promise<RecorteAlumno | null> {
  const recorte = await recorteDeAlumno(supabase, { vista: "libro", periodoId }, curp);
  if (!recorte || tope.hastaNumero === null) return recorte;
  const { data, error } = await supabase
    .from(TABLA_REGISTRO_PARCIALES)
    .select("evaluacion_id")
    .eq("curp", curp)
    .eq("periodo_id", periodoId)
    .limit(2000);
  if (error) return null;
  const numero = new Map(tope.parciales.map((p) => [p.id, p.numero]));
  const posterior = ((data ?? []) as { evaluacion_id: string }[]).some(
    (n) => (numero.get(n.evaluacion_id) ?? Number.POSITIVE_INFINITY) > tope.hastaNumero!,
  );
  return posterior ? null : recorte;
}

export type { ArchivoGuardado, EstadoPlantillas, HojaAsistenciaAlumno, MateriaConPlantilla } from "./hoja-excel-puro.ts";

/**
 * Las hojas de asistencia publicadas de las materias del alumno: la del parcial
 * MÁS RECIENTE de cada materia (no todas: acota cuántos libros se leen). El
 * maestro solo ve las de sus materias (`materiasPermitidas`).
 */
export async function hojasAsistenciaDeAlumno(
  supabase: SupabaseClient,
  curp: string,
  grupoId: string | null,
  parciales: readonly { id: string; numero: number; nombre: string }[],
  materiasPermitidas?: ReadonlySet<string>,
): Promise<HojaAsistenciaAlumno[]> {
  try {
    const materias = (await materiasDelAlumno(supabase, curp, true, grupoId ? [grupoId] : undefined)).filter(
      (m) => !materiasPermitidas || materiasPermitidas.has(m.grupoMateriaId),
    );
    if (materias.length === 0) return [];
    const { data, error } = await supabase
      .from(TABLA_EXCELS_VISTA)
      .select("grupo_materia_id, evaluacion_id")
      .eq("vista", "asistencia")
      .in("grupo_materia_id", materias.map((m) => m.grupoMateriaId));
    if (error || !data) return [];
    const parcial = new Map(parciales.map((p) => [p.id, p]));
    const ultimo = new Map<string, { id: string; numero: number; nombre: string }>();
    for (const fila of data as { grupo_materia_id: string; evaluacion_id: string }[]) {
      const p = parcial.get(fila.evaluacion_id);
      if (!p) continue;
      const actual = ultimo.get(fila.grupo_materia_id);
      if (!actual || p.numero > actual.numero) ultimo.set(fila.grupo_materia_id, p);
    }
    const hojas = await Promise.all(
      materias
        .filter((m) => ultimo.has(m.grupoMateriaId))
        .map(async (m) => {
          const p = ultimo.get(m.grupoMateriaId)!;
          const recorte = await recorteDeAlumno(
            supabase,
            { vista: "asistencia", grupoMateriaId: m.grupoMateriaId, evaluacionId: p.id },
            curp,
          );
          return recorte ? { materia: m.nombreVisible ?? m.nombre, parcial: p.nombre, recorte } : null;
        }),
    );
    return hojas.filter((h): h is HojaAsistenciaAlumno => h !== null);
  } catch {
    return [];
  }
}
