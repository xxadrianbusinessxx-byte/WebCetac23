/**
 * libro-editable.ts — PROMPT AI (2026-12-15). El .xlsx ↔ el libro del editor.
 *
 * SOLO servidor (importa `exceljs`, como `leer-xlsx.ts` y `escribir-xlsx.ts`).
 *
 *   · `xlsxALibroU`: abre el archivo y lo da en el JSON de Univer: valores,
 *     fórmulas (con su último resultado), formato, combinadas, anchos, altos,
 *     ocultas e inmovilizado.
 *   · `aplicarLibroU`: recibe el libro editado (ya saneado) y escribe sobre el
 *     ARCHIVO ORIGINAL solo lo que cambió: celdas, formato, combinadas, medidas,
 *     hojas añadidas, renombradas o quitadas. Lo que el editor no conoce
 *     (imágenes, validaciones, texto enriquecido de celdas no tocadas, ajustes de
 *     impresión) queda como estaba.
 *
 * Ningún log imprime contenido de celdas.
 */
import "server-only";
import ExcelJS from "exceljs";
import { LIMITES_EXCEL } from "./hoja-excel-puro.ts";
import {
  ALTO_PX_POR_OMISION,
  ANCHO_PX_POR_OMISION,
  altoAPx,
  anchoAPx,
  claveEstilo,
  contenidoDeCelda,
  esErrorExcel,
  estiloDe,
  estiloUniverAXlsx,
  estiloXlsxAUniver,
  mismoContenido,
  pxAAlto,
  pxAAncho,
  rangoA1,
  serialDeFecha,
  type CeldaU,
  type EstiloU,
  type EstiloX,
  type HojaU,
  type LibroU,
  type RangoU,
} from "./libro-univer-puro.ts";
import { NODOS_IGNORADOS, paqueteParaLeer } from "./leer-xlsx.ts";

type Resultado<T> = ({ ok: true } & T) | { ok: false; error: string };

export const AVISO_SIN_DIBUJOS = "Este libro no se pudo abrir completo: al guardarlo se pierden sus imágenes y comentarios.";

/** Abre el libro completo; si ExcelJS no puede (libros que no hizo Excel), sin dibujos ni comentarios. */
async function abrir(bytes: Uint8Array): Promise<{ libro: ExcelJS.Workbook; avisos: string[] } | null> {
  const copia = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  try {
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(copia);
    return { libro, avisos: [] };
  } catch {
    try {
      const libro = new ExcelJS.Workbook();
      await libro.xlsx.load(await paqueteParaLeer(bytes), { ignoreNodes: NODOS_IGNORADOS } as never);
      return { libro, avisos: [AVISO_SIN_DIBUJOS] };
    } catch {
      return null;
    }
  }
}

const idDe = (h: ExcelJS.Worksheet) => `h${h.id}`;

type Fila = ExcelJS.Row & { findCell?: (c: number) => ExcelJS.Cell | undefined };
type Hoja = ExcelJS.Worksheet & { findRow?: (r: number) => ExcelJS.Row | undefined };

function estiloXDe(cel: ExcelJS.Cell): EstiloX {
  return {
    font: cel.font as EstiloX["font"],
    fill: cel.fill as EstiloX["fill"],
    alignment: cel.alignment as EstiloX["alignment"],
    border: cel.border as EstiloX["border"],
    numFmt: cel.numFmt,
  };
}

/** El valor de una celda de ExcelJS → valor y fórmula de Univer. */
function valorU(cel: ExcelJS.Cell): Pick<CeldaU, "v" | "f" | "t"> | null {
  const v = cel.value;
  const plano = (x: unknown): { v: string | number | boolean; t: number } | null => {
    if (x === null || x === undefined || x === "") return null;
    if (x instanceof Date) return Number.isNaN(x.getTime()) ? null : { v: serialDeFecha(x), t: 2 };
    if (typeof x === "number") return Number.isFinite(x) ? { v: x, t: 2 } : null;
    if (typeof x === "boolean") return { v: x ? 1 : 0, t: 3 };
    if (typeof x === "string") return { v: x, t: 1 };
    if (typeof x === "object") {
      const o = x as Record<string, unknown>;
      if (Array.isArray(o.richText)) return { v: (o.richText as { text?: string }[]).map((t) => t.text ?? "").join(""), t: 1 };
      if ("error" in o) return { v: String(o.error), t: 1 };
      if ("text" in o) return plano(o.text);
    }
    return null;
  };
  if (v && typeof v === "object" && !(v instanceof Date) && ("formula" in v || "sharedFormula" in v)) {
    // `cel.formula` ya trae la fórmula compartida trasladada a esta celda.
    const formula = typeof cel.formula === "string" && cel.formula ? cel.formula : null;
    const r = plano((v as { result?: unknown }).result);
    if (!formula) return r;
    return { f: `=${formula}`, ...(r ? r : {}) };
  }
  return plano(v);
}

/** Las combinadas de una hoja como rangos de Univer. */
function combinadasU(h: ExcelJS.Worksheet): RangoU[] {
  const rangos = ((h.model as { merges?: string[] }).merges ?? []) as string[];
  const res: RangoU[] = [];
  for (const r of rangos) {
    const [a, b] = r.split(":");
    const p1 = a ? posicion(a) : null;
    const p2 = b ? posicion(b) : p1;
    if (p1 && p2) res.push({ startRow: p1.f, endRow: p2.f, startColumn: p1.c, endColumn: p2.c });
  }
  return res;
}

function posicion(ref: string): { f: number; c: number } | null {
  const m = /^\$?([A-Z]{1,3})\$?(\d+)$/i.exec(ref.trim());
  if (!m) return null;
  let c = 0;
  for (const ch of m[1]!.toUpperCase()) c = c * 26 + (ch.charCodeAt(0) - 64);
  return { f: Number(m[2]) - 1, c: c - 1 };
}

function esEsclava(m: readonly RangoU[], f: number, c: number): boolean {
  return m.some((r) => f >= r.startRow && f <= r.endRow && c >= r.startColumn && c <= r.endColumn && !(f === r.startRow && c === r.startColumn));
}

/** Una hoja de ExcelJS → hoja de Univer. Error si trae VALORES fuera de las cotas. */
function hojaU(h: ExcelJS.Worksheet, estilos: Map<string, { id: string; s: EstiloU }>): Resultado<{ hoja: HojaU }> {
  const merges = combinadasU(h);
  const cellData: HojaU["cellData"] = {};
  const filas = Math.min(h.rowCount, LIMITES_EXCEL.filas);
  let usadas = 0;
  let fueraDeCota = false;
  h.eachRow({ includeEmpty: false }, (row, n) => {
    if (n <= LIMITES_EXCEL.filas) return;
    row.eachCell({ includeEmpty: false }, () => {
      fueraDeCota = true;
    });
  });
  if (fueraDeCota) return { ok: false, error: `La hoja «${h.name}» pasa de ${LIMITES_EXCEL.filas} filas con datos.` };
  for (let f = 1; f <= filas; f++) {
    const row = (h as Hoja).findRow?.(f) as Fila | undefined;
    if (!row) continue;
    const ultima = row.cellCount;
    for (let c = 1; c <= ultima; c++) {
      const cel = row.findCell?.(c);
      if (!cel) continue;
      const esclava = esEsclava(merges, f - 1, c - 1);
      const valor = esclava ? null : valorU(cel);
      if (valor && c > LIMITES_EXCEL.columnas) {
        return { ok: false, error: `La hoja «${h.name}» pasa de ${LIMITES_EXCEL.columnas} columnas con datos.` };
      }
      if (c > LIMITES_EXCEL.columnas) continue;
      const s = estiloXlsxAUniver(estiloXDe(cel));
      if (!valor && !s) continue;
      const celda: CeldaU = { ...(valor ?? {}) };
      if (s) {
        const k = claveEstilo(s);
        let e = estilos.get(k);
        if (!e) {
          e = { id: `s${estilos.size + 1}`, s };
          estilos.set(k, e);
        }
        celda.s = e.id;
      }
      (cellData[f - 1] ??= {})[c - 1] = celda;
      usadas = Math.max(usadas, c);
    }
  }
  const rowData: HojaU["rowData"] = {};
  for (let f = 1; f <= filas; f++) {
    const row = (h as Hoja).findRow?.(f);
    if (!row) continue;
    const alto = typeof row.height === "number" && row.height > 0 ? altoAPx(row.height) : undefined;
    if (alto || row.hidden) rowData[f - 1] = { ...(alto ? { h: alto } : {}), ...(row.hidden ? { hd: 1 as const } : {}) };
  }
  const columnas = Math.min(LIMITES_EXCEL.columnas, Math.max(usadas + 5, 26, h.columnCount));
  const columnData: HojaU["columnData"] = {};
  for (let c = 1; c <= Math.min(h.columnCount, LIMITES_EXCEL.columnas); c++) {
    const col = h.getColumn(c);
    const ancho = typeof col.width === "number" && col.width > 0 ? anchoAPx(col.width) : undefined;
    if (ancho || col.hidden) columnData[c - 1] = { ...(ancho ? { w: ancho } : {}), ...(col.hidden ? { hd: 1 as const } : {}) };
  }
  const vista = (h.views ?? [])[0] as { state?: string; xSplit?: number; ySplit?: number } | undefined;
  const xs = vista?.state === "frozen" ? Math.max(0, Math.min(vista.xSplit ?? 0, LIMITES_EXCEL.columnas)) : 0;
  const ys = vista?.state === "frozen" ? Math.max(0, Math.min(vista.ySplit ?? 0, LIMITES_EXCEL.filas)) : 0;
  const anchoOmision = h.properties?.defaultColWidth;
  const altoOmision = h.properties?.defaultRowHeight;
  return {
    ok: true,
    hoja: {
      id: idDe(h),
      name: h.name,
      ...(h.state === "hidden" || h.state === "veryHidden" ? { hidden: 1 as const } : {}),
      rowCount: LIMITES_EXCEL.filas,
      columnCount: columnas,
      defaultColumnWidth: typeof anchoOmision === "number" && anchoOmision > 0 ? anchoAPx(anchoOmision) : ANCHO_PX_POR_OMISION,
      defaultRowHeight: typeof altoOmision === "number" && altoOmision > 0 ? altoAPx(altoOmision) : ALTO_PX_POR_OMISION,
      ...(xs || ys ? { freeze: { xSplit: xs, ySplit: ys, startRow: ys, startColumn: xs } } : {}),
      cellData,
      mergeData: merges.filter((m) => m.startRow < LIMITES_EXCEL.filas && m.startColumn < LIMITES_EXCEL.columnas),
      rowData,
      columnData,
    },
  };
}

function libroU(libro: ExcelJS.Workbook, nombre: string): Resultado<{ libro: LibroU }> {
  const hojas = libro.worksheets;
  if (hojas.length === 0) return { ok: false, error: "El libro no tiene hojas." };
  if (hojas.length > LIMITES_EXCEL.hojas) return { ok: false, error: `El libro pasa de ${LIMITES_EXCEL.hojas} hojas.` };
  const estilos = new Map<string, { id: string; s: EstiloU }>();
  const sheets: Record<string, HojaU> = {};
  for (const h of hojas) {
    const r = hojaU(h, estilos);
    if (!r.ok) return r;
    sheets[r.hoja.id] = r.hoja;
  }
  return {
    ok: true,
    libro: {
      id: "libro",
      name: nombre.slice(0, 200),
      sheetOrder: hojas.map(idDe),
      sheets,
      styles: Object.fromEntries([...estilos.values()].map((e) => [e.id, e.s])),
    },
  };
}

/** El .xlsx en el JSON de Univer, para abrirlo en el editor. */
export async function xlsxALibroU(bytes: Uint8Array, nombre: string): Promise<Resultado<{ libro: LibroU; avisos: string[] }>> {
  if (bytes.byteLength > LIMITES_EXCEL.bytes) return { ok: false, error: "El archivo pasa de 2 MB." };
  const abierto = await abrir(bytes);
  if (!abierto) return { ok: false, error: "No se pudo abrir el archivo: ¿es un .xlsx guardado con Excel?" };
  const r = libroU(abierto.libro, nombre);
  if (!r.ok) return r;
  return { ok: true, libro: r.libro, avisos: abierto.avisos };
}

/* ── Guardar: escribir solo lo que cambió ───────────────────────────────── */

function escribirValor(cel: ExcelJS.Cell, despues: ReturnType<typeof contenidoDeCelda>, antes: ReturnType<typeof contenidoDeCelda>) {
  if (despues.tipo === "vacio") {
    cel.value = null;
  } else if (despues.tipo === "valor") {
    cel.value = despues.valor;
  } else {
    // Un error que el editor no supo calcular no pisa el resultado que guardó Excel.
    const anterior = antes.tipo === "formula" ? antes.resultado : null;
    const resultado = esErrorExcel(despues.resultado) && anterior !== null && !esErrorExcel(anterior) ? anterior : despues.resultado;
    cel.value = { formula: despues.formula, ...(resultado !== null ? { result: resultado } : {}) } as ExcelJS.CellFormulaValue;
  }
}

function escribirEstilo(cel: ExcelJS.Cell, s: EstiloU | null) {
  const x = estiloUniverAXlsx(s);
  // ExcelJS comparte el objeto de estilo entre celdas iguales: se copia antes de tocarlo.
  const original = JSON.parse(JSON.stringify(cel.style ?? {})) as Partial<ExcelJS.Style>;
  const nuevo: Partial<ExcelJS.Style> = { ...original };
  const fuente = original.font ?? {};
  nuevo.font = {
    ...(fuente.family !== undefined && (x.font?.name ?? "Calibri") === (fuente.name ?? "Calibri") ? { family: fuente.family } : {}),
    ...(fuente.scheme && (x.font?.name ?? "Calibri") === (fuente.name ?? "Calibri") ? { scheme: fuente.scheme } : {}),
    name: x.font?.name ?? "Calibri",
    size: x.font?.size ?? 11,
    ...(x.font?.bold ? { bold: true } : {}),
    ...(x.font?.italic ? { italic: true } : {}),
    ...(x.font?.underline ? { underline: true } : {}),
    ...(x.font?.strike ? { strike: true } : {}),
    ...(x.font?.color ? { color: x.font.color } : {}),
  } as ExcelJS.Font;
  if (x.fill) nuevo.fill = x.fill as ExcelJS.Fill;
  else if (original.fill && (original.fill as { pattern?: string }).pattern === "solid") nuevo.fill = { type: "pattern", pattern: "none" };
  const al = original.alignment ?? {};
  nuevo.alignment = {
    ...(al.indent ? { indent: al.indent } : {}),
    ...(al.textRotation ? { textRotation: al.textRotation } : {}),
    ...(al.shrinkToFit ? { shrinkToFit: al.shrinkToFit } : {}),
    ...(x.alignment ?? {}),
  } as ExcelJS.Alignment;
  nuevo.border = (x.border ?? {}) as ExcelJS.Borders;
  nuevo.numFmt = x.numFmt ?? "General";
  cel.style = nuevo as ExcelJS.Style;
}

/**
 * Las fórmulas COMPARTIDAS (una maestra y sus copias) pasan a fórmulas sueltas:
 * así cambiar la maestra o una copia no deja a las demás apuntando a nada.
 */
function desplegarCompartidas(h: ExcelJS.Worksheet) {
  h.eachRow({ includeEmpty: false }, (row) => {
    row.eachCell({ includeEmpty: false }, (cel) => {
      const v = cel.value as { sharedFormula?: string; shareType?: string; result?: unknown } | null;
      if (!v || typeof v !== "object" || (!v.sharedFormula && !v.shareType)) return;
      const formula = cel.formula;
      if (!formula) return;
      cel.value = { formula, ...(v.result !== undefined ? { result: v.result } : {}) } as ExcelJS.CellFormulaValue;
    });
  });
}

/**
 * Escribe el libro editado sobre el archivo original. `nuevo` YA viene saneado
 * (`sanearLibroU`). Devuelve el .xlsx resultante y cuántas celdas cambiaron.
 */
export async function aplicarLibroU(
  bytes: Uint8Array,
  nombre: string,
  nuevo: LibroU,
): Promise<Resultado<{ bytes: Uint8Array; avisos: string[]; cambios: number }>> {
  const abierto = await abrir(bytes);
  if (!abierto) return { ok: false, error: "No se pudo abrir el archivo original." };
  const { libro } = abierto;
  const previo = libroU(libro, nombre);
  if (!previo.ok) return previo;
  const antes = previo.libro;
  let cambios = 0;
  for (const h of libro.worksheets) desplegarCompartidas(h);

  // Hojas quitadas en el editor.
  for (const h of [...libro.worksheets]) {
    if (!nuevo.sheets[idDe(h)]) {
      libro.removeWorksheet(h.id);
      cambios++;
    }
  }
  for (const id of nuevo.sheetOrder) {
    const hn = nuevo.sheets[id]!;
    const ha = antes.sheets[id];
    let h = ha ? libro.worksheets.find((w) => idDe(w) === id) : undefined;
    if (!h) {
      h = libro.addWorksheet(hn.name);
      cambios++;
    } else if (h.name !== hn.name) {
      h.name = hn.name;
      cambios++;
    }
    const oculta = hn.hidden === 1;
    if (oculta !== (h.state === "hidden" || h.state === "veryHidden")) {
      h.state = oculta ? "hidden" : "visible";
      cambios++;
    }

    // Combinadas: primero se deshacen las que ya no están.
    const mAntes = new Set((ha?.mergeData ?? []).map(rangoA1));
    const mDespues = new Set(hn.mergeData.map(rangoA1));
    for (const m of mAntes) {
      if (!mDespues.has(m)) {
        h.unMergeCells(m);
        cambios++;
      }
    }

    const filas = new Set([...Object.keys(ha?.cellData ?? {}), ...Object.keys(hn.cellData)]);
    for (const kf of filas) {
      const f = Number(kf);
      const cols = new Set([...Object.keys(ha?.cellData[kf] ?? {}), ...Object.keys(hn.cellData[kf] ?? {})]);
      for (const kc of cols) {
        const c = Number(kc);
        const a = ha?.cellData[kf]?.[kc];
        const b = hn.cellData[kf]?.[kc];
        const esclava = esEsclava(hn.mergeData, f, c) || esEsclava(ha?.mergeData ?? [], f, c);
        const ca = contenidoDeCelda(a);
        const cb = esclava ? ca : contenidoDeCelda(b);
        const mismaFormulaOtroResultado =
          ca.tipo === "formula" && cb.tipo === "formula" && mismoContenido(ca, cb) &&
          !esErrorExcel(cb.resultado) && String(ca.resultado ?? "") !== String(cb.resultado ?? "");
        const cambiaValor = !mismoContenido(ca, cb) || mismaFormulaOtroResultado;
        const sa = estiloDe(a, antes.styles);
        const sb = estiloDe(b, nuevo.styles);
        const cambiaEstilo = claveEstilo(sa) !== claveEstilo(sb);
        if (!cambiaValor && !cambiaEstilo) continue;
        const cel = h.getCell(f + 1, c + 1);
        if (cambiaValor && !esclava) escribirValor(cel, cb, ca);
        if (cambiaEstilo) escribirEstilo(cel, sb);
        cambios++;
      }
    }

    for (const m of hn.mergeData) {
      const t = rangoA1(m);
      if (mAntes.has(t)) continue;
      try {
        h.mergeCells(t);
        cambios++;
      } catch {
        return { ok: false, error: `No se pudo combinar ${t} en «${hn.name}»: se cruza con otra combinada.` };
      }
    }

    // Altos y anchos (y ocultas).
    const indicesF = new Set([...Object.keys(ha?.rowData ?? {}), ...Object.keys(hn.rowData)]);
    for (const k of indicesF) {
      const ra = ha?.rowData[k] ?? {};
      const rb = hn.rowData[k] ?? {};
      if ((ra.h ?? 0) === (rb.h ?? 0) && (ra.hd ?? 0) === (rb.hd ?? 0)) continue;
      const row = h.getRow(Number(k) + 1);
      if ((ra.h ?? 0) !== (rb.h ?? 0)) row.height = rb.h ? pxAAlto(rb.h) : (undefined as unknown as number);
      row.hidden = rb.hd === 1;
      cambios++;
    }
    const indicesC = new Set([...Object.keys(ha?.columnData ?? {}), ...Object.keys(hn.columnData)]);
    for (const k of indicesC) {
      const ca = ha?.columnData[k] ?? {};
      const cb = hn.columnData[k] ?? {};
      if ((ca.w ?? 0) === (cb.w ?? 0) && (ca.hd ?? 0) === (cb.hd ?? 0)) continue;
      const col = h.getColumn(Number(k) + 1);
      if ((ca.w ?? 0) !== (cb.w ?? 0)) col.width = cb.w ? pxAAncho(cb.w) : (undefined as unknown as number);
      col.hidden = cb.hd === 1;
      cambios++;
    }

    const fa = ha?.freeze;
    const fb = hn.freeze;
    if ((fa?.xSplit ?? 0) !== (fb?.xSplit ?? 0) || (fa?.ySplit ?? 0) !== (fb?.ySplit ?? 0)) {
      h.views = fb ? [{ state: "frozen", xSplit: fb.xSplit, ySplit: fb.ySplit }] : [{ state: "normal" }];
      cambios++;
    }
  }

  const salida = await libro.xlsx.writeBuffer();
  return { ok: true, bytes: new Uint8Array(salida as ArrayBuffer), avisos: abierto.avisos, cambios };
}

/**
 * Un libro para empezar cuando no hay plantilla de ningún nivel: una hoja con
 * `CURP` y `NOMBRE` en la primera fila (lo mínimo que piden las subidas).
 */
export async function libroInicial(): Promise<Uint8Array> {
  const libro = new ExcelJS.Workbook();
  const h = libro.addWorksheet("Plantilla");
  h.addRow(["CURP", "NOMBRE"]);
  h.getRow(1).font = { bold: true };
  h.getColumn(1).width = 22;
  h.getColumn(2).width = 40;
  return new Uint8Array((await libro.xlsx.writeBuffer()) as ArrayBuffer);
}
