"use server";

/**
 * editor-excel.ts — PROMPT AI (2026-12-15). Abrir, guardar y bajar un Excel
 * editado en el navegador (Univer). «Guardar» SOLO guarda el archivo: no carga
 * datos al sistema ni publica nada para el alumno.
 *
 * Cada tipo exige la MISMA capacidad que ya tiene su descarga o su carga:
 *   · plantilla       → `plantilla.editar_materia` (+ dueño activo o `plantilla.editar`)
 *   · calificaciones  → `materia.descargar_plantilla`
 *   · asistencia      → `asistencia.subir`
 *   · libro de SISEMS → `registro_parciales.cargar`
 * La copia de trabajo de calificaciones y asistencia es de la persona
 * (`PROFESORES.ID` de la sesión, nunca del cliente).
 */
import { exigir } from "@/lib/auth/exigir";
import { puede } from "@/lib/auth/permisos";
import type { PortalSessionPayload } from "@/lib/auth/types";
import { createClient } from "@/lib/supabase/server";
import { autorizarClavePlantilla } from "@/lib/escolar/excel-vista/excel-vista";
import {
  abrirEnEditor,
  bajarCopiaDeTrabajo,
  guardarDesdeEditor,
  leerLibroComprimido,
  type AbiertoEnEditor,
} from "@/lib/escolar/excel-vista/excel-trabajo";
import {
  excelDeAsistenciaParaEditor,
  excelDeCalificacionesParaEditor,
  excelDeLibroParaEditor,
  type ExcelDelEditor,
} from "@/lib/escolar/excel-vista/excel-subidas";
import { leerEntrada, leerFormData } from "@/lib/validacion/leer-form-data";
import {
  esquemaAbrirExcelMateria,
  esquemaClavePlantilla,
  esquemaGuardarExcelLibro,
  esquemaGuardarExcelMateria,
  esquemaGuardarExcelPlantilla,
} from "@/lib/validacion/esquemas-puro";

type Error = { ok: false; error: string };
type Abierto = ({ ok: true } & AbiertoEnEditor & { nombre: string }) | Error;
type Guardado = { ok: true; base: string; cambios: number; avisos: string[] } | Error;
type Bajado = { ok: true; base64: string; nombreArchivo: string } | Error;
type Guardia = Awaited<ReturnType<typeof exigir>>;

const SIN_PERMISO: Error = { ok: false, error: "No tienes permiso para editar este Excel." };
const SIN_ID = "Tu sesión no incluye la identidad de profesor (PROFESORES.ID). Vuelve a iniciar sesión.";
const FALLO: Error = { ok: false, error: "No se pudo completar. Inténtalo de nuevo." };

const profesorDe = (x: unknown): number | null => {
  const n = Number(x);
  return Number.isInteger(n) && n > 0 ? n : null;
};

function registrar(donde: string, err: unknown) {
  console.error(`[editor-excel] ${donde}`, err instanceof Error ? err.message : "error");
}

/** La sesión con su `PROFESORES.ID`, o el error. */
function sesionDe(
  g: Guardia,
): { ok: true; matricula: string; nombre: string; profesorId: number; rol: PortalSessionPayload["rol"] } | Error {
  if (!g.ok || !g.sesion) return SIN_PERMISO;
  const profesorId = profesorDe(g.sesion.profesorId);
  if (!profesorId) return { ok: false, error: SIN_ID };
  return { ok: true, matricula: g.sesion.matricula, nombre: g.sesion.nombre ?? "", profesorId, rol: g.sesion.rol };
}

async function abrirExcel(excel: ExcelDelEditor, supabase: Awaited<ReturnType<typeof createClient>>): Promise<Abierto> {
  if (!excel.ok) return excel;
  const r = await abrirEnEditor(supabase, excel.clave, excel.nombre, excel.origen);
  return r.ok ? { ...r, nombre: excel.nombre } : r;
}

async function guardarExcel(
  excel: ExcelDelEditor,
  supabase: Awaited<ReturnType<typeof createClient>>,
  datos: { base: string; libro: File },
  por: number,
): Promise<Guardado> {
  if (!excel.ok) return excel;
  const l = leerLibroComprimido(new Uint8Array(await datos.libro.arrayBuffer()));
  if (!l.ok) return l;
  return guardarDesdeEditor(supabase, excel.clave, { base: datos.base, libro: l.libro, nombre: excel.nombre, por }, excel.origen);
}

async function bajarExcel(excel: ExcelDelEditor, supabase: Awaited<ReturnType<typeof createClient>>): Promise<Bajado> {
  if (!excel.ok) return excel;
  if (excel.clave.tipo === "plantilla") return FALLO;
  const r = await bajarCopiaDeTrabajo(supabase, excel.clave);
  return r.ok ? { ok: true, base64: r.base64, nombreArchivo: excel.nombre } : r;
}

/* ── Plantillas ─────────────────────────────────────────────────────────── */

async function excelDePlantilla(
  g: Guardia,
  entrada: { vista: "calificaciones" | "asistencia"; alcance: "plantel" | "materia"; grupoMateriaId: string },
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<{ ok: true; excel: ExcelDelEditor; por: number } | Error> {
  const s = sesionDe(g);
  if (!s.ok) return s;
  const a = await autorizarClavePlantilla(supabase, entrada, {
    tieneEditar: puede(s.rol, "plantilla.editar"),
    tieneEditarMateria: true,
    profesorId: s.profesorId,
  });
  if (!a.ok) return a;
  const nombre = `Plantilla de ${entrada.vista} (${entrada.alcance === "plantel" ? "escuela" : "materia"}).xlsx`;
  return { ok: true, excel: { ok: true, clave: { tipo: "plantilla", plantilla: a.clave }, nombre, origen: async () => FALLO }, por: s.profesorId };
}

/** La plantilla de un nivel en el editor: su borrador, o la que rige. */
export async function actionAbrirExcelPlantilla(entrada: unknown): Promise<Abierto> {
  const e = leerEntrada(esquemaClavePlantilla, entrada);
  if (!e.ok) return { ok: false, error: e.error };
  const g = await exigir("plantilla.editar_materia");
  try {
    const supabase = await createClient();
    const x = await excelDePlantilla(g, e.datos, supabase);
    if (!x.ok) return x;
    return await abrirExcel(x.excel, supabase);
  } catch (err) {
    registrar("actionAbrirExcelPlantilla", err);
    return FALLO;
  }
}

/** Guarda la plantilla editada como BORRADOR de su nivel. */
export async function actionGuardarExcelPlantilla(formData: FormData): Promise<Guardado> {
  const e = leerFormData(esquemaGuardarExcelPlantilla, formData);
  if (!e.ok) return { ok: false, error: e.error };
  const g = await exigir("plantilla.editar_materia");
  try {
    const supabase = await createClient();
    const x = await excelDePlantilla(g, e.datos, supabase);
    if (!x.ok) return x;
    return await guardarExcel(x.excel, supabase, e.datos, x.por);
  } catch (err) {
    registrar("actionGuardarExcelPlantilla", err);
    return FALLO;
  }
}

/* ── Calificaciones de una materia ──────────────────────────────────────── */

export async function actionAbrirExcelCalificaciones(entrada: unknown): Promise<Abierto> {
  const e = leerEntrada(esquemaAbrirExcelMateria, entrada);
  if (!e.ok) return { ok: false, error: e.error };
  const s = sesionDe(await exigir("materia.descargar_plantilla"));
  if (!s.ok) return s;
  try {
    const supabase = await createClient();
    const excel = await excelDeCalificacionesParaEditor(supabase, { ...e.datos, evaluacionId: e.datos.evaluacionId || null }, s);
    return await abrirExcel(excel, supabase);
  } catch (err) {
    registrar("actionAbrirExcelCalificaciones", err);
    return FALLO;
  }
}

export async function actionGuardarExcelCalificaciones(formData: FormData): Promise<Guardado> {
  const e = leerFormData(esquemaGuardarExcelMateria, formData);
  if (!e.ok) return { ok: false, error: e.error };
  const s = sesionDe(await exigir("materia.descargar_plantilla"));
  if (!s.ok) return s;
  try {
    const supabase = await createClient();
    const excel = await excelDeCalificacionesParaEditor(supabase, { ...e.datos, evaluacionId: e.datos.evaluacionId || null }, s);
    return await guardarExcel(excel, supabase, e.datos, s.profesorId);
  } catch (err) {
    registrar("actionGuardarExcelCalificaciones", err);
    return FALLO;
  }
}

export async function actionBajarExcelCalificaciones(entrada: unknown): Promise<Bajado> {
  const e = leerEntrada(esquemaAbrirExcelMateria, entrada);
  if (!e.ok) return { ok: false, error: e.error };
  const s = sesionDe(await exigir("materia.descargar_plantilla"));
  if (!s.ok) return s;
  try {
    const supabase = await createClient();
    const excel = await excelDeCalificacionesParaEditor(supabase, { ...e.datos, evaluacionId: e.datos.evaluacionId || null }, s);
    return await bajarExcel(excel, supabase);
  } catch (err) {
    registrar("actionBajarExcelCalificaciones", err);
    return FALLO;
  }
}

/* ── Asistencia de una materia ──────────────────────────────────────────── */

export async function actionAbrirExcelAsistencia(entrada: unknown): Promise<Abierto> {
  const e = leerEntrada(esquemaAbrirExcelMateria, entrada);
  if (!e.ok) return { ok: false, error: e.error };
  const s = sesionDe(await exigir("asistencia.subir"));
  if (!s.ok) return s;
  try {
    const supabase = await createClient();
    const excel = await excelDeAsistenciaParaEditor(supabase, { ...e.datos, evaluacionId: e.datos.evaluacionId || null }, s);
    return await abrirExcel(excel, supabase);
  } catch (err) {
    registrar("actionAbrirExcelAsistencia", err);
    return FALLO;
  }
}

export async function actionGuardarExcelAsistencia(formData: FormData): Promise<Guardado> {
  const e = leerFormData(esquemaGuardarExcelMateria, formData);
  if (!e.ok) return { ok: false, error: e.error };
  const s = sesionDe(await exigir("asistencia.subir"));
  if (!s.ok) return s;
  try {
    const supabase = await createClient();
    const excel = await excelDeAsistenciaParaEditor(supabase, { ...e.datos, evaluacionId: e.datos.evaluacionId || null }, s);
    return await guardarExcel(excel, supabase, e.datos, s.profesorId);
  } catch (err) {
    registrar("actionGuardarExcelAsistencia", err);
    return FALLO;
  }
}

export async function actionBajarExcelAsistencia(entrada: unknown): Promise<Bajado> {
  const e = leerEntrada(esquemaAbrirExcelMateria, entrada);
  if (!e.ok) return { ok: false, error: e.error };
  const s = sesionDe(await exigir("asistencia.subir"));
  if (!s.ok) return s;
  try {
    const supabase = await createClient();
    const excel = await excelDeAsistenciaParaEditor(supabase, { ...e.datos, evaluacionId: e.datos.evaluacionId || null }, s);
    return await bajarExcel(excel, supabase);
  } catch (err) {
    registrar("actionBajarExcelAsistencia", err);
    return FALLO;
  }
}

/* ── Libro de SISEMS ────────────────────────────────────────────────────── */

export async function actionAbrirExcelLibro(): Promise<Abierto> {
  const s = sesionDe(await exigir("registro_parciales.cargar"));
  if (!s.ok) return s;
  try {
    const supabase = await createClient();
    return await abrirExcel(await excelDeLibroParaEditor(supabase), supabase);
  } catch (err) {
    registrar("actionAbrirExcelLibro", err);
    return FALLO;
  }
}

export async function actionGuardarExcelLibro(formData: FormData): Promise<Guardado> {
  const e = leerFormData(esquemaGuardarExcelLibro, formData);
  if (!e.ok) return { ok: false, error: e.error };
  const s = sesionDe(await exigir("registro_parciales.cargar"));
  if (!s.ok) return s;
  try {
    const supabase = await createClient();
    return await guardarExcel(await excelDeLibroParaEditor(supabase), supabase, e.datos, s.profesorId);
  } catch (err) {
    registrar("actionGuardarExcelLibro", err);
    return FALLO;
  }
}

export async function actionBajarExcelLibro(): Promise<Bajado> {
  const s = sesionDe(await exigir("registro_parciales.cargar"));
  if (!s.ok) return s;
  try {
    const supabase = await createClient();
    return await bajarExcel(await excelDeLibroParaEditor(supabase), supabase);
  } catch (err) {
    registrar("actionBajarExcelLibro", err);
    return FALLO;
  }
}
