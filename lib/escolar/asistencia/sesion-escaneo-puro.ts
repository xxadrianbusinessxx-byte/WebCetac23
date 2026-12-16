/**
 * sesion-escaneo-puro.ts — MÓDULO PURO de una sesión de escaneo de la app de pase
 * de lista (PROMPT AE, Parte E2). Corre en el celular, sin red.
 *
 * Decide:
 *   · qué es cada QR leído: alumno NUEVO del grupo, REPETIDO, de OTRO grupo,
 *     un fuera de escuela que REGRESÓ o algo DESCONOCIDO (decisión 14);
 *   · el resumen al terminar: presentes, faltantes y fuera de escuela aparte
 *     (decisión 7), y lo que se sube (solo claves, nunca CURPs);
 *   · qué días y bloques ofrece el selector (decisiones 4 y 5);
 *   · «Continuar escaneo»: con quiénes arranca un pase que ya tenía lista (los
 *     presentes del servidor o, si aún no sube, los del lote pendiente), y
 *     qué escaneo sin terminar se puede retomar.
 *
 * La clave se normaliza con la MISMA regla que el servidor (`normalizarClave`),
 * así una lectura parcial o un QR ajeno se descarta aquí sin ir a la red.
 * Lo prueba `scripts/test-sesion-escaneo.mjs`.
 */
import { normalizarClave } from "../alumno/credencial-qr-puro.ts";
import { clavePase, diaSemanaDeFecha, sugerirBloque, type BloqueDelDia } from "./pase-lista-puro.ts";

export type AlumnoLocal = {
  clave: string;
  nombre: string;
  grupoId: string;
  grupo: string;
  fueraDeEscuela: boolean;
};

export type TipoLectura = "nuevo" | "repetido" | "ya_estaba" | "otro_grupo" | "desconocido" | "regreso";

export type Lectura = {
  tipo: TipoLectura;
  /** Clave canónica, o el texto crudo si no era una clave. */
  clave: string;
  nombre: string | null;
  grupo: string | null;
};

export type EstadoEscaneo = {
  /** Claves presentes, en el orden en que se leyeron. */
  presentes: string[];
  /** Claves de otros grupos que se leyeron (para avisar, no se suben). */
  otrosGrupos: string[];
  desconocidos: number;
  /** Claves que ya estaban presentes antes de este escaneo («Continuar escaneo»). */
  deAntes: string[];
};

export type DecisionFaltante = "falta" | "fuera" | "presente";

export const ESTADO_INICIAL: EstadoEscaneo = { presentes: [], otrosGrupos: [], desconocidos: 0, deAntes: [] };

/** Índice clave → alumno, una vez por paquete. */
export function indicePorClave(alumnos: readonly AlumnoLocal[]): Map<string, AlumnoLocal> {
  return new Map(alumnos.map((a) => [a.clave, a]));
}

/** Registra un texto leído por la cámara (o tecleado). No muta el estado. */
export function registrarLectura(
  estado: EstadoEscaneo,
  texto: string,
  indice: ReadonlyMap<string, AlumnoLocal>,
  grupoId: string,
): { estado: EstadoEscaneo; lectura: Lectura } {
  const clave = normalizarClave(texto);
  const alumno = clave ? indice.get(clave) : undefined;
  if (!clave || !alumno) {
    return {
      estado: { ...estado, desconocidos: estado.desconocidos + 1 },
      lectura: { tipo: "desconocido", clave: clave ?? texto.slice(0, 40), nombre: null, grupo: null },
    };
  }
  const base = { clave, nombre: alumno.nombre, grupo: alumno.grupo };
  if (alumno.grupoId !== grupoId) {
    const otros = estado.otrosGrupos.includes(clave) ? estado.otrosGrupos : [...estado.otrosGrupos, clave];
    return { estado: { ...estado, otrosGrupos: otros }, lectura: { tipo: "otro_grupo", ...base } };
  }
  if (estado.presentes.includes(clave)) {
    // Un presente de la lista anterior no es un repetido de este escaneo.
    const tipo = estado.deAntes.includes(clave) ? "ya_estaba" : "repetido";
    return { estado, lectura: { tipo, ...base } };
  }
  return {
    estado: { ...estado, presentes: [...estado.presentes, clave] },
    lectura: { tipo: alumno.fueraDeEscuela ? "regreso" : "nuevo", ...base },
  };
}

export type ResumenEscaneo = {
  presentes: AlumnoLocal[];
  /** Del grupo, sin marca de fuera de escuela, no escaneados. */
  faltantes: AlumnoLocal[];
  /** Con marca de fuera de escuela y no escaneados: aparte, no cuentan. */
  fueraDeEscuela: AlumnoLocal[];
  /** Escaneados que estaban marcados fuera de escuela. */
  regresaron: AlumnoLocal[];
  totalGrupo: number;
};

/** Resumen al pulsar «Terminar escaneo». Alfabético para revisar a mano. */
export function resumenEscaneo(
  estado: EstadoEscaneo,
  alumnos: readonly AlumnoLocal[],
  grupoId: string,
): ResumenEscaneo {
  const delGrupo = alumnos.filter((a) => a.grupoId === grupoId);
  const presentes = new Set(estado.presentes);
  const orden = (a: AlumnoLocal, b: AlumnoLocal) => a.nombre.localeCompare(b.nombre, "es");
  return {
    presentes: delGrupo.filter((a) => presentes.has(a.clave)).sort(orden),
    faltantes: delGrupo.filter((a) => !presentes.has(a.clave) && !a.fueraDeEscuela).sort(orden),
    fueraDeEscuela: delGrupo.filter((a) => !presentes.has(a.clave) && a.fueraDeEscuela).sort(orden),
    regresaron: delGrupo.filter((a) => presentes.has(a.clave) && a.fueraDeEscuela).sort(orden),
    totalGrupo: delGrupo.length - delGrupo.filter((a) => a.fueraDeEscuela && !presentes.has(a.clave)).length,
  };
}

/**
 * Lo que se sube: presentes (escaneados + marcados a mano) y los nuevos fuera de
 * escuela. Un faltante sin decisión es falta: no se manda (el servidor lo deduce).
 */
export function cargaDeSubida(
  estado: EstadoEscaneo,
  decisiones: ReadonlyMap<string, DecisionFaltante>,
): { presentes: string[]; fueraDeEscuela: string[] } {
  const presentes = new Set(estado.presentes);
  const fuera: string[] = [];
  for (const [clave, d] of decisiones) {
    if (d === "presente") presentes.add(clave);
    else if (d === "fuera" && !presentes.has(clave)) fuera.push(clave);
  }
  return { presentes: [...presentes], fueraDeEscuela: fuera };
}

// ── Selector de día y bloque ───────────────────────────────────────────────

/** Días de clase (≤ hoy) en que la materia tiene bloques: del más reciente al más viejo. */
export function fechasDisponibles(
  diasClase: readonly string[],
  bloquesPorDia: Readonly<Record<string, readonly { inicio: string; fin: string }[]>>,
  hoy: string,
): string[] {
  return diasClase
    .filter((f) => f <= hoy && (bloquesPorDia[diaSemanaDeFecha(f)]?.length ?? 0) > 0)
    .sort()
    .reverse();
}

/** Bloques numerados de esa fecha (del paquete) y el sugerido por la hora. */
export function bloquesDeFecha(
  bloquesPorDia: Readonly<Record<string, readonly { inicio: string; fin: string }[]>>,
  fecha: string,
  hora: string,
  hoy: string,
): { bloques: BloqueDelDia[]; sugerido: number } {
  const bloques = (bloquesPorDia[diaSemanaDeFecha(fecha)] ?? []).map((b, i) => ({ numero: i + 1, ...b }));
  // Hoy se sugiere por la hora; un día anterior, el primero.
  return { bloques, sugerido: fecha === hoy ? sugerirBloque(bloques, hora) : 1 };
}

// ── Continuar un pase que ya tenía lista ───────────────────────────────────

/** Lo mínimo de un lote de la cola local que importa aquí. */
export type LotePase = {
  loteId: string;
  grupoMateriaId: string;
  fecha: string;
  bloque: number;
  presentes: string[];
  creadoEn: string;
};

export type Previos = {
  claves: string[];
  /** De dónde salieron: lo subido, un lote que aún no sube, o nada. */
  fuente: "servidor" | "pendiente" | "ninguna";
};

const mismoPase = (l: LotePase, gm: string, fecha: string, bloque: number) =>
  l.grupoMateriaId === gm && l.fecha === fecha && l.bloque === bloque;

/**
 * Quiénes ya estaban presentes en ese pase. El lote pendiente más nuevo manda
 * sobre el servidor: es lo último que pasó el profesor y aún no sube.
 * `presentesPorBloque` falta en un paquete guardado antes de esta versión.
 */
export function presentesPrevios(
  presentesPorBloque: Readonly<Record<string, readonly string[]>> | undefined,
  cola: readonly LotePase[],
  gm: string,
  fecha: string,
  bloque: number,
): Previos {
  const pendiente = cola
    .filter((l) => mismoPase(l, gm, fecha, bloque))
    .sort((a, b) => b.creadoEn.localeCompare(a.creadoEn))[0];
  if (pendiente) return { claves: [...pendiente.presentes], fuente: "pendiente" };
  const delServidor = presentesPorBloque?.[clavePase(gm, fecha, bloque)];
  if (delServidor) return { claves: [...delServidor], fuente: "servidor" };
  return { claves: [], fuente: "ninguna" };
}

/** Bloques de ese día que ya tienen lista: subida o en la cola del teléfono. */
export function bloquesConLista(
  registrados: Readonly<Record<string, readonly number[]>>,
  cola: readonly LotePase[],
  gm: string,
  fecha: string,
): number[] {
  const s = new Set(registrados[`${gm}|${fecha}`] ?? []);
  for (const l of cola) if (l.grupoMateriaId === gm && l.fecha === fecha) s.add(l.bloque);
  return [...s].sort((a, b) => a - b);
}

/**
 * Estado con el que arranca «Continuar escaneo»: los previos que siguen siendo
 * del grupo (un alumno cambiado de grupo no se arrastra), sin repetir.
 */
export function estadoContinuando(
  previos: readonly string[],
  indice: ReadonlyMap<string, AlumnoLocal>,
  grupoId: string,
): EstadoEscaneo {
  const claves = [
    ...new Set(
      previos
        .map((c) => normalizarClave(c))
        .filter((c): c is string => Boolean(c) && indice.get(c!)?.grupoId === grupoId),
    ),
  ];
  return { ...ESTADO_INICIAL, presentes: claves, deAntes: [...claves] };
}

/** Lotes de la cola que un pase nuevo del MISMO bloque deja sin efecto. */
export function lotesReemplazados(cola: readonly LotePase[], nuevo: LotePase): string[] {
  return cola
    .filter((l) => l.loteId !== nuevo.loteId && mismoPase(l, nuevo.grupoMateriaId, nuevo.fecha, nuevo.bloque))
    .map((l) => l.loteId);
}

/**
 * El paquete guardado tras subir un lote con éxito: ese bloque queda con lista
 * y con sus presentes, así «Continuar» sirve aunque no se descargue otro paquete.
 */
export function paqueteConSubida<
  P extends { registrados: Record<string, number[]>; presentesPorBloque?: Record<string, string[]> },
>(paquete: P, lote: LotePase): P {
  const k = `${lote.grupoMateriaId}|${lote.fecha}`;
  const bloques = [...new Set([...(paquete.registrados[k] ?? []), lote.bloque])].sort((a, b) => a - b);
  return {
    ...paquete,
    registrados: { ...paquete.registrados, [k]: bloques },
    presentesPorBloque: {
      ...(paquete.presentesPorBloque ?? {}),
      [clavePase(lote.grupoMateriaId, lote.fecha, lote.bloque)]: [...lote.presentes],
    },
  };
}

// ── Escaneo sin terminar (se guarda en el teléfono) ────────────────────────

export type BorradorEscaneo = {
  grupoMateriaId: string;
  fecha: string;
  bloque: number;
  fase: "escaneando" | "revisar";
  estado: EstadoEscaneo;
  decisiones: [string, DecisionFaltante][];
  guardadoEn: string;
};

const esListaDeTexto = (x: unknown): x is string[] => Array.isArray(x) && x.every((v) => typeof v === "string");
const DECISIONES: readonly string[] = ["falta", "fuera", "presente"];

/**
 * El borrador leído del teléfono, si sigue sirviendo: forma válida, materia que
 * el profesor aún tiene en su paquete, y un día y bloque que el selector aún
 * ofrece (si el parcial cerró, ya no). Si no, null (se descarta).
 */
export function borradorVigente(
  x: unknown,
  materias: readonly { grupoMateriaId: string; bloquesPorDia: Readonly<Record<string, readonly { inicio: string; fin: string }[]>> }[],
  diasClase: readonly string[],
  hoy: string,
): BorradorEscaneo | null {
  if (!x || typeof x !== "object") return null;
  const b = x as Record<string, unknown>;
  const e = (b.estado ?? null) as Record<string, unknown> | null;
  if (
    typeof b.grupoMateriaId !== "string" ||
    typeof b.fecha !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(b.fecha) ||
    typeof b.bloque !== "number" ||
    !Number.isInteger(b.bloque) ||
    b.bloque < 1 ||
    (b.fase !== "escaneando" && b.fase !== "revisar") ||
    typeof b.guardadoEn !== "string" ||
    !e ||
    !esListaDeTexto(e.presentes) ||
    !esListaDeTexto(e.otrosGrupos) ||
    typeof e.desconocidos !== "number" ||
    !Array.isArray(b.decisiones)
  ) {
    return null;
  }
  const materia = materias.find((m) => m.grupoMateriaId === b.grupoMateriaId);
  if (!materia) return null;
  if (!fechasDisponibles(diasClase, materia.bloquesPorDia, hoy).includes(b.fecha)) return null;
  if (b.bloque > (materia.bloquesPorDia[diaSemanaDeFecha(b.fecha)]?.length ?? 0)) return null;
  const decisiones = (b.decisiones as unknown[]).filter(
    (d): d is [string, DecisionFaltante] =>
      Array.isArray(d) && d.length === 2 && typeof d[0] === "string" && DECISIONES.includes(d[1] as string),
  );
  return {
    grupoMateriaId: b.grupoMateriaId,
    fecha: b.fecha,
    bloque: b.bloque,
    fase: b.fase,
    estado: {
      presentes: [...e.presentes],
      otrosGrupos: [...e.otrosGrupos],
      desconocidos: e.desconocidos,
      deAntes: esListaDeTexto(e.deAntes) ? [...e.deAntes] : [],
    },
    decisiones,
    guardadoEn: b.guardadoEn,
  };
}
