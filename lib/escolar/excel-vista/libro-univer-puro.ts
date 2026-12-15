/**
 * libro-univer-puro.ts — PROMPT AI (2026-12-15). Editar el Excel en el navegador.
 *
 * El editor es Univer (hoja de cálculo completa, Apache-2.0). Univer guarda un
 * libro como JSON (`IWorkbookData`); aquí está lo que traduce entre ese JSON y
 * el formato de ExcelJS SIN tocar archivos, y por eso se prueba con Node:
 *
 *   · Los tipos del subconjunto de `IWorkbookData` que se usa (`LibroU`). Son
 *     propios a propósito: el servidor no importa Univer.
 *   · Estilo de ExcelJS ↔ estilo de Univer (`estiloXlsxAUniver` / `estiloUniverAXlsx`):
 *     fuente, color, relleno, alineación, ajuste, bordes y formato de número.
 *   · Medidas: ancho de columna (caracteres ↔ px) y alto de fila (pt ↔ px).
 *   · `sanearLibroU`: lo que llega del navegador es DATO AJENO. Se valida forma,
 *     cotas (`LIMITES_EXCEL`), nombres de hoja, colores y longitudes antes de
 *     escribir una sola celda.
 *   · `contenidoDeCelda`: el valor o la fórmula que se escribe de una celda.
 *
 * El archivo original manda: al guardar se escriben SOLO las celdas que cambiaron
 * (`libro-editable.ts`), así que lo que el editor no entiende (imágenes,
 * validaciones, texto enriquecido de celdas no tocadas) se queda como estaba.
 */
import { LIMITES_EXCEL, colorDesdeExcel } from "./hoja-excel-puro.ts";

/* ── Subconjunto de IWorkbookData ───────────────────────────────────────── */

export type ColorU = { rgb?: string | null };
export type BordeU = { s?: number; cl?: ColorU | null };
export type EstiloU = {
  ff?: string | null;
  fs?: number;
  it?: 0 | 1;
  bl?: 0 | 1;
  ul?: { s?: 0 | 1 } | null;
  st?: { s?: 0 | 1 } | null;
  cl?: ColorU | null;
  bg?: ColorU | null;
  bd?: { t?: BordeU | null; r?: BordeU | null; b?: BordeU | null; l?: BordeU | null } | null;
  ht?: number | null;
  vt?: number | null;
  tb?: number | null;
  n?: { pattern?: string } | null;
};
export type CeldaU = {
  v?: string | number | boolean | null;
  f?: string | null;
  t?: number | null;
  s?: string | EstiloU | null;
  /** Texto con formato (Univer lo crea con saltos de línea). Solo se lee su texto. */
  p?: { body?: { dataStream?: string } } | null;
};
export type RangoU = { startRow: number; endRow: number; startColumn: number; endColumn: number };
export type HojaU = {
  id: string;
  name: string;
  hidden?: 0 | 1;
  rowCount: number;
  columnCount: number;
  defaultColumnWidth?: number;
  defaultRowHeight?: number;
  freeze?: { xSplit: number; ySplit: number; startRow: number; startColumn: number };
  cellData: Record<string, Record<string, CeldaU>>;
  mergeData: RangoU[];
  rowData: Record<string, { h?: number; hd?: 0 | 1 }>;
  columnData: Record<string, { w?: number; hd?: 0 | 1 }>;
};
export type LibroU = {
  id: string;
  name: string;
  sheetOrder: string[];
  sheets: Record<string, HojaU>;
  styles: Record<string, EstiloU>;
};

/* ── Estilo de ExcelJS (solo los campos que se traducen) ────────────────── */

type ColorX = { argb?: unknown; theme?: unknown; tint?: unknown; indexed?: unknown };
export type BordeX = { style?: string; color?: { argb: string } };
export type EstiloX = {
  font?: {
    name?: string;
    size?: number;
    bold?: boolean;
    italic?: boolean;
    underline?: boolean | string;
    strike?: boolean;
    color?: ColorX;
  };
  fill?: { type?: string; pattern?: string; fgColor?: ColorX };
  alignment?: { horizontal?: string; vertical?: string; wrapText?: boolean };
  border?: { top?: BordeX; right?: BordeX; bottom?: BordeX; left?: BordeX };
  numFmt?: string;
};

/** Estilo de borde de Excel ↔ número de `BorderStyleTypes` de Univer. */
const BORDES = [
  "",
  "thin",
  "hair",
  "dotted",
  "dashed",
  "dashDot",
  "dashDotDot",
  "double",
  "medium",
  "mediumDashed",
  "mediumDashDot",
  "mediumDashDotDot",
  "slantDashDot",
  "thick",
] as const;

const ALIN_H: Record<string, number> = { left: 1, center: 2, centerContinuous: 2, right: 3, justify: 4, distributed: 6 };
const ALIN_H_INV: Record<number, string> = { 1: "left", 2: "center", 3: "right", 4: "justify", 5: "justify", 6: "distributed" };
const ALIN_V: Record<string, number> = { top: 1, middle: 2, bottom: 3 };
const ALIN_V_INV: Record<number, string> = { 1: "top", 2: "middle", 3: "bottom" };
/** `WrapStrategy.WRAP` de Univer. */
const AJUSTAR = 3;

const HEX6 = /^#[0-9a-f]{6}$/i;

/** `#rrggbb` o `rgb(r,g,b)` → `FFRRGGBB` de ExcelJS; `undefined` si no es color. */
export function hexAArgb(color: unknown): string | undefined {
  if (typeof color !== "string") return undefined;
  const t = color.trim();
  if (HEX6.test(t)) return `FF${t.slice(1).toUpperCase()}`;
  const m = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i.exec(t);
  if (!m) return undefined;
  const canales = [m[1], m[2], m[3]].map((x) => Math.min(255, Number(x)));
  return `FF${canales.map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

/** Excel → Univer. `null` si la celda no lleva formato que traducir. */
export function estiloXlsxAUniver(e: EstiloX | null | undefined): EstiloU | null {
  if (!e) return null;
  const s: EstiloU = {};
  const f = e.font;
  if (f) {
    // Hay libros (el de SISEMS) que guardan el nombre entre comillas.
    const nombre = typeof f.name === "string" ? f.name.replace(/^"+|"+$/g, "").trim() : "";
    if (nombre && nombre !== "Calibri") s.ff = nombre;
    if (typeof f.size === "number" && Number.isFinite(f.size) && f.size !== 11) s.fs = f.size;
    if (f.bold) s.bl = 1;
    if (f.italic) s.it = 1;
    if (f.underline && f.underline !== "none") s.ul = { s: 1 };
    if (f.strike) s.st = { s: 1 };
    const color = colorDesdeExcel(f.color as never);
    if (color && color !== "#000000") s.cl = { rgb: color };
  }
  if (e.fill?.type === "pattern" && e.fill.pattern === "solid") {
    const fondo = colorDesdeExcel(e.fill.fgColor as never);
    if (fondo) s.bg = { rgb: fondo };
  }
  const a = e.alignment;
  if (a) {
    if (a.horizontal && ALIN_H[a.horizontal]) s.ht = ALIN_H[a.horizontal]!;
    if (a.vertical && ALIN_V[a.vertical]) s.vt = ALIN_V[a.vertical]!;
    if (a.wrapText) s.tb = AJUSTAR;
  }
  const b = e.border;
  if (b) {
    const bd: NonNullable<EstiloU["bd"]> = {};
    const lados = { t: b.top, r: b.right, b: b.bottom, l: b.left } as const;
    for (const k of ["t", "r", "b", "l"] as const) {
      const lado = lados[k];
      const n = lado?.style ? BORDES.indexOf(lado.style as (typeof BORDES)[number]) : -1;
      if (n > 0) bd[k] = { s: n, cl: { rgb: colorDesdeExcel(lado!.color as never) ?? "#000000" } };
    }
    if (Object.keys(bd).length) s.bd = bd;
  }
  if (typeof e.numFmt === "string" && e.numFmt && e.numFmt !== "General") s.n = { pattern: e.numFmt };
  return Object.keys(s).length ? s : null;
}

/** Univer → Excel. Lo que no se traduce queda fuera (y el original se conserva). */
export function estiloUniverAXlsx(s: EstiloU | null | undefined): EstiloX {
  const e: EstiloX = {};
  if (!s) return e;
  const font: NonNullable<EstiloX["font"]> = {};
  if (s.ff) font.name = s.ff;
  if (typeof s.fs === "number") font.size = s.fs;
  if (s.bl === 1) font.bold = true;
  if (s.it === 1) font.italic = true;
  if (s.ul?.s === 1) font.underline = true;
  if (s.st?.s === 1) font.strike = true;
  const cl = hexAArgb(s.cl?.rgb);
  if (cl) font.color = { argb: cl };
  if (Object.keys(font).length) e.font = font;
  const bg = hexAArgb(s.bg?.rgb);
  if (bg) e.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bg } };
  const alignment: NonNullable<EstiloX["alignment"]> = {};
  if (s.ht && ALIN_H_INV[s.ht]) alignment.horizontal = ALIN_H_INV[s.ht];
  if (s.vt && ALIN_V_INV[s.vt]) alignment.vertical = ALIN_V_INV[s.vt];
  if (s.tb === AJUSTAR) alignment.wrapText = true;
  if (Object.keys(alignment).length) e.alignment = alignment;
  if (s.bd) {
    const border: NonNullable<EstiloX["border"]> = {};
    const nombres = { t: "top", r: "right", b: "bottom", l: "left" } as const;
    for (const k of ["t", "r", "b", "l"] as const) {
      const lado = s.bd[k];
      const estilo = typeof lado?.s === "number" ? BORDES[lado.s] : "";
      if (estilo) border[nombres[k]] = { style: estilo, color: { argb: hexAArgb(lado?.cl?.rgb) ?? "FF000000" } };
    }
    if (Object.keys(border).length) e.border = border;
  }
  if (s.n?.pattern) e.numFmt = s.n.pattern;
  return e;
}

/** El estilo de una celda, resuelto contra la tabla de estilos del libro. */
export function estiloDe(c: CeldaU | null | undefined, estilos: Record<string, EstiloU>): EstiloU | null {
  if (!c?.s) return null;
  if (typeof c.s === "string") return estilos[c.s] ?? null;
  return c.s;
}

/** Clave estable de un estilo (para comparar antes/después y para deduplicar). */
export function claveEstilo(s: EstiloU | null | undefined): string {
  const x = estiloUniverAXlsx(s);
  return Object.keys(x).length ? estable(x) : "";
}

/** JSON con las claves ordenadas a todo nivel. */
function estable(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(estable).join(",")}]`;
  if (x && typeof x === "object") {
    return `{${Object.keys(x)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${estable((x as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(x);
}

/* ── Medidas ────────────────────────────────────────────────────────────── */

/** Ancho de columna de Excel (caracteres) → px. Es la misma regla del visor. */
export const anchoAPx = (w: number) => Math.round(w * 7 + 5);
export const pxAAncho = (px: number) => Math.max(0, Math.round(((px - 5) / 7) * 100) / 100);
/** Alto de fila de Excel (pt) → px. */
export const altoAPx = (pt: number) => Math.round((pt * 4) / 3);
export const pxAAlto = (px: number) => Math.max(0, Math.round(px * 0.75 * 100) / 100);
/** Lo que mide una celda de Excel sin cambiar: 8.43 caracteres × 15 pt. */
export const ANCHO_PX_POR_OMISION = 64;
export const ALTO_PX_POR_OMISION = 20;

/* ── Valores ────────────────────────────────────────────────────────────── */

const EPOCH_EXCEL = Date.UTC(1899, 11, 30);

/** Una fecha de ExcelJS → número de serie de Excel (lo que entiende Univer). */
export function serialDeFecha(d: Date): number {
  return Math.round(((d.getTime() - EPOCH_EXCEL) / 86400000) * 1e8) / 1e8;
}

export type Contenido =
  | { tipo: "vacio" }
  | { tipo: "valor"; valor: string | number | boolean }
  | { tipo: "formula"; formula: string; resultado: string | number | boolean | null };

const ES_ERROR = /^#(NULL!|DIV\/0!|VALUE!|REF!|NAME\?|NUM!|N\/A|SPILL!|CALC!|GETTING_DATA)$/;

/** El texto de una celda con formato (`p`): Univer separa párrafos con `\r`. */
function textoDeP(p: CeldaU["p"]): string | null {
  const flujo = p?.body?.dataStream;
  if (typeof flujo !== "string") return null;
  return flujo.replace(/\r\n$/, "").replace(/\r\n|\r/g, "\n");
}

/** Lo que se escribe de una celda de Univer. */
export function contenidoDeCelda(c: CeldaU | null | undefined): Contenido {
  if (!c) return { tipo: "vacio" };
  const f = typeof c.f === "string" ? c.f.trim() : "";
  const crudo = c.v ?? textoDeP(c.p);
  let valor: string | number | boolean | null = crudo === undefined ? null : crudo;
  if (c.t === 2 && typeof valor === "string" && valor.trim() !== "" && Number.isFinite(Number(valor))) valor = Number(valor);
  if (c.t === 3 && (valor === 1 || valor === 0 || valor === "1" || valor === "0")) valor = valor === 1 || valor === "1";
  if (typeof valor === "string" && /^(TRUE|FALSE)$/.test(valor) && c.t === 3) valor = valor === "TRUE";
  if (f.startsWith("=") && f.length > 1) return { tipo: "formula", formula: f.slice(1), resultado: valor };
  if (valor === null || valor === "") return { tipo: "vacio" };
  return { tipo: "valor", valor };
}

/** ¿Es un error de fórmula (`#N/A`, `#NAME?`…)? */
export function esErrorExcel(v: unknown): boolean {
  return typeof v === "string" && ES_ERROR.test(v.trim());
}

/** Dos contenidos son el mismo (para escribir solo lo que cambió). */
export function mismoContenido(a: Contenido, b: Contenido): boolean {
  if (a.tipo !== b.tipo) return false;
  if (a.tipo === "vacio") return true;
  if (a.tipo === "valor" && b.tipo === "valor") {
    if (typeof a.valor === "number" && typeof b.valor === "number") return Math.abs(a.valor - b.valor) < 1e-9;
    return a.valor === b.valor;
  }
  if (a.tipo === "formula" && b.tipo === "formula") return a.formula.replace(/\s+/g, "") === b.formula.replace(/\s+/g, "");
  return false;
}

/* ── Saneado de lo que llega del navegador ──────────────────────────────── */

type Saneado = { ok: true; libro: LibroU } | { ok: false; error: string };

const NOMBRE_HOJA_PROHIBIDO = /[\\/?*[\]:]/;
export const MAX_TEXTO_CELDA = 32767;
export const MAX_FORMULA = 8192;
/** Lo más que puede pesar el JSON del libro ya descomprimido. */
export const MAX_JSON_LIBRO = 12 * 1024 * 1024;

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const entero = (x: unknown, min: number, max: number): number | null =>
  typeof x === "number" && Number.isInteger(x) && x >= min && x <= max ? x : null;
const indice = (k: string, max: number): number | null => (/^\d+$/.test(k) ? entero(Number(k), 0, max - 1) : null);

function sanearColor(x: unknown): ColorU | null {
  if (!esObjeto(x)) return null;
  const argb = hexAArgb(x.rgb);
  return argb ? { rgb: `#${argb.slice(2).toLowerCase()}` } : null;
}

function sanearEstilo(x: unknown): EstiloU | null {
  if (!esObjeto(x)) return null;
  const s: EstiloU = {};
  if (typeof x.ff === "string" && x.ff.length <= 64 && /^[^\u0000-\u001f<>"&]+$/.test(x.ff)) s.ff = x.ff;
  if (typeof x.fs === "number" && x.fs >= 1 && x.fs <= 409) s.fs = Math.round(x.fs * 2) / 2;
  if (x.bl === 1) s.bl = 1;
  if (x.it === 1) s.it = 1;
  if (esObjeto(x.ul) && x.ul.s === 1) s.ul = { s: 1 };
  if (esObjeto(x.st) && x.st.s === 1) s.st = { s: 1 };
  const cl = sanearColor(x.cl);
  if (cl) s.cl = cl;
  const bg = sanearColor(x.bg);
  if (bg) s.bg = bg;
  const ht = entero(x.ht, 1, 6);
  if (ht) s.ht = ht;
  const vt = entero(x.vt, 1, 3);
  if (vt) s.vt = vt;
  if (x.tb === AJUSTAR) s.tb = AJUSTAR;
  if (esObjeto(x.bd)) {
    const bd: NonNullable<EstiloU["bd"]> = {};
    for (const k of ["t", "r", "b", "l"] as const) {
      const lado = x.bd[k];
      if (!esObjeto(lado)) continue;
      const n = entero(lado.s, 1, BORDES.length - 1);
      if (n) bd[k] = { s: n, cl: sanearColor(lado.cl) ?? { rgb: "#000000" } };
    }
    if (Object.keys(bd).length) s.bd = bd;
  }
  if (esObjeto(x.n) && typeof x.n.pattern === "string" && x.n.pattern.length <= 255) s.n = { pattern: x.n.pattern };
  return Object.keys(s).length ? s : null;
}

function sanearCelda(x: unknown, estilos: Record<string, EstiloU>): { ok: true; celda: CeldaU | null } | { ok: false; error: string } {
  if (!esObjeto(x)) return { ok: true, celda: null };
  const c: CeldaU = {};
  if (typeof x.v === "string") {
    if (x.v.length > MAX_TEXTO_CELDA) return { ok: false, error: "Una celda tiene más texto del que admite Excel." };
    c.v = x.v;
  } else if (typeof x.v === "number" && Number.isFinite(x.v)) c.v = x.v;
  else if (typeof x.v === "boolean") c.v = x.v;
  if (typeof x.f === "string" && x.f.trim()) {
    if (x.f.length > MAX_FORMULA) return { ok: false, error: "Una fórmula es demasiado larga." };
    c.f = x.f;
  }
  const t = entero(x.t, 1, 4);
  if (t) c.t = t;
  if (typeof x.s === "string" && estilos[x.s]) c.s = x.s;
  else if (esObjeto(x.s)) {
    const s = sanearEstilo(x.s);
    if (s) c.s = s;
  }
  if (c.v === undefined && esObjeto(x.p) && esObjeto(x.p.body) && typeof x.p.body.dataStream === "string") {
    if (x.p.body.dataStream.length > MAX_TEXTO_CELDA) return { ok: false, error: "Una celda tiene más texto del que admite Excel." };
    c.p = { body: { dataStream: x.p.body.dataStream } };
  }
  return { ok: true, celda: Object.keys(c).length ? c : null };
}

/**
 * Valida el libro que manda el editor. Rechaza (no recorta) lo que pase de las
 * cotas: un libro que no cabe en `LIMITES_EXCEL` tampoco lo podría enseñar el visor.
 */
export function sanearLibroU(x: unknown): Saneado {
  if (!esObjeto(x) || !esObjeto(x.sheets) || !Array.isArray(x.sheetOrder)) return { ok: false, error: "El libro no tiene la forma esperada." };
  const estilos: Record<string, EstiloU> = {};
  if (esObjeto(x.styles)) {
    const claves = Object.keys(x.styles);
    if (claves.length > 50000) return { ok: false, error: "El libro tiene demasiados estilos." };
    for (const k of claves) {
      if (k.length > 64) continue;
      const s = sanearEstilo(x.styles[k]);
      if (s) estilos[k] = s;
    }
  }
  const orden = x.sheetOrder.filter((id): id is string => typeof id === "string" && esObjeto((x.sheets as Record<string, unknown>)[id]));
  if (orden.length === 0) return { ok: false, error: "El libro no tiene hojas." };
  if (orden.length > LIMITES_EXCEL.hojas) return { ok: false, error: `El libro pasa de ${LIMITES_EXCEL.hojas} hojas.` };
  const sheets: Record<string, HojaU> = {};
  const nombres = new Set<string>();
  for (const id of orden) {
    const h: Record<string, unknown> = (x.sheets as Record<string, Record<string, unknown>>)[id]!;
    const name = typeof h.name === "string" ? h.name.trim() : "";
    if (!name || name.length > 31 || NOMBRE_HOJA_PROHIBIDO.test(name)) return { ok: false, error: "Un nombre de hoja no es válido en Excel (máx. 31 caracteres, sin \\ / ? * [ ] :)." };
    if (nombres.has(name.toLowerCase())) return { ok: false, error: `Hay dos hojas llamadas «${name}».` };
    nombres.add(name.toLowerCase());
    const hoja: HojaU = {
      id: id.slice(0, 64),
      name,
      ...(h.hidden === 1 ? { hidden: 1 as const } : {}),
      rowCount: entero(h.rowCount, 1, 100000) ?? LIMITES_EXCEL.filas,
      columnCount: entero(h.columnCount, 1, 16384) ?? 26,
      cellData: {},
      mergeData: [],
      rowData: {},
      columnData: {},
    };
    if (esObjeto(h.freeze)) {
      const xs = entero(h.freeze.xSplit, 0, LIMITES_EXCEL.columnas);
      const ys = entero(h.freeze.ySplit, 0, LIMITES_EXCEL.filas);
      if (xs !== null && ys !== null && (xs > 0 || ys > 0)) hoja.freeze = { xSplit: xs, ySplit: ys, startRow: ys, startColumn: xs };
    }
    if (esObjeto(h.cellData)) {
      for (const [kf, fila] of Object.entries(h.cellData as Record<string, unknown>)) {
        if (!esObjeto(fila)) continue;
        const f = /^\d+$/.test(kf) ? Number(kf) : -1;
        for (const [kc, celda] of Object.entries(fila as Record<string, unknown>)) {
          const c = /^\d+$/.test(kc) ? Number(kc) : -1;
          const r = sanearCelda(celda, estilos);
          if (!r.ok) return r;
          if (!r.celda) continue;
          const conValor = contenidoDeCelda(r.celda).tipo !== "vacio";
          if (f < 0 || c < 0) continue;
          if (f >= LIMITES_EXCEL.filas || c >= LIMITES_EXCEL.columnas) {
            if (conValor) {
              return { ok: false, error: `La hoja «${name}» tiene datos fuera del límite (${LIMITES_EXCEL.filas} filas × ${LIMITES_EXCEL.columnas} columnas).` };
            }
            continue;
          }
          (hoja.cellData[f] ??= {})[c] = r.celda;
        }
      }
    }
    if (Array.isArray(h.mergeData)) {
      if (h.mergeData.length > 5000) return { ok: false, error: "La hoja tiene demasiadas celdas combinadas." };
      for (const m of h.mergeData) {
        if (!esObjeto(m)) continue;
        const r1 = entero(m.startRow, 0, LIMITES_EXCEL.filas - 1);
        const r2 = entero(m.endRow, 0, LIMITES_EXCEL.filas - 1);
        const c1 = entero(m.startColumn, 0, LIMITES_EXCEL.columnas - 1);
        const c2 = entero(m.endColumn, 0, LIMITES_EXCEL.columnas - 1);
        if (r1 === null || r2 === null || c1 === null || c2 === null || r2 < r1 || c2 < c1) continue;
        if (r1 === r2 && c1 === c2) continue;
        hoja.mergeData.push({ startRow: r1, endRow: r2, startColumn: c1, endColumn: c2 });
      }
    }
    if (esObjeto(h.rowData)) {
      for (const [k, v] of Object.entries(h.rowData)) {
        const i = indice(k, LIMITES_EXCEL.filas);
        if (i === null || !esObjeto(v)) continue;
        const alto = typeof v.h === "number" && v.h > 0 && v.h <= 2000 ? Math.round(v.h) : undefined;
        const fila = { ...(alto ? { h: alto } : {}), ...(v.hd === 1 ? { hd: 1 as const } : {}) };
        if (Object.keys(fila).length) hoja.rowData[i] = fila;
      }
    }
    if (esObjeto(h.columnData)) {
      for (const [k, v] of Object.entries(h.columnData)) {
        const i = indice(k, LIMITES_EXCEL.columnas);
        if (i === null || !esObjeto(v)) continue;
        const ancho = typeof v.w === "number" && v.w > 0 && v.w <= 2000 ? Math.round(v.w) : undefined;
        const col = { ...(ancho ? { w: ancho } : {}), ...(v.hd === 1 ? { hd: 1 as const } : {}) };
        if (Object.keys(col).length) hoja.columnData[i] = col;
      }
    }
    sheets[hoja.id] = hoja;
  }
  return {
    ok: true,
    libro: {
      id: typeof x.id === "string" ? x.id.slice(0, 64) : "libro",
      name: typeof x.name === "string" ? x.name.slice(0, 200) : "Libro",
      sheetOrder: Object.keys(sheets),
      sheets,
      styles: estilos,
    },
  };
}

/** Texto de un rango combinado en notación de Excel («B3:D4»). */
export function rangoA1(m: RangoU): string {
  const col = (n: number) => {
    let s = "";
    for (let x = n + 1; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
    return s;
  };
  return `${col(m.startColumn)}${m.startRow + 1}:${col(m.endColumn)}${m.endRow + 1}`;
}
