/**
 * excel-trabajo.ts — PROMPT AI (2026-12-15). Abrir y guardar un Excel desde el
 * editor web (Univer). «Guardar» SOLO guarda el archivo (decisión del usuario):
 * no carga calificaciones ni asistencia al sistema ni publica nada para el alumno.
 *
 *   · Plantilla (escuela o materia): se abre su borrador (o la publicada que
 *     rige) y al guardar queda como BORRADOR de su nivel (`subirPlantilla`, con
 *     sus mismas validaciones). Publicarla sigue siendo un botón aparte.
 *   · Calificaciones / asistencia de una materia: la COPIA DE TRABAJO del
 *     profesor (una por persona, materia y parcial) en Storage. Si aún no hay,
 *     se abre la plantilla que hoy se baja, ya con su lista de alumnos.
 *   · Libro de SISEMS: una copia de trabajo por ciclo; si no hay, el libro
 *     publicado.
 *
 * Concurrencia: cada apertura da un `base` (sha256 de lo que se abrió, o
 * «nuevo»). Si al guardar lo guardado ya no es eso, otra persona (u otra
 * pestaña) guardó antes y se rechaza en lugar de pisarlo.
 *
 * Sin SQL: las copias de trabajo son archivos del bucket privado `excels-vista`
 * bajo `trabajo/`, y el servidor entra con la llave de servicio.
 */
import "server-only";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import type { SupabaseClient } from "@supabase/supabase-js";
import { esNombreXlsx } from "./hoja-excel-puro.ts";
import { leerLibroXlsx } from "./leer-xlsx.ts";
import { MAX_JSON_LIBRO, sanearLibroU, type LibroU } from "./libro-univer-puro.ts";
import { aplicarLibroU, libroInicial, xlsxALibroU } from "./libro-editable.ts";
import {
  BUCKET_EXCELS,
  descargar,
  plantillaParaEditorWeb,
  subirPlantilla,
  type ClavePlantilla,
} from "./excel-vista.ts";

type Resultado<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const MIME_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export type ClaveTrabajo =
  | { tipo: "plantilla"; plantilla: ClavePlantilla }
  | { tipo: "calificaciones"; grupoMateriaId: string; profesorId: number }
  | { tipo: "asistencia"; grupoMateriaId: string; evaluacionId: string | null; profesorId: number }
  | { tipo: "libro"; periodoId: string };

/** El archivo que se abriría si no hay nada guardado (la plantilla de hoy). */
export type Origen = () => Promise<Resultado<{ bytes: Uint8Array; avisos?: string[] }>>;

export type AbiertoEnEditor = {
  libro: LibroU;
  /** sha256 de lo que se abrió, o «nuevo» si aún no hay nada guardado. */
  base: string;
  /** Hay una copia guardada (o un borrador) y se abrió esa. */
  guardado: boolean;
  avisos: string[];
};

export const NUEVO = "nuevo";
export const AVISO_CONFLICTO = "Alguien guardó este Excel mientras lo editabas. Cierra el editor y vuelve a abrirlo para ver lo último.";

const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

/** Dónde vive la copia de trabajo (no aplica a plantillas: esas son borradores). */
export function rutaDeTrabajo(c: Exclude<ClaveTrabajo, { tipo: "plantilla" }>): string {
  if (c.tipo === "libro") return `trabajo/libro/${c.periodoId}.xlsx`;
  if (c.tipo === "calificaciones") return `trabajo/calificaciones/${c.grupoMateriaId}/${c.profesorId}.xlsx`;
  return `trabajo/asistencia/${c.grupoMateriaId}/${c.evaluacionId ?? "-"}/${c.profesorId}.xlsx`;
}

/** Lo guardado hoy para esa clave (copia de trabajo o plantilla del nivel). */
async function guardadoDe(supabase: SupabaseClient, c: ClaveTrabajo): Promise<Uint8Array | null> {
  if (c.tipo === "plantilla") return (await plantillaParaEditorWeb(supabase, c.plantilla))?.bytes ?? null;
  return descargar(supabase, rutaDeTrabajo(c));
}

/** Lo que se edita: lo guardado; si no hay, el origen (o la hoja inicial de plantilla). */
async function baseDe(
  supabase: SupabaseClient,
  c: ClaveTrabajo,
  origen: Origen | null,
  yaLeido?: Uint8Array | null,
): Promise<Resultado<{ bytes: Uint8Array; guardado: boolean; avisos: string[] }>> {
  const guardado = yaLeido === undefined ? await guardadoDe(supabase, c) : yaLeido;
  if (guardado) return { ok: true, bytes: guardado, guardado: true, avisos: [] };
  if (c.tipo === "plantilla") {
    return { ok: true, bytes: await libroInicial(), guardado: false, avisos: ["Aún no hay plantilla: empiezas con CURP y NOMBRE."] };
  }
  if (!origen) return { ok: false, error: "No hay un Excel que abrir." };
  const o = await origen();
  if (!o.ok) return o;
  return { ok: true, bytes: o.bytes, guardado: false, avisos: o.avisos ?? [] };
}

/** Abre el Excel de una clave en el formato del editor. */
export async function abrirEnEditor(
  supabase: SupabaseClient,
  c: ClaveTrabajo,
  nombre: string,
  origen: Origen | null,
): Promise<Resultado<AbiertoEnEditor>> {
  const b = await baseDe(supabase, c, origen);
  if (!b.ok) return b;
  const r = await xlsxALibroU(b.bytes, nombre);
  if (!r.ok) return r;
  return {
    ok: true,
    libro: r.libro,
    base: b.guardado ? sha256(b.bytes) : NUEVO,
    guardado: b.guardado,
    avisos: [...b.avisos, ...r.avisos],
  };
}

/**
 * El libro del editor llega comprimido (gzip de su JSON): sin eso, un libro
 * como el de SISEMS pasa del tope de 1 MB de las server actions. Se descomprime
 * con tope (`MAX_JSON_LIBRO`) para que un archivo pequeño no infle la memoria.
 */
export function leerLibroComprimido(comprimido: Uint8Array): Resultado<{ libro: LibroU }> {
  let texto: string;
  try {
    texto = gunzipSync(comprimido, { maxOutputLength: MAX_JSON_LIBRO }).toString("utf8");
  } catch {
    return { ok: false, error: "El libro no llegó completo o es demasiado grande." };
  }
  let crudo: unknown;
  try {
    crudo = JSON.parse(texto);
  } catch {
    return { ok: false, error: "El libro no llegó completo." };
  }
  const s = sanearLibroU(crudo);
  return s.ok ? { ok: true, libro: s.libro } : s;
}

/**
 * Guarda lo editado. `base` es el que dio `abrirEnEditor`; si lo guardado ya
 * cambió, no se pisa. Devuelve el `base` nuevo para seguir guardando.
 */
export async function guardarDesdeEditor(
  supabase: SupabaseClient,
  c: ClaveTrabajo,
  entrada: { base: string; libro: LibroU; nombre: string; por: number },
  origen: Origen | null,
): Promise<Resultado<{ base: string; cambios: number; avisos: string[] }>> {
  const actual = await guardadoDe(supabase, c);
  if ((actual ? sha256(actual) : NUEVO) !== entrada.base) return { ok: false, error: AVISO_CONFLICTO };
  const b = await baseDe(supabase, c, origen, actual);
  if (!b.ok) return b;
  const nombre = esNombreXlsx(entrada.nombre) ? entrada.nombre : `${entrada.nombre || "libro"}.xlsx`;
  const r = await aplicarLibroU(b.bytes, nombre, entrada.libro);
  if (!r.ok) return r;
  if (r.cambios === 0 && b.guardado) return { ok: true, base: entrada.base, cambios: 0, avisos: ["No había cambios que guardar."] };
  // Lo que se guarda tiene que poder enseñarse: las mismas cotas que una subida.
  const leido = await leerLibroXlsx(r.bytes);
  if (!leido.ok) return leido;

  if (c.tipo === "plantilla") {
    const s = await subirPlantilla(supabase, c.plantilla, { nombre, bytes: r.bytes }, entrada.por);
    if (!s.ok) return s;
    return { ok: true, base: sha256(r.bytes), cambios: r.cambios, avisos: [...r.avisos, ...s.avisos] };
  }
  const subida = await supabase.storage
    .from(BUCKET_EXCELS)
    .upload(rutaDeTrabajo(c), r.bytes, { upsert: true, contentType: MIME_XLSX });
  if (subida.error) return { ok: false, error: "No se pudo guardar el archivo." };
  return { ok: true, base: sha256(r.bytes), cambios: r.cambios, avisos: r.avisos };
}

/** La copia de trabajo guardada, para bajarla (y subirla después por el camino de siempre). */
export async function bajarCopiaDeTrabajo(
  supabase: SupabaseClient,
  c: Exclude<ClaveTrabajo, { tipo: "plantilla" }>,
): Promise<Resultado<{ base64: string }>> {
  const bytes = await descargar(supabase, rutaDeTrabajo(c));
  if (!bytes) return { ok: false, error: "Aún no has guardado este Excel desde la web." };
  return { ok: true, base64: Buffer.from(bytes).toString("base64") };
}
