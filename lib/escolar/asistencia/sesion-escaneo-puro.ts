/**
 * sesion-escaneo-puro.ts — MÓDULO PURO de una sesión de escaneo de la app de pase
 * de lista (PROMPT AE, Parte E2). Corre en el celular, sin red.
 *
 * Decide:
 *   · qué es cada QR leído: alumno NUEVO del grupo, REPETIDO, de OTRO grupo,
 *     un fuera de escuela que REGRESÓ o algo DESCONOCIDO (decisión 14);
 *   · el resumen al terminar: presentes, faltantes y fuera de escuela aparte
 *     (decisión 7), y lo que se sube (solo claves, nunca CURPs);
 *   · qué días y bloques ofrece el selector (decisiones 4 y 5).
 *
 * La clave se normaliza con la MISMA regla que el servidor (`normalizarClave`),
 * así una lectura parcial o un QR ajeno se descarta aquí sin ir a la red.
 * Lo prueba `scripts/test-sesion-escaneo.mjs`.
 */
import { normalizarClave } from "../alumno/credencial-qr-puro.ts";
import { diaSemanaDeFecha, sugerirBloque, type BloqueDelDia } from "./pase-lista-puro.ts";

export type AlumnoLocal = {
  clave: string;
  nombre: string;
  grupoId: string;
  grupo: string;
  fueraDeEscuela: boolean;
};

export type TipoLectura = "nuevo" | "repetido" | "otro_grupo" | "desconocido" | "regreso";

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
};

export type DecisionFaltante = "falta" | "fuera" | "presente";

export const ESTADO_INICIAL: EstadoEscaneo = { presentes: [], otrosGrupos: [], desconocidos: 0 };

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
    return { estado, lectura: { tipo: "repetido", ...base } };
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
