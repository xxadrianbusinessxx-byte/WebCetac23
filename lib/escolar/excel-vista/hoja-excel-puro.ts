/**
 * hoja-excel-puro.ts — PROMPT AH (2026-12-15). Plantillas Excel: lo que se
 * decide SIN base de datos ni ExcelJS, y por eso se prueba con Node.
 *
 *   · El modelo de una hoja ya leída (`HojaLeida`): texto mostrado, formato de
 *     una LISTA CERRADA, celdas combinadas, anchos, altos y lo oculto.
 *   · Dónde está la CURP (`ubicarCurp`) y el recorte para UN alumno
 *     (`recortarParaAlumno`): el encabezado y su fila, nunca las de los demás.
 *   · El texto que se ve de cada celda (`textoMostrado`) y el estilo CSS
 *     (`estiloDeCelda`), ambos de una lista cerrada.
 *   · Las cotas de un archivo y quién edita qué plantilla (`autorizarPlantillaExcel`).
 *   · Dónde escribe el roster una plantilla al bajarla (`rellenarRoster`).
 *
 * Nada de aquí lee ni escribe archivos: eso es `leer-xlsx.ts` / `escribir-xlsx.ts`
 * (server-only, los únicos que importan `exceljs`).
 */
import { esTextoCurp } from "../matriz-hoja.ts";

export { filaDeEncabezado, esTextoCurp } from "../matriz-hoja.ts";

/* ── Modelo ─────────────────────────────────────────────────────────────── */

export type Borde = "fino" | "grueso";

/** Solo lo de la lista cerrada (decisión 6). Todo lo demás del Excel se ignora. */
export type EstiloCelda = {
  negrita?: boolean;
  cursiva?: boolean;
  /** Tamaño de fuente en pt, ya recortado a 6–28. */
  tamPt?: number;
  /** `#rrggbb`. */
  color?: string;
  fondo?: string;
  alinH?: "left" | "center" | "right";
  alinV?: "top" | "middle" | "bottom";
  ajustar?: boolean;
  bordes?: { t?: Borde; r?: Borde; b?: Borde; l?: Borde };
};

export type CeldaLeida = {
  texto: string;
  /** La celda es una fórmula (su texto es el resultado que guardó Excel). */
  formula?: boolean;
  /** Una fórmula que Excel no dejó calculada: se ve «—». */
  sinResultado?: boolean;
  estilo?: EstiloCelda;
};

/** Rango combinado, índices desde 0 e inclusivos. */
export type Combinada = { f1: number; c1: number; f2: number; c2: number };

export type HojaLeida = {
  nombre: string;
  /** `celdas[f][c]`; `null` es una celda vacía sin formato. */
  celdas: (CeldaLeida | null)[][];
  combinadas: Combinada[];
  /** Ancho de cada columna en px (null: el de Excel por omisión). */
  anchos: (number | null)[];
  /** Alto de cada fila en px (null: el de Excel por omisión). */
  altos: (number | null)[];
  filasOcultas: number[];
  columnasOcultas: number[];
};

export type CeldaRecorte = {
  texto: string;
  estilo?: EstiloCelda;
  colSpan?: number;
  rowSpan?: number;
};

/** Lo que viaja al navegador: una tabla ya recortada. Sin CURP ajenas. */
export type RecorteAlumno = {
  hoja: string;
  /** Una entrada por fila; `null` en las celdas que cubre una combinada. */
  filas: { alto: number | null; celdas: (CeldaRecorte | null)[] }[];
  anchos: (number | null)[];
  /** Fórmulas sin resultado en la fila del alumno: se avisa al personal. */
  sinResultado: number;
};

/** Lo que guarda `plantillas_vista.contenido`. */
export type ArchivoGuardado = { ruta: string; nombre: string; bytes: number; sha256: string };

/** Qué plantilla hay en cada nivel (para el panel). */
export type EstadoPlantillas = {
  /** El SQL no está aplicado: no hay plantillas. */
  sinTabla: boolean;
  escuela: { publicada: ArchivoGuardado | null; borrador: ArchivoGuardado | null };
  materia: { publicada: ArchivoGuardado | null; borrador: ArchivoGuardado | null } | null;
};

/** Una materia de la que el profesor es dueño activo. */
export type MateriaConPlantilla = { grupoMateriaId: string; grupo: string; materia: string };

/** Una hoja de asistencia publicada de una materia, ya recortada (calendario del alumno). */
export type HojaAsistenciaAlumno = { materia: string; parcial: string; recorte: RecorteAlumno };

/* ── Cotas (decisión 12) ────────────────────────────────────────────────── */

export const LIMITES_EXCEL = {
  bytes: 2 * 1024 * 1024,
  hojas: 30,
  filas: 300,
  columnas: 80,
} as const;

export const AVISO_SIN_CURP =
  "Esta hoja no tiene una columna CURP: así no se sabe de qué alumno es cada fila.";
export const AVISO_SIN_RESULTADO =
  "Abre el archivo en Excel, guárdalo y vuelve a subirlo: hay fórmulas sin calcular.";
export const SOLO_XLSX = "Solo se aceptan archivos .xlsx (los .xls y .csv no traen el formato).";

/** Error de cota, o null si el libro cabe. */
export function excedeLimites(medida: {
  bytes: number;
  hojas: number;
  filas: number;
  columnas: number;
}): string | null {
  const L = LIMITES_EXCEL;
  if (medida.bytes > L.bytes) return "El archivo pasa de 2 MB.";
  if (medida.hojas > L.hojas) return `El libro tiene más de ${L.hojas} hojas.`;
  if (medida.filas > L.filas) return `Una hoja pasa de ${L.filas} filas.`;
  if (medida.columnas > L.columnas) return `Una hoja pasa de ${L.columnas} columnas.`;
  return null;
}

/** ¿El nombre de archivo es un .xlsx? */
export function esNombreXlsx(nombre: string): boolean {
  return /\.xlsx$/i.test(nombre.trim());
}

/* ── CURP ───────────────────────────────────────────────────────────────── */

const PATRON_CURP = /[A-Z]{4}\d{6}[HMX][A-Z]{5}[A-Z\d]\d/;

function curpNormal(s: string): string {
  return s.trim().toUpperCase().replace(/\s+/g, "");
}

/** La celda `CURP` de la hoja: su fila es el encabezado y su columna, la de CURP. */
export function ubicarCurp(hoja: Pick<HojaLeida, "celdas">): { fila: number; columna: number } | null {
  for (let f = 0; f < hoja.celdas.length; f++) {
    const fila = hoja.celdas[f] ?? [];
    for (let c = 0; c < fila.length; c++) {
      if (esTextoCurp(fila[c]?.texto)) return { fila: f, columna: c };
    }
  }
  return null;
}

/** Filas de alumnos: debajo del encabezado y con una CURP en su columna. */
export function filasDeAlumnos(hoja: HojaLeida, pos: { fila: number; columna: number }): number[] {
  const res: number[] = [];
  for (let f = pos.fila + 1; f < hoja.celdas.length; f++) {
    const t = curpNormal(hoja.celdas[f]?.[pos.columna]?.texto ?? "");
    if (PATRON_CURP.test(t)) res.push(f);
  }
  return res;
}

/* ── Recorte para un alumno (decisión 3) ────────────────────────────────── */

/**
 * El encabezado (todo lo de arriba de la fila `CURP` y ella misma) y la fila del
 * alumno. Sin filas ni columnas ocultas. `null` si la hoja no tiene `CURP` o el
 * alumno no aparece: la vista de hoy se queda como está.
 *
 * Las combinadas se recortan a lo que queda: una que empieza en otra fila de
 * alumno pierde su texto. Y como red final, cualquier CURP que no sea la del
 * alumno se borra del recorte.
 */
export function recortarParaAlumno(
  hoja: HojaLeida,
  curp: string,
  pos: { fila: number; columna: number } | null = ubicarCurp(hoja),
): RecorteAlumno | null {
  if (!pos) return null;
  const buscada = curpNormal(curp);
  if (!buscada) return null;
  let filaAlumno = -1;
  for (let f = pos.fila + 1; f < hoja.celdas.length; f++) {
    if (curpNormal(hoja.celdas[f]?.[pos.columna]?.texto ?? "") === buscada) {
      filaAlumno = f;
      break;
    }
  }
  if (filaAlumno < 0) return null;

  const ocultasF = new Set(hoja.filasOcultas);
  const ocultasC = new Set(hoja.columnasOcultas);
  const filas: number[] = [];
  const fin = finDelEncabezado(hoja, pos);
  for (let f = 0; f <= fin; f++) {
    if (ocultasF.has(f) || esFilaMarcador(hoja, f, pos.columna)) continue;
    filas.push(f);
  }
  filas.push(filaAlumno);
  const ancho = Math.max(0, ...filas.map((f) => hoja.celdas[f]?.length ?? 0));
  const columnas: number[] = [];
  for (let c = 0; c < ancho; c++) if (!ocultasC.has(c)) columnas.push(c);
  const nuevaF = new Map(filas.map((f, i) => [f, i]));
  const nuevaC = new Map(columnas.map((c, i) => [c, i]));
  const encabezado = new Set(filas.slice(0, -1));

  const salida: (CeldaRecorte | null)[][] = filas.map((f) =>
    columnas.map((c) => {
      const cel = hoja.celdas[f]?.[c];
      return { texto: textoVisible(cel), ...(cel?.estilo ? { estilo: cel.estilo } : {}) };
    }),
  );

  for (const m of hoja.combinadas) {
    const fs = filas.filter((f) => f >= m.f1 && f <= m.f2);
    const cs = columnas.filter((c) => c >= m.c1 && c <= m.c2);
    if (fs.length === 0 || cs.length === 0) continue;
    const fi = nuevaF.get(fs[0]!)!;
    const ci = nuevaC.get(cs[0]!)!;
    const ancla = hoja.celdas[m.f1]?.[m.c1];
    // El ancla vale si es del encabezado o de la fila del alumno; si es de otra
    // fila de alumno, la celda queda vacía (no se filtra nada ajeno).
    const anclaPropia = encabezado.has(m.f1) || m.f1 === filaAlumno;
    salida[fi]![ci] = {
      texto: anclaPropia ? textoVisible(ancla) : "",
      ...(ancla?.estilo ? { estilo: ancla.estilo } : {}),
      ...(cs.length > 1 ? { colSpan: cs.length } : {}),
      ...(fs.length > 1 ? { rowSpan: fs.length } : {}),
    };
    for (const f of fs) {
      for (const c of cs) {
        if (f === fs[0] && c === cs[0]) continue;
        salida[nuevaF.get(f)!]![nuevaC.get(c)!] = null;
      }
    }
  }

  // Red final: ninguna CURP ajena sale del servidor.
  for (const fila of salida) {
    for (const cel of fila) {
      if (!cel) continue;
      const m = curpNormal(cel.texto).match(PATRON_CURP);
      if (m && m[0] !== buscada) cel.texto = "";
    }
  }

  const sinResultado = columnas.filter((c) => hoja.celdas[filaAlumno]?.[c]?.sinResultado).length;
  return {
    hoja: hoja.nombre,
    filas: filas.map((f, i) => ({ alto: hoja.altos[f] ?? null, celdas: salida[i]! })),
    anchos: columnas.map((c) => hoja.anchos[c] ?? null),
    sinResultado,
  };
}

/**
 * Última fila del encabezado: la anterior al primer alumno. Con la CURP en la
 * fila de encabezado y los alumnos justo debajo es la misma fila `CURP`; en el
 * libro de SISEMS (CURP en la 5, parciales en la 6) llega hasta la de parciales.
 */
export function finDelEncabezado(hoja: HojaLeida, pos: { fila: number; columna: number }): number {
  const primera = filasDeAlumnos(hoja, pos)[0];
  return primera === undefined ? pos.fila : primera - 1;
}

/** La fila reservada `MATERIA` de la plantilla de asistencia (lleva un id): no se enseña. */
function esFilaMarcador(hoja: HojaLeida, f: number, columnaCurp: number): boolean {
  return (hoja.celdas[f]?.[columnaCurp]?.texto ?? "").trim().toUpperCase() === "MATERIA";
}

/** La primera hoja del libro donde aparece el alumno. */
export function recortarLibroParaAlumno(hojas: readonly HojaLeida[], curp: string): RecorteAlumno | null {
  for (const h of hojas) {
    const r = recortarParaAlumno(h, curp);
    if (r) return r;
  }
  return null;
}

function textoVisible(cel: CeldaLeida | null | undefined): string {
  if (!cel) return "";
  return cel.sinResultado ? "—" : cel.texto;
}

/* ── Texto mostrado (decisión 6) ────────────────────────────────────────── */

const EPOCH_EXCEL = Date.UTC(1899, 11, 30);

function dosDigitos(n: number): string {
  return String(n).padStart(2, "0");
}

function fechaDDMMAAAA(d: Date): string {
  return `${dosDigitos(d.getUTCDate())}/${dosDigitos(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}

/** Decimales que pide un formato como `0.00` o `0.0%`. */
function decimalesDe(fmt: string): number {
  const m = fmt.match(/0\.(0+)/);
  return m ? m[1]!.length : 0;
}

/**
 * El texto que se ve de un valor ya resuelto (el resultado guardado si era
 * fórmula). Solo entiende lo básico: entero, decimales, `%` y fecha; cualquier
 * otro formato sale como el valor tal cual.
 */
export function textoMostrado(valor: unknown, numFmt?: string | null): string {
  if (valor == null) return "";
  const fmt = (numFmt ?? "").trim();
  if (valor instanceof Date) return Number.isNaN(valor.getTime()) ? "" : fechaDDMMAAAA(valor);
  if (typeof valor === "boolean") return valor ? "VERDADERO" : "FALSO";
  if (typeof valor === "number") {
    if (!Number.isFinite(valor)) return "";
    const sinTexto = fmt.replace(/"[^"]*"/g, "");
    if (sinTexto.includes("%")) return `${(valor * 100).toFixed(decimalesDe(sinTexto))}%`;
    if (/[dy]/i.test(sinTexto) && !/General/i.test(sinTexto) && valor > 0 && valor < 2958466) {
      return fechaDDMMAAAA(new Date(EPOCH_EXCEL + Math.round(valor * 86400000)));
    }
    if (/^#?,?#*0(\.0+)?$/.test(sinTexto.replace(/,/g, ""))) return valor.toFixed(decimalesDe(sinTexto));
    if (Number.isInteger(valor)) return String(valor);
    return String(Number(valor.toPrecision(10)));
  }
  return String(valor);
}

/* ── Colores (decisión 6) ───────────────────────────────────────────────── */

/** Tema de Office por omisión: lt1, dk1, lt2, dk2, acento 1–6. */
const TEMA = ["FFFFFF", "000000", "E7E6E6", "44546A", "4472C4", "ED7D31", "A5A5A5", "FFC000", "5B9BD5", "70AD47"];

/** Paleta indexada estándar de Excel (0–63); 64 es el texto del sistema. */
const INDEXADOS = [
  "000000", "FFFFFF", "FF0000", "00FF00", "0000FF", "FFFF00", "FF00FF", "00FFFF",
  "000000", "FFFFFF", "FF0000", "00FF00", "0000FF", "FFFF00", "FF00FF", "00FFFF",
  "800000", "008000", "000080", "808000", "800080", "008080", "C0C0C0", "808080",
  "9999FF", "993366", "FFFFCC", "CCFFFF", "660066", "FF8080", "0066CC", "CCCCFF",
  "000080", "FF00FF", "FFFF00", "00FFFF", "800080", "800000", "008080", "0000FF",
  "00CCFF", "CCFFFF", "CCFFCC", "FFFF99", "99CCFF", "FF99CC", "CC99FF", "FFCC99",
  "3366FF", "33CCCC", "99CC00", "FFCC00", "FF9900", "FF6600", "666699", "969696",
  "003366", "339966", "003300", "333300", "993300", "993366", "333399", "333333",
  "000000",
];

function aplicarTinte(hex: string, tinte: number): string {
  if (!tinte) return hex;
  const canales = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const nuevo = canales.map((v) => Math.round(tinte > 0 ? v + (255 - v) * tinte : v * (1 + tinte)));
  return nuevo.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0")).join("").toUpperCase();
}

/**
 * Un color de ExcelJS → `#rrggbb`, o `undefined` si no hay traducción. Los de
 * tema se traducen con el tema de Office por omisión (y su tinte), los indexados
 * con la paleta estándar; nada más se acepta.
 */
export function colorDesdeExcel(
  c: { argb?: unknown; theme?: unknown; tint?: unknown; indexed?: unknown } | null | undefined,
): string | undefined {
  if (!c || typeof c !== "object") return undefined;
  let hex: string | undefined;
  if (typeof c.argb === "string" && /^[0-9a-f]{8}$/i.test(c.argb)) hex = c.argb.slice(2);
  else if (typeof c.argb === "string" && /^[0-9a-f]{6}$/i.test(c.argb)) hex = c.argb;
  else if (typeof c.theme === "number" && TEMA[c.theme]) {
    hex = aplicarTinte(TEMA[c.theme]!, typeof c.tint === "number" ? Math.max(-1, Math.min(1, c.tint)) : 0);
  } else if (typeof c.indexed === "number" && INDEXADOS[c.indexed]) hex = INDEXADOS[c.indexed];
  if (!hex || !/^[0-9a-f]{6}$/i.test(hex)) return undefined;
  return `#${hex.toLowerCase()}`;
}

/* ── Estilo CSS (decisión 7) ────────────────────────────────────────────── */

const HEX = /^#[0-9a-f]{6}$/i;

/** El tamaño de fuente que se acepta: 6–28 pt. */
export function recortarTamano(pt: unknown): number | undefined {
  if (typeof pt !== "number" || !Number.isFinite(pt)) return undefined;
  return Math.max(6, Math.min(28, pt));
}

/**
 * El `style` de una celda. SOLO propiedades de la lista cerrada; un color que no
 * sea `#rrggbb` no produce nada. Es lo único que decide el formato que se dibuja.
 */
export function estiloDeCelda(e: EstiloCelda | undefined): Record<string, string | number> {
  const s: Record<string, string | number> = {};
  if (!e) return s;
  if (e.negrita) s.fontWeight = 700;
  if (e.cursiva) s.fontStyle = "italic";
  const tam = recortarTamano(e.tamPt);
  if (tam !== undefined) s.fontSize = `${tam}pt`;
  if (e.color && HEX.test(e.color)) s.color = e.color;
  if (e.fondo && HEX.test(e.fondo)) s.backgroundColor = e.fondo;
  if (e.alinH === "left" || e.alinH === "center" || e.alinH === "right") s.textAlign = e.alinH;
  if (e.alinV === "top" || e.alinV === "middle" || e.alinV === "bottom") s.verticalAlign = e.alinV;
  s.whiteSpace = e.ajustar ? "pre-wrap" : "nowrap";
  const lado = { t: "borderTop", r: "borderRight", b: "borderBottom", l: "borderLeft" } as const;
  for (const k of ["t", "r", "b", "l"] as const) {
    const b = e.bordes?.[k];
    if (b === "fino") s[lado[k]] = "1px solid #000000";
    else if (b === "grueso") s[lado[k]] = "2px solid #000000";
  }
  return s;
}

/** Estilo de borde de ExcelJS → fino / grueso / nada. */
export function bordeDesdeExcel(estilo: unknown): Borde | undefined {
  if (typeof estilo !== "string" || !estilo) return undefined;
  return /medium|thick|double/i.test(estilo) ? "grueso" : "fino";
}

/* ── Permisos (decisión 13) ─────────────────────────────────────────────── */

export type AlcancePlantilla = "plantel" | "materia";

/**
 * ¿Puede esta sesión tocar esta plantilla? La capacidad la da la matriz; que el
 * maestro sea el DUEÑO ACTIVO de la materia lo decide aquí quien llama con el
 * dato leído de `asignaciones_profesor`.
 */
export function autorizarPlantillaExcel(p: {
  tieneEditar: boolean;
  tieneEditarMateria: boolean;
  alcance: AlcancePlantilla;
  esDuenoActivo: boolean;
}): boolean {
  if (p.tieneEditar) return true;
  if (p.alcance !== "materia") return false;
  return p.tieneEditarMateria && p.esDuenoActivo;
}

/* ── Rellenar una plantilla al bajarla (decisión 9) ─────────────────────── */

export type Escritura = { fila: number; columna: number; valor: string };

export type ResultadoRelleno =
  | { ok: true; escrituras: Escritura[]; aviso: string | null }
  | { ok: false; error: string };

/**
 * Dónde escribe la web el roster en una plantilla. Debajo de la fila `CURP`:
 * una fila por alumno con su CURP y su NOMBRE (si hay columna `NOMBRE`). En
 * asistencia, además, las fechas en el encabezado a partir de la columna que
 * sigue a NOMBRE, y las filas `CLASES` y `MATERIA` antes de los alumnos, como la
 * plantilla generada de hoy. Lo demás de la plantilla no se toca.
 */
export function rellenarRoster(
  hoja: Pick<HojaLeida, "celdas">,
  alumnos: readonly { curp: string; nombre: string }[],
  asistencia?: {
    fechas: readonly string[];
    clases: readonly string[];
    profesor: string;
    materia: { nombre: string; grupoMateriaId: string };
  },
): ResultadoRelleno {
  const pos = ubicarCurp(hoja);
  if (!pos) return { ok: false, error: AVISO_SIN_CURP };
  const enc = hoja.celdas[pos.fila] ?? [];
  const colNombre = enc.findIndex((c) => (c?.texto ?? "").trim().toUpperCase() === "NOMBRE");
  if (asistencia && colNombre < 0) {
    return { ok: false, error: "La plantilla de asistencia debe incluir una columna «NOMBRE»." };
  }
  const escrituras: Escritura[] = [];
  let fila = pos.fila + 1;
  if (asistencia) {
    const primera = colNombre + 1;
    asistencia.fechas.forEach((f, i) => escrituras.push({ fila: pos.fila, columna: primera + i, valor: f }));
    escrituras.push({ fila, columna: pos.columna, valor: "CLASES" });
    escrituras.push({ fila, columna: colNombre, valor: asistencia.profesor });
    asistencia.clases.forEach((v, i) => escrituras.push({ fila, columna: primera + i, valor: v }));
    fila++;
    escrituras.push({ fila, columna: pos.columna, valor: "MATERIA" });
    escrituras.push({ fila, columna: colNombre, valor: asistencia.materia.nombre });
    escrituras.push({ fila, columna: colNombre + 1, valor: asistencia.materia.grupoMateriaId });
    fila++;
  }
  for (const a of alumnos) {
    escrituras.push({ fila, columna: pos.columna, valor: a.curp });
    if (colNombre >= 0) escrituras.push({ fila, columna: colNombre, valor: a.nombre });
    fila++;
  }

  // Filas con fórmulas debajo del encabezado: si no son tantas como alumnos, se avisa.
  const filasConFormula = contarFilasConFormula(hoja, pos.fila);
  const aviso =
    filasConFormula > 0 && filasConFormula !== alumnos.length
      ? `La plantilla tiene fórmulas en ${filasConFormula} filas y el grupo tiene ${alumnos.length} alumnos: revisa que lleguen a todos.`
      : null;
  return { ok: true, escrituras, aviso };
}

function contarFilasConFormula(hoja: Pick<HojaLeida, "celdas">, filaEnc: number): number {
  let n = 0;
  for (let f = filaEnc + 1; f < hoja.celdas.length; f++) {
    if ((hoja.celdas[f] ?? []).some((c) => c?.formula)) n++;
  }
  return n;
}
