/**
 * leer-xlsx.ts — PROMPT AH (2026-12-15). Un .xlsx → `HojaLeida[]` con ExcelJS.
 *
 * SOLO servidor: junto con `escribir-xlsx.ts`, es lo único del repo que importa
 * `exceljs`, y nunca llega al navegador (la suite lo comprueba). Lee con
 * `xlsx.load(buffer)`, que va por JSZip: no usa el lector por stream (unzipper)
 * ni escribe nada en disco. Antes de cargar se quitan del paquete los dibujos,
 * comentarios y tablas (`paqueteParaLeer`).
 *
 * Lee los valores que GUARDÓ Excel (no recalcula fórmulas) y solo el formato de
 * la lista cerrada (`EstiloCelda`); imágenes, gráficas, hipervínculos,
 * validaciones, comentarios y formato condicional se ignoran.
 */
import "server-only";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import {
  bordeDesdeExcel,
  colorDesdeExcel,
  excedeLimites,
  recortarTamano,
  textoMostrado,
  type CeldaLeida,
  type Combinada,
  type EstiloCelda,
  type HojaLeida,
} from "./hoja-excel-puro.ts";

export type LibroLeido = { ok: true; hojas: HojaLeida[] } | { ok: false; error: string };

/** "B3" → { f: 2, c: 1 } (desde 0). */
function posicion(ref: string): { f: number; c: number } | null {
  const m = /^\$?([A-Z]{1,3})\$?(\d+)$/i.exec(ref.trim());
  if (!m) return null;
  let c = 0;
  for (const ch of m[1]!.toUpperCase()) c = c * 26 + (ch.charCodeAt(0) - 64);
  return { f: Number(m[2]) - 1, c: c - 1 };
}

function combinadasDe(hoja: ExcelJS.Worksheet): Combinada[] {
  const rangos = ((hoja.model as { merges?: string[] }).merges ?? []) as string[];
  const res: Combinada[] = [];
  for (const r of rangos) {
    const [a, b] = r.split(":");
    const p1 = a ? posicion(a) : null;
    const p2 = b ? posicion(b) : p1;
    if (p1 && p2) res.push({ f1: p1.f, c1: p1.c, f2: p2.f, c2: p2.c });
  }
  return res;
}

/** El valor que se ve: el resultado guardado si es fórmula. */
function valorResuelto(v: ExcelJS.CellValue): { valor: unknown; formula: boolean; sinResultado: boolean } {
  if (v && typeof v === "object" && !(v instanceof Date)) {
    if ("formula" in v || "sharedFormula" in v) {
      const r = (v as { result?: unknown }).result;
      const sin = r === undefined || r === null;
      const res = r && typeof r === "object" && "error" in (r as object) ? String((r as { error: unknown }).error) : r;
      return { valor: sin ? "" : res, formula: true, sinResultado: sin };
    }
    if ("richText" in v) {
      return { valor: (v.richText as { text: string }[]).map((t) => t.text).join(""), formula: false, sinResultado: false };
    }
    if ("text" in v) return { valor: String((v as { text: unknown }).text ?? ""), formula: false, sinResultado: false };
    if ("error" in v) return { valor: String((v as { error: unknown }).error), formula: false, sinResultado: false };
  }
  return { valor: v, formula: false, sinResultado: false };
}

function estiloDe(celda: ExcelJS.Cell): EstiloCelda | undefined {
  const e: EstiloCelda = {};
  const f = celda.font;
  if (f?.bold) e.negrita = true;
  if (f?.italic) e.cursiva = true;
  const tam = recortarTamano(f?.size);
  if (tam !== undefined && tam !== 11) e.tamPt = tam;
  const color = colorDesdeExcel(f?.color as never);
  if (color && color !== "#000000") e.color = color;
  const relleno = celda.fill;
  if (relleno && relleno.type === "pattern" && relleno.pattern === "solid") {
    const fondo = colorDesdeExcel(relleno.fgColor as never);
    if (fondo) e.fondo = fondo;
  }
  const al = celda.alignment;
  if (al?.horizontal === "left" || al?.horizontal === "center" || al?.horizontal === "right") e.alinH = al.horizontal;
  else if (al?.horizontal === "centerContinuous") e.alinH = "center";
  if (al?.vertical === "top" || al?.vertical === "bottom") e.alinV = al.vertical;
  else if (al?.vertical === "middle") e.alinV = "middle";
  if (al?.wrapText) e.ajustar = true;
  const b = celda.border;
  if (b) {
    const bordes = {
      t: bordeDesdeExcel(b.top?.style),
      r: bordeDesdeExcel(b.right?.style),
      b: bordeDesdeExcel(b.bottom?.style),
      l: bordeDesdeExcel(b.left?.style),
    };
    if (bordes.t || bordes.r || bordes.b || bordes.l) {
      e.bordes = Object.fromEntries(Object.entries(bordes).filter(([, v]) => v)) as EstiloCelda["bordes"];
    }
  }
  return Object.keys(e).length ? e : undefined;
}

function leerHoja(hoja: ExcelJS.Worksheet, filas: number, columnas: number): HojaLeida {
  const celdas: (CeldaLeida | null)[][] = [];
  const altos: (number | null)[] = [];
  const filasOcultas: number[] = [];
  for (let f = 1; f <= filas; f++) {
    const row = hoja.getRow(f);
    altos.push(typeof row.height === "number" ? Math.round((row.height * 4) / 3) : null);
    if (row.hidden) filasOcultas.push(f - 1);
    const fila: (CeldaLeida | null)[] = [];
    for (let c = 1; c <= columnas; c++) {
      const cel = row.getCell(c);
      // Una celda cubierta por una combinada repite el valor del ancla: no cuenta.
      const esEsclava = cel.isMerged && cel.master && cel.master.address !== cel.address;
      const { valor, formula, sinResultado } = esEsclava
        ? { valor: null, formula: false, sinResultado: false }
        : valorResuelto(cel.value);
      const texto = textoMostrado(valor, cel.numFmt);
      const estilo = estiloDe(cel);
      if (!texto && !estilo && !formula) {
        fila.push(null);
        continue;
      }
      fila.push({
        texto,
        ...(formula ? { formula: true } : {}),
        ...(sinResultado ? { sinResultado: true } : {}),
        ...(estilo ? { estilo } : {}),
      });
    }
    celdas.push(fila);
  }
  const anchos: (number | null)[] = [];
  const columnasOcultas: number[] = [];
  for (let c = 1; c <= columnas; c++) {
    const col = hoja.getColumn(c);
    anchos.push(typeof col.width === "number" ? Math.round(col.width * 7 + 5) : null);
    if (col.hidden) columnasOcultas.push(c - 1);
  }
  return { nombre: hoja.name, celdas, combinadas: combinadasDe(hoja).filter((m) => m.f1 < filas && m.c1 < columnas), anchos, altos, filasOcultas, columnasOcultas };
}

/** Lo único del paquete que hace falta para valores y formato. */
const PARTES_QUE_SE_LEEN =
  /^(\[Content_Types\]\.xml|_rels\/\.rels|xl\/workbook\.xml|xl\/_rels\/workbook\.xml\.rels|xl\/styles\.xml|xl\/sharedStrings\.xml|xl\/theme\/[^/]+\.xml|xl\/worksheets\/[^/]+\.xml)$/;

/** Nodos de la hoja que apuntan a lo que se quitó del paquete. */
export const NODOS_IGNORADOS = ["drawing", "legacyDrawing", "legacyDrawingHF", "picture", "tableParts"];

/**
 * El paquete sin dibujos, comentarios, tablas ni vínculos externos. ExcelJS 4.4
 * truena con libros que NO hizo Excel (el de SISEMS usa rutas absolutas en sus
 * relaciones: «reading 'anchors'», «reading 'comments'»), y nada de eso se enseña
 * (decisión 6). Se queda solo lo que da valores y formato.
 */
export async function paqueteParaLeer(bytes: Uint8Array): Promise<ArrayBuffer> {
  const zip = await JSZip.loadAsync(bytes);
  for (const nombre of Object.keys(zip.files)) {
    // Las carpetas no: quitar «xl/» borraría todo lo que lleva dentro.
    if (zip.files[nombre]!.dir) continue;
    if (!PARTES_QUE_SE_LEEN.test(nombre)) zip.remove(nombre);
  }
  return zip.generateAsync({ type: "arraybuffer" });
}

/**
 * Lo que de verdad ocupa la hoja: la última fila y la última columna con un
 * valor (o tocadas por una combinada). Excel guarda a veces cientos de filas que
 * solo tienen formato; esas no cuentan ni para las cotas ni para leer.
 */
function extension(hoja: ExcelJS.Worksheet, combinadas: Combinada[]): { filas: number; columnas: number } {
  let filas = 0;
  let columnas = 0;
  hoja.eachRow({ includeEmpty: false }, (row, n) => {
    row.eachCell({ includeEmpty: false }, (cel, c) => {
      const v = cel.value;
      if (v === null || v === undefined || v === "") return;
      if (n > filas) filas = n;
      if (c > columnas) columnas = c;
    });
  });
  for (const m of combinadas) {
    if (m.f1 < filas) filas = Math.max(filas, m.f2 + 1);
    if (m.c1 < columnas) columnas = Math.max(columnas, m.c2 + 1);
  }
  return { filas, columnas };
}

/**
 * Lee un .xlsx entero. Las hojas OCULTAS no se leen (no se enseñan). Aplica las
 * cotas de `LIMITES_EXCEL` antes de leer celda alguna.
 */
export async function leerLibroXlsx(datos: ArrayBuffer | Uint8Array): Promise<LibroLeido> {
  const bytes = datos instanceof Uint8Array ? datos : new Uint8Array(datos);
  const porTamano = excedeLimites({ bytes: bytes.byteLength, hojas: 0, filas: 0, columnas: 0 });
  if (porTamano) return { ok: false, error: porTamano };
  const libro = new ExcelJS.Workbook();
  try {
    await libro.xlsx.load(await paqueteParaLeer(bytes), { ignoreNodes: NODOS_IGNORADOS } as never);
  } catch {
    return { ok: false, error: "No se pudo leer el archivo: ¿es un .xlsx guardado con Excel?" };
  }
  const visibles = libro.worksheets.filter((h) => h.state !== "hidden" && h.state !== "veryHidden");
  const hojas: HojaLeida[] = [];
  for (const h of visibles) {
    const { filas, columnas } = extension(h, combinadasDe(h));
    const error = excedeLimites({ bytes: bytes.byteLength, hojas: visibles.length, filas, columnas });
    if (error) return { ok: false, error: `${error} (hoja «${h.name}»)` };
    hojas.push(leerHoja(h, filas, columnas));
  }
  if (hojas.length === 0) return { ok: false, error: "El libro no tiene hojas visibles." };
  return { ok: true, hojas };
}
