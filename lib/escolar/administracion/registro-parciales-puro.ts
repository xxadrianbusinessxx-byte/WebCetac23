/**
 * registro-parciales-puro.ts — MÓDULO PURO del registro de calificaciones por
 * parcial (PROMPT AD, 2026-11-26).
 *
 * ── Qué es ─────────────────────────────────────────────────────────────────
 * Dirección sube el libro REGISTRO_DE_CALIFICACIONES_<ciclo>.xlsx, el que va a
 * SISEMS: una hoja por grupo, la CURP de cada alumno y, por materia, las columnas
 * PARCIAL 1/2/3. Este módulo decide TODO lo que se puede decidir sin base:
 *   · de qué grupo es cada hoja (por su contenido, no por su nombre);
 *   · qué materia y qué parcial es cada columna;
 *   · qué vale cada celda, y qué alumnos se escriben o se avisan;
 *   · el documento que ve el alumno, con el promedio calculado en vivo.
 *
 * ── Las reglas (decisiones del responsable, 2026-11-26) ────────────────────
 *   · Materia normal: SOLO enteros del 5 al 10. No lleva NA ni AC.
 *   · Socioemocional: AC o NA. Equivale a 10 o 5, pero no se muestra como número
 *     y NO entra en ningún promedio: va en su propio renglón.
 *   · El nombre de la materia se guarda y se enseña TAL CUAL el libro (es el de
 *     SISEMS), aunque no coincida con la base.
 *   · Celda vacía: no se escribe, y la nota anterior se queda.
 *   · El alumno se identifica SIEMPRE por la CURP; el nombre solo se enseña.
 *
 * Mismo molde que la boleta: lo que es del plantel y el redondeo se importan de
 * `boleta-puro.ts` y `constancia-puro.ts`, no se copian.
 */
import { pareceCurp, normalizarCurp } from "../buscar-en-filas.ts";
import { etiquetaGrupoBoleta, redondearBoleta, TEXTO_SIN_ASIGNAR, TEXTO_SIN_CARRERA, type GrupoBoleta } from "./boleta-puro.ts";
import { PLANTEL, tituloCarrera } from "./constancia-puro.ts";

/* ── Constantes ─────────────────────────────────────────────────────────── */

export const TITULO_REGISTRO = "REGISTRO DE CALIFICACIONES";
export const LEYENDA_REGISTRO = "Documento informativo, sin validez oficial.";
export const AVISO_REGISTRO_NO_DISPONIBLE = "El registro de calificaciones aún no está disponible.";
export const TEXTO_SIN_NOTA = "—";

/** Decimales del promedio de cada materia y del general. 0 = entero. */
export const DECIMALES_PROMEDIO_REGISTRO = 0;

export const NOTA_MINIMA = 5;
export const NOTA_MAXIMA = 10;

/** AC / NA de la socioemocional. Se guarda el texto; el número, por si algún día se pide. */
export const EQUIVALENCIA_SOCIOEMOCIONAL = { AC: 10, NA: 5 } as const;
export type TextoSocioemocional = keyof typeof EQUIVALENCIA_SOCIOEMOCIONAL;

/** Cotas de cordura de lo que manda el navegador. El libro real: 10 hojas, 64 filas, 33 columnas. */
export const LIMITES_LIBRO = { hojas: 30, filas: 120, columnas: 60 } as const;

/** Posiciones del libro (base 1, como las ve quien lo llena). */
export const POSICIONES = {
  filaSemestre: 2,
  filaCarrera: 3,
  filaGrupo: 4,
  columnaDato: 3, // C: «PRIMERO», «RECURSOS HUMANOS», «A»
  filaMateria: 5,
  filaParcial: 6,
  filaPrimerAlumno: 7,
  columnaNombre: 2, // B
  columnaCurp: 3, // C
  columnaPrimeraNota: 4, // D
} as const;

/** «PRIMERO» → «1RO», como `grupos.grado`. */
export const SEMESTRES_LIBRO: Readonly<Record<string, string>> = {
  PRIMERO: "1RO",
  SEGUNDO: "2DO",
  TERCERO: "3RO",
  CUARTO: "4TO",
  QUINTO: "5TO",
  SEXTO: "6TO",
};

/** La carrera como la escribe el libro → `carreras` del ciclo. Vacío = tronco común. */
export const CARRERAS_LIBRO: Readonly<Record<string, string>> = {
  "RECURSOS HUMANOS": "RH",
  RH: "RH",
  MECATRONICA: "MECATRONICA",
};

/** Cuántos errores de celda se nombran por hoja; del resto se dice cuántos más hay. */
export const MAX_ERRORES_LISTADOS = 40;

/* ── Tipos ──────────────────────────────────────────────────────────────── */

export type CeldaLibro = string | number | boolean | null;
/** Una hoja como la manda el navegador: `celdas[fila][columna]`, base 0. */
export type HojaLibro = { nombre: string; celdas: CeldaLibro[][] };

export type ParcialRegistro = { id: string; numero: number; nombre: string };

export type ContextoAnalisis = {
  grupos: readonly GrupoBoleta[];
  parciales: readonly ParcialRegistro[];
  /** CURPs con inscripción ACTIVA en cada grupo (`inscripciones_alumno`). */
  inscritas: ReadonlyMap<string, ReadonlySet<string>>;
};

/** Una nota lista para `cargar_registro_parciales`. */
export type FilaRegistro = {
  evaluacionId: string;
  curp: string;
  materia: string;
  orden: number;
  socioemocional: boolean;
  valor: number | null;
  texto: TextoSocioemocional | null;
};

export type EstadoHoja = "ok" | "aviso" | "error";

export type ResultadoHoja = {
  hoja: string;
  estado: EstadoHoja;
  grupo: { id: string; etiqueta: string } | null;
  /** Alumnos inscritos en el grupo que trae la hoja (los que se escriben). */
  alumnos: number;
  materias: { nombre: string; socioemocional: boolean }[];
  /** Parciales que trae la hoja y cuántas notas lleva cada uno. */
  parciales: { numero: number; nombre: string; notas: number }[];
  filas: FilaRegistro[];
  avisos: string[];
  errores: string[];
};

export type ColumnaNota = {
  /** Índice base 0 en `celdas[fila]`. */
  indice: number;
  materia: string;
  orden: number;
  socioemocional: boolean;
  parcial: ParcialRegistro;
};

/* ── Utilidades ─────────────────────────────────────────────────────────── */

/** Sin acentos, en mayúsculas y con los espacios colapsados: para COMPARAR, no para guardar. */
export function normalizarTextoLibro(t: unknown): string {
  return String(t ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** El nombre de la materia TAL CUAL el libro: solo se recorta y se colapsan espacios. */
export function limpiarMateria(t: unknown): string {
  return String(t ?? "").replace(/\s+/g, " ").trim();
}

export function esSocioemocional(materia: string): boolean {
  return normalizarTextoLibro(materia).includes("SOCIOEMOCIONAL");
}

/** 0 → «A», 25 → «Z», 26 → «AA». */
export function letraColumna(indice: number): string {
  let n = indice + 1;
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

const celda = (h: HojaLibro, fila1: number, col1: number): CeldaLibro =>
  h.celdas[fila1 - 1]?.[col1 - 1] ?? null;

const vacia = (v: CeldaLibro) => v === null || (typeof v === "string" && v.trim() === "");

/** «8.0» → 8; cualquier otra cosa que no sea un número, null. */
function comoNumero(v: CeldaLibro): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && /^\s*\d+(?:\.\d+)?\s*$/.test(v)) return Number(v.trim());
  return null;
}

/* ── Límites ────────────────────────────────────────────────────────────── */

export function validarLimitesLibro(hojas: readonly HojaLibro[]): string | null {
  if (hojas.length === 0) return "El archivo no trae ninguna hoja.";
  if (hojas.length > LIMITES_LIBRO.hojas) {
    return `El archivo trae ${hojas.length} hojas y el máximo es ${LIMITES_LIBRO.hojas}.`;
  }
  for (const h of hojas) {
    if (h.celdas.length > LIMITES_LIBRO.filas) {
      return `La hoja «${h.nombre}» trae ${h.celdas.length} filas y el máximo es ${LIMITES_LIBRO.filas}.`;
    }
    if (h.celdas.some((f) => f.length > LIMITES_LIBRO.columnas)) {
      return `La hoja «${h.nombre}» trae más de ${LIMITES_LIBRO.columnas} columnas.`;
    }
  }
  return null;
}

/* ── De qué grupo es la hoja ────────────────────────────────────────────── */

/**
 * Por el CONTENIDO (C2 semestre · C3 carrera · C4 letra), no por el nombre de la
 * hoja: el nombre lo pone quien la copia, el encabezado es lo que se imprime.
 * Tiene que resolver a exactamente UN grupo del ciclo: la letra se repite entre
 * carreras, y «3RO A» sin carrera sería ambiguo.
 */
export function resolverGrupoDeHoja(
  h: HojaLibro,
  grupos: readonly GrupoBoleta[],
): { ok: true; grupo: GrupoBoleta } | { ok: false; error: string } {
  const p = POSICIONES;
  const semestreTxt = normalizarTextoLibro(celda(h, p.filaSemestre, p.columnaDato));
  const grado = SEMESTRES_LIBRO[semestreTxt];
  if (!grado) {
    return { ok: false, error: `El semestre de la celda C2 («${semestreTxt || "vacío"}») no se reconoce.` };
  }
  const carreraTxt = normalizarTextoLibro(celda(h, p.filaCarrera, p.columnaDato));
  const carrera = carreraTxt ? CARRERAS_LIBRO[carreraTxt] : "";
  if (carrera === undefined) {
    return { ok: false, error: `La carrera de la celda C3 («${carreraTxt}») no se reconoce.` };
  }
  const letra = normalizarTextoLibro(celda(h, p.filaGrupo, p.columnaDato));
  if (!letra) return { ok: false, error: "Falta la letra del grupo en la celda C4." };

  const nombre = `${grado} ${letra}${carrera ? ` ${carrera}` : ""}`;
  const candidatos = grupos.filter(
    (g) =>
      normalizarTextoLibro(g.grado) === grado &&
      normalizarTextoLibro(g.grupo) === letra &&
      normalizarTextoLibro(g.carreraClave) === carrera,
  );
  if (candidatos.length === 0) return { ok: false, error: `No hay grupo ${nombre} en el ciclo operativo.` };
  if (candidatos.length > 1) return { ok: false, error: `Hay más de un grupo ${nombre} en el ciclo: no se sabe cuál es.` };
  return { ok: true, grupo: candidatos[0] };
}

/* ── Qué es cada columna ────────────────────────────────────────────────── */

/**
 * Fila 5: el nombre de la materia, combinado sobre sus columnas (el lector solo
 * trae el valor en la primera, así que cada columna hereda la última materia a su
 * izquierda). Fila 6: «PARCIAL n». Una columna «PROMEDIO» de un libro viejo se
 * ignora con aviso: el promedio lo calcula la página.
 */
export function leerEncabezados(
  h: HojaLibro,
  parciales: readonly ParcialRegistro[],
): { columnas: ColumnaNota[]; avisos: string[]; errores: string[] } {
  const p = POSICIONES;
  const filaMateria = h.celdas[p.filaMateria - 1] ?? [];
  const filaParcial = h.celdas[p.filaParcial - 1] ?? [];
  const ancho = Math.max(filaMateria.length, filaParcial.length);
  const columnas: ColumnaNota[] = [];
  const avisos: string[] = [];
  const errores: string[] = [];
  const vistas = new Set<string>();
  let materia = "";
  let orden = 0;
  let promedioAvisado = false;

  for (let i = p.columnaPrimeraNota - 1; i < ancho; i++) {
    const m = limpiarMateria(filaMateria[i]);
    if (m) {
      materia = m;
      orden++;
    }
    const enc = normalizarTextoLibro(filaParcial[i]);
    if (!enc) continue;
    const ref = `${letraColumna(i)}${p.filaParcial}`;
    if (enc.includes("PROMEDIO")) {
      if (!promedioAvisado) avisos.push("Las columnas PROMEDIO se ignoran: el promedio lo calcula la página.");
      promedioAvisado = true;
      continue;
    }
    const n = /^PARCIAL\s*(\d+)$/.exec(enc);
    if (!n) {
      errores.push(`${ref}: «${String(filaParcial[i]).trim()}» no es un encabezado PARCIAL n.`);
      continue;
    }
    if (!materia) {
      errores.push(`${ref}: la columna no tiene materia arriba (fila ${p.filaMateria}).`);
      continue;
    }
    const parcial = parciales.find((x) => x.numero === Number(n[1]));
    if (!parcial) {
      errores.push(`${ref}: el ciclo operativo no tiene PARCIAL ${n[1]}.`);
      continue;
    }
    const clave = `${normalizarTextoLibro(materia)}|${parcial.numero}`;
    if (vistas.has(clave)) {
      errores.push(`${ref}: «${materia}» trae dos veces el PARCIAL ${parcial.numero}.`);
      continue;
    }
    vistas.add(clave);
    columnas.push({ indice: i, materia, orden, socioemocional: esSocioemocional(materia), parcial });
  }
  if (columnas.length === 0 && errores.length === 0) {
    errores.push(`La fila ${p.filaParcial} no trae ninguna columna PARCIAL n.`);
  }
  return { columnas, avisos, errores };
}

/* ── Qué vale cada celda ────────────────────────────────────────────────── */

export type LecturaCelda =
  | { tipo: "vacia" }
  | { tipo: "nota"; valor: number | null; texto: TextoSocioemocional | null }
  | { tipo: "error"; motivo: string };

export function leerCelda(v: CeldaLibro, socioemocional: boolean): LecturaCelda {
  if (vacia(v)) return { tipo: "vacia" };
  if (socioemocional) {
    const t = typeof v === "string" ? v.trim().toUpperCase() : "";
    if (t === "AC" || t === "NA") return { tipo: "nota", valor: null, texto: t };
    return { tipo: "error", motivo: "solo AC o NA" };
  }
  const n = comoNumero(v);
  if (n === null || !Number.isInteger(n) || n < NOTA_MINIMA || n > NOTA_MAXIMA) {
    return { tipo: "error", motivo: `solo ${NOTA_MINIMA} a ${NOTA_MAXIMA}` };
  }
  return { tipo: "nota", valor: n, texto: null };
}

/* ── Una hoja entera ────────────────────────────────────────────────────── */

export function analizarHoja(h: HojaLibro, ctx: ContextoAnalisis): ResultadoHoja {
  const base: ResultadoHoja = {
    hoja: h.nombre,
    estado: "error",
    grupo: null,
    alumnos: 0,
    materias: [],
    parciales: [],
    filas: [],
    avisos: [],
    errores: [],
  };
  const g = resolverGrupoDeHoja(h, ctx.grupos);
  if (!g.ok) return { ...base, errores: [g.error] };
  const grupo = { id: g.grupo.id, etiqueta: etiquetaGrupoBoleta(g.grupo) };

  const enc = leerEncabezados(h, ctx.parciales);
  const materias: ResultadoHoja["materias"] = [];
  for (const c of enc.columnas) {
    if (!materias.some((m) => m.nombre === c.materia)) materias.push({ nombre: c.materia, socioemocional: c.socioemocional });
  }
  if (enc.errores.length > 0) return { ...base, grupo, materias, avisos: enc.avisos, errores: enc.errores };

  const inscritas = ctx.inscritas.get(g.grupo.id) ?? new Set<string>();
  const p = POSICIONES;
  const avisos = [...enc.avisos];
  const errores: string[] = [];
  let erroresCelda = 0;
  const filas: FilaRegistro[] = [];
  const vistas = new Set<string>();
  let alumnos = 0;

  for (let r = p.filaPrimerAlumno - 1; r < h.celdas.length; r++) {
    const fila = h.celdas[r] ?? [];
    const nfila = r + 1;
    const curpCelda = fila[p.columnaCurp - 1] ?? null;
    const nombre = limpiarMateria(fila[p.columnaNombre - 1]);
    const conNotas = enc.columnas.some((c) => !vacia(fila[c.indice] ?? null));
    if (vacia(curpCelda)) {
      if (conNotas) errores.push(`Fila ${nfila}${nombre ? ` (${nombre})` : ""}: tiene calificaciones y no tiene CURP.`);
      continue;
    }
    const curp = normalizarCurp(String(curpCelda));
    if (!pareceCurp(curp)) {
      errores.push(`Fila ${nfila}: «${String(curpCelda).trim()}» no es una CURP.`);
      continue;
    }
    if (vistas.has(curp)) {
      errores.push(`Fila ${nfila}: la CURP ${curp} ya apareció antes en la hoja.`);
      continue;
    }
    vistas.add(curp);
    if (!inscritas.has(curp)) {
      avisos.push(`Fila ${nfila}${nombre ? `, ${nombre}` : ""}: su CURP no está inscrita en ${grupo.etiqueta}. No se carga.`);
      continue;
    }
    alumnos++;
    for (const c of enc.columnas) {
      const v = fila[c.indice] ?? null;
      const l = leerCelda(v, c.socioemocional);
      if (l.tipo === "vacia") continue;
      if (l.tipo === "error") {
        erroresCelda++;
        if (erroresCelda <= MAX_ERRORES_LISTADOS) {
          errores.push(`${letraColumna(c.indice)}${nfila}: «${String(v).trim()}» no vale en ${c.materia} (${l.motivo}).`);
        }
        continue;
      }
      filas.push({
        evaluacionId: c.parcial.id,
        curp,
        materia: c.materia,
        orden: c.orden,
        socioemocional: c.socioemocional,
        valor: l.valor,
        texto: l.texto,
      });
    }
  }
  if (erroresCelda > MAX_ERRORES_LISTADOS) {
    errores.push(`…y ${erroresCelda - MAX_ERRORES_LISTADOS} celdas más con el mismo problema.`);
  }

  const parciales = [...new Map(enc.columnas.map((c) => [c.parcial.numero, c.parcial])).values()]
    .sort((a, b) => a.numero - b.numero)
    .map((x) => ({ numero: x.numero, nombre: x.nombre, notas: filas.filter((f) => f.evaluacionId === x.id).length }));

  const estado: EstadoHoja = errores.length > 0 ? "error" : avisos.length > 0 ? "aviso" : "ok";
  return { hoja: h.nombre, estado, grupo, alumnos, materias, parciales, filas: estado === "error" ? [] : filas, avisos, errores };
}

/**
 * El libro entero. Dos hojas que resuelven al MISMO grupo salen las dos con
 * error: no hay forma de saber cuál es la buena.
 */
export function analizarLibro(
  hojas: readonly HojaLibro[],
  ctx: ContextoAnalisis,
): { ok: true; hojas: ResultadoHoja[] } | { ok: false; error: string } {
  const limite = validarLimitesLibro(hojas);
  if (limite) return { ok: false, error: limite };
  const resultados = hojas.map((h) => analizarHoja(h, ctx));
  const porGrupo = new Map<string, string[]>();
  for (const r of resultados) {
    if (r.grupo) porGrupo.set(r.grupo.id, [...(porGrupo.get(r.grupo.id) ?? []), r.hoja]);
  }
  for (const r of resultados) {
    const mismas = r.grupo ? (porGrupo.get(r.grupo.id) ?? []) : [];
    if (mismas.length > 1) {
      r.errores.push(`Las hojas ${mismas.join(", ")} son del mismo grupo (${r.grupo?.etiqueta}).`);
      r.estado = "error";
      r.filas = [];
    }
  }
  return { ok: true, hojas: resultados };
}

/** ¿Se puede cargar? Solo ✓ o ⚠, y con al menos una nota. */
export function hojaCargable(r: Pick<ResultadoHoja, "estado" | "filas">): boolean {
  return r.estado !== "error" && r.filas.length > 0;
}

/* ── El documento que ve el alumno ──────────────────────────────────────── */

/**
 * Qué parciales se ven. La familia, hasta el de la activación (con el P2
 * activado: P1 y P2, aunque el P3 ya esté cargado). El personal, todos.
 */
export function parcialesVisibles(
  parciales: readonly ParcialRegistro[],
  tope: Pick<ParcialRegistro, "numero"> | null,
): ParcialRegistro[] {
  const orden = [...parciales].sort((a, b) => a.numero - b.numero);
  return tope ? orden.filter((p) => p.numero <= tope.numero) : orden;
}

/** Media de las notas que hay, redondeada como la boleta. Sin ninguna: «—». */
export function promedioMateria(valores: readonly (number | null)[]): string {
  const v = valores.filter((x): x is number => typeof x === "number" && Number.isFinite(x));
  if (v.length === 0) return TEXTO_SIN_NOTA;
  const media = v.reduce((s, x) => s + x, 0) / v.length;
  return redondearBoleta(media, DECIMALES_PROMEDIO_REGISTRO).toFixed(DECIMALES_PROMEDIO_REGISTRO);
}

/** Media de los promedios de materia que se MUESTRAN. La socioemocional no entra. */
export function promedioGeneralRegistro(promedios: readonly string[]): string {
  const v = promedios.filter((p) => p !== TEXTO_SIN_NOTA).map(Number).filter((n) => Number.isFinite(n));
  if (v.length === 0) return TEXTO_SIN_NOTA;
  const media = v.reduce((s, x) => s + x, 0) / v.length;
  return redondearBoleta(media, DECIMALES_PROMEDIO_REGISTRO).toFixed(DECIMALES_PROMEDIO_REGISTRO);
}

export type NotaGuardada = {
  evaluacionId: string;
  materia: string;
  orden: number;
  socioemocional: boolean;
  valor: number | null;
  texto: string | null;
};

export type DatosRegistro = {
  nombre: string;
  curp: string;
  numeroControl: string | null;
  grado: string;
  grupo: string;
  carrera: string;
  periodoNombre: string;
  /** Los que se ven, ya recortados con `parcialesVisibles`. */
  parciales: readonly ParcialRegistro[];
  /** Parcial de la activación (familia); null = el personal, sin tope. */
  hasta: string | null;
  notas: readonly NotaGuardada[];
};

export type RegistroArmado = {
  titulo: string;
  institucion: string;
  cct: string;
  linea: string;
  nombre: string;
  curp: string;
  numeroControl: string;
  gradoGrupo: string;
  carrera: string;
  columnas: string[];
  filas: { materia: string; celdas: string[]; promedio: string }[];
  promedioGeneral: string;
  socioemocional: { materia: string; celdas: string[] }[];
  /** true = no hay ninguna nota en los parciales que se ven. */
  vacio: boolean;
  leyenda: string;
};

export function armarRegistro(d: DatosRegistro): RegistroArmado {
  const visibles = new Set(d.parciales.map((p) => p.id));
  const notas = d.notas.filter((n) => visibles.has(n.evaluacionId));

  // Una entrada por materia, en el orden de la hoja (y por nombre si empatan).
  const porMateria = new Map<string, { materia: string; orden: number; socio: boolean; porParcial: Map<string, NotaGuardada> }>();
  for (const n of notas) {
    const clave = `${n.socioemocional ? 1 : 0}|${n.materia}`;
    const m = porMateria.get(clave) ?? { materia: n.materia, orden: n.orden, socio: n.socioemocional, porParcial: new Map() };
    m.orden = Math.min(m.orden, n.orden);
    m.porParcial.set(n.evaluacionId, n);
    porMateria.set(clave, m);
  }
  const materias = [...porMateria.values()].sort(
    (a, b) => a.orden - b.orden || a.materia.localeCompare(b.materia, "es"),
  );

  const filas = materias
    .filter((m) => !m.socio)
    .map((m) => {
      const valores = d.parciales.map((p) => m.porParcial.get(p.id)?.valor ?? null);
      return {
        materia: m.materia,
        celdas: valores.map((v) => (v === null ? TEXTO_SIN_NOTA : String(v))),
        promedio: promedioMateria(valores),
      };
    });
  const socioemocional = materias
    .filter((m) => m.socio)
    .map((m) => ({
      materia: m.materia,
      celdas: d.parciales.map((p) => m.porParcial.get(p.id)?.texto ?? TEXTO_SIN_NOTA),
    }));

  return {
    titulo: TITULO_REGISTRO,
    institucion: PLANTEL.nombre,
    cct: PLANTEL.cct,
    linea: d.hasta
      ? `Ciclo ${d.periodoNombre} · hasta ${d.hasta}`
      : `Ciclo ${d.periodoNombre} · todos los parciales cargados`,
    nombre: d.nombre.trim().toUpperCase(),
    curp: d.curp.trim().toUpperCase(),
    numeroControl: (d.numeroControl ?? "").trim() || TEXTO_SIN_ASIGNAR,
    gradoGrupo: `${d.grado} ${d.grupo}`.trim(),
    carrera: tituloCarrera(d.carrera) ?? TEXTO_SIN_CARRERA,
    columnas: d.parciales.map((p) => p.nombre),
    filas,
    promedioGeneral: promedioGeneralRegistro(filas.map((f) => f.promedio)),
    socioemocional,
    vacio: notas.length === 0,
    leyenda: LEYENDA_REGISTRO,
  };
}

/* ── El recibo ──────────────────────────────────────────────────────────── */

/** «31 alumnos · 248 notas». */
export function resumenCarga(c: { alumnos: number; notas: number }): string {
  const a = `${c.alumnos} ${c.alumnos === 1 ? "alumno" : "alumnos"}`;
  const n = `${c.notas} ${c.notas === 1 ? "nota" : "notas"}`;
  return `${a} · ${n}`;
}
