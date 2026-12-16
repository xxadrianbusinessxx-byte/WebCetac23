/**
 * pase-lista-puro.ts — MÓDULO PURO del pase de lista con QR (PROMPT AE, Parte D).
 *
 * Decide, sin base de datos:
 *   · qué bloques tiene una materia un día (del horario oficial) y cuál sugerir
 *     según la hora (decisión 4);
 *   · si un día admite pase de lista (decisión 5);
 *   · el PLAN de escritura de un bloque: las filas de `asistencia_bloques` y el
 *     mismo plan `{ clasesImpartidas, asistencias }` que arma el Excel, ya
 *     derivado de TODOS los bloques del día (decisión 12);
 *   · si hay conflicto con una subida por Excel del mismo día (decisión 11).
 *
 * Reglas que vale la pena tener a la vista:
 *   · un alumno FUERA DE ESCUELA no genera fila (sus días quedan `pendiente`),
 *     salvo que escanee: entonces está presente y se avisa (decisión 7);
 *   · `clases_impartidas.clases` = bloques DISTINTOS registrados ese día, nunca
 *     más que los del horario; `clases_asistidas` = bloques con presente.
 *
 * Lo prueba `scripts/test-pase-lista.mjs`.
 */
import { clavesEquivalenciaMateria, materiaClaveHorario } from "../horario/horario-semanal-puro.ts";

// ── Tipos ──────────────────────────────────────────────────────────────────

/** Lo que el plan necesita de un bloque de `horario_semanal`. */
export type BloqueHorarioPase = {
  dia_semana: string;
  hora_inicio: string;
  hora_fin: string;
  materia_clave: string;
  materia_nombre: string;
  materia_id: string | null;
};

export type MateriaCatalogoPase = { id: string; clave: string | null; nombre: string | null };

export type BloqueDelDia = { numero: number; inicio: string; fin: string };

export type InscritoPase = {
  curp: string;
  nombre: string;
  grado: string;
  grupo: string;
  carrera: string;
};

/** Fila previa de `asistencia_bloques` del mismo día y materia. */
export type BloquePrevio = { curp: string; bloque: number; presente: boolean };

export type EntradaPlanPase = {
  grupoMateriaId: string;
  periodoId: string;
  fecha: string;
  bloque: number;
  /** Bloques que la materia tiene ese día según el horario. */
  totalBloquesDia: number;
  profesorId: number;
  loteId: string;
  inscritos: readonly InscritoPase[];
  /** CURPs con marca activa de fuera de escuela (incluye las recién marcadas). */
  fueraDeEscuela: ReadonlySet<string>;
  /** CURPs presentes en ESTE bloque (escaneados o marcados a mano). */
  presentes: ReadonlySet<string>;
  /** Filas de otros bloques del mismo día (las de este bloque se reemplazan). */
  previos: readonly BloquePrevio[];
};

export type FilaBloquePase = {
  curp: string;
  grupo_materia_id: string;
  periodo_id: string;
  fecha: string;
  bloque: number;
  presente: boolean;
  profesor_id: number;
  lote_id: string;
};

export type FilaClasesPase = {
  grado: string;
  grupo: string;
  carrera: string;
  fecha: string;
  clases: number;
  profesor_id: number;
  grupo_materia_id: string;
  periodo_id: string;
};

export type FilaAsistenciaPase = {
  curp: string;
  grado: string;
  grupo: string;
  carrera: string;
  nombre: string;
  fecha: string;
  clases_asistidas: number;
  profesor_id: number;
  grupo_materia_id: string;
  periodo_id: string;
};

export type ResumenPase = {
  presentes: number;
  faltas: number;
  fueraDeEscuela: number;
  /** Fuera de escuela que escanearon: cuentan presentes; se avisa al profesor. */
  regresaron: string[];
  bloquesRegistrados: number;
};

export type PlanPase = {
  bloques: FilaBloquePase[];
  clases: FilaClasesPase[];
  asistencias: FilaAsistenciaPase[];
  resumen: ResumenPase;
};

// ── Constantes ─────────────────────────────────────────────────────────────

const DIAS_JS = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"] as const;

// ── Horario ────────────────────────────────────────────────────────────────

/** Clave de UN pase de lista (materia, día, bloque): la misma en el servidor y en el celular. */
export function clavePase(grupoMateriaId: string, fecha: string, bloque: number): string {
  return `${grupoMateriaId}|${fecha}|${bloque}`;
}

/** Día de la semana (sin acentos) de una fecha YYYY-MM-DD, sin zona horaria. */
export function diaSemanaDeFecha(fecha: string): string {
  const [a, m, d] = fecha.slice(0, 10).split("-").map(Number);
  if (!a || !m || !d) return "";
  return DIAS_JS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]!;
}

/** ¿Este bloque del horario es de esta materia del catálogo? Mismo puente que el Excel. */
export function bloqueEsDeMateria(b: BloqueHorarioPase, m: MateriaCatalogoPase): boolean {
  if (b.materia_id && b.materia_id === m.id) return true;
  const claveBloque = b.materia_clave || materiaClaveHorario(b.materia_nombre);
  if (!claveBloque) return false;
  const candidatas = new Set([
    materiaClaveHorario(m.nombre ?? ""),
    materiaClaveHorario(m.clave ?? ""),
    ...clavesEquivalenciaMateria(m.nombre ?? ""),
    ...clavesEquivalenciaMateria(m.clave ?? ""),
  ]);
  candidatas.delete("");
  return candidatas.has(claveBloque);
}

const aMinutos = (h: string): number => {
  const [hh, mm] = h.split(":").map(Number);
  return (hh ?? 0) * 60 + (mm ?? 0);
};

/** Bloques de la materia ese día, en orden de hora, numerados desde 1. */
export function bloquesDeMateriaEnDia(
  bloques: readonly BloqueHorarioPase[],
  materia: MateriaCatalogoPase,
  fecha: string,
): BloqueDelDia[] {
  const dia = diaSemanaDeFecha(fecha);
  return bloques
    .filter((b) => b.dia_semana === dia && bloqueEsDeMateria(b, materia))
    .map((b) => ({ inicio: b.hora_inicio.slice(0, 5), fin: b.hora_fin.slice(0, 5) }))
    .sort((a, b) => aMinutos(a.inicio) - aMinutos(b.inicio))
    .map((b, i) => ({ numero: i + 1, ...b }));
}

/** Por día de la semana: los bloques de la materia (para el paquete sin conexión). */
export function bloquesDeMateriaPorDia(
  bloques: readonly BloqueHorarioPase[],
  materia: MateriaCatalogoPase,
): Record<string, { inicio: string; fin: string }[]> {
  const salida: Record<string, { inicio: string; fin: string }[]> = {};
  for (const b of bloques) {
    if (!bloqueEsDeMateria(b, materia)) continue;
    (salida[b.dia_semana] ??= []).push({ inicio: b.hora_inicio.slice(0, 5), fin: b.hora_fin.slice(0, 5) });
  }
  for (const k of Object.keys(salida)) salida[k]!.sort((a, b) => aMinutos(a.inicio) - aMinutos(b.inicio));
  return salida;
}

/**
 * Bloque sugerido para `hora` (HH:MM): el que está en curso; si no, el siguiente;
 * si ya pasaron todos, el último. Con lista vacía, 1.
 */
export function sugerirBloque(bloquesDia: readonly BloqueDelDia[], hora: string): number {
  if (bloquesDia.length === 0) return 1;
  const ahora = aMinutos(hora);
  const enCurso = bloquesDia.find((b) => aMinutos(b.inicio) <= ahora && ahora < aMinutos(b.fin));
  if (enCurso) return enCurso.numero;
  const siguiente = bloquesDia.find((b) => aMinutos(b.inicio) > ahora);
  return siguiente ? siguiente.numero : bloquesDia[bloquesDia.length - 1]!.numero;
}

// ── Validación del día ─────────────────────────────────────────────────────

export type ParcialPase = { fecha_inicio: string | null; fecha_fin: string | null; activo?: boolean | null };

/** Hoy o un día anterior, dentro de un parcial ACTIVO, día de clase y con bloques. */
export function validarDiaPaseLista(input: {
  fecha: string;
  hoy: string;
  parciales: readonly ParcialPase[];
  /** `calendario_escolar.tipo` de ese día, o null si el calendario no lo trae. */
  tipoDia: string | null;
  totalBloquesDia: number;
  bloque: number;
}): { ok: true } | { ok: false; error: string } {
  const f = input.fecha.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) return { ok: false, error: "La fecha no es válida." };
  if (f > input.hoy.slice(0, 10)) return { ok: false, error: "No se puede pasar lista de un día futuro." };
  const enParcial = input.parciales.some(
    (p) => p.activo !== false && p.fecha_inicio && p.fecha_fin && p.fecha_inicio.slice(0, 10) <= f && f <= p.fecha_fin.slice(0, 10),
  );
  if (!enParcial) return { ok: false, error: "Ese día no pertenece a un parcial activo del ciclo." };
  if (input.tipoDia !== "clase") {
    return { ok: false, error: "Ese día no es día de clase en el calendario escolar." };
  }
  if (input.totalBloquesDia <= 0) {
    return { ok: false, error: "La materia no tiene clase ese día según el horario." };
  }
  if (!Number.isInteger(input.bloque) || input.bloque < 1 || input.bloque > input.totalBloquesDia) {
    return { ok: false, error: `Ese día la materia tiene ${input.totalBloquesDia} ${input.totalBloquesDia === 1 ? "clase" : "clases"}: elige un bloque válido.` };
  }
  return { ok: true };
}

// ── Conflicto con Excel ────────────────────────────────────────────────────

/** ¿El resumen del día ya lo escribió el Excel (o el legado, origen NULL)? */
export function hayConflictoConExcel(origenesExistentes: readonly (string | null)[]): boolean {
  return origenesExistentes.some((o) => o !== "qr");
}

// ── Plan ───────────────────────────────────────────────────────────────────

/** El plan de un bloque, con el resumen del día derivado de todos sus bloques. */
export function planPaseLista(e: EntradaPlanPase): PlanPase {
  const porCurp = new Map(e.inscritos.map((i) => [i.curp, i]));
  const regresaron: string[] = [];
  const bloques: FilaBloquePase[] = [];
  let presentes = 0;
  let faltas = 0;
  let fuera = 0;
  for (const i of e.inscritos) {
    const presente = e.presentes.has(i.curp);
    if (e.fueraDeEscuela.has(i.curp) && !presente) {
      fuera++;
      continue;
    }
    if (e.fueraDeEscuela.has(i.curp) && presente) regresaron.push(i.curp);
    if (presente) presentes++;
    else faltas++;
    bloques.push({
      curp: i.curp,
      grupo_materia_id: e.grupoMateriaId,
      periodo_id: e.periodoId,
      fecha: e.fecha,
      bloque: e.bloque,
      presente,
      profesor_id: e.profesorId,
      lote_id: e.loteId,
    });
  }

  // Todos los bloques del día: los previos de OTROS bloques + los de este.
  const todos: BloquePrevio[] = [
    ...e.previos.filter((p) => p.bloque !== e.bloque),
    ...bloques.map((b) => ({ curp: b.curp, bloque: b.bloque, presente: b.presente })),
  ];
  const distintos = new Set(todos.map((t) => t.bloque));
  const clasesDia = Math.min(distintos.size, Math.max(e.totalBloquesDia, 0));
  const asistidasPorCurp = new Map<string, number>();
  for (const t of todos) {
    if (!porCurp.has(t.curp)) continue;
    asistidasPorCurp.set(t.curp, (asistidasPorCurp.get(t.curp) ?? 0) + (t.presente ? 1 : 0));
  }

  const primero = e.inscritos[0];
  const clases: FilaClasesPase[] = primero
    ? [
        {
          grado: primero.grado,
          grupo: primero.grupo,
          carrera: primero.carrera,
          fecha: e.fecha,
          clases: clasesDia,
          profesor_id: e.profesorId,
          grupo_materia_id: e.grupoMateriaId,
          periodo_id: e.periodoId,
        },
      ]
    : [];

  const asistencias: FilaAsistenciaPase[] = [...asistidasPorCurp.entries()].map(([curp, n]) => {
    const i = porCurp.get(curp)!;
    return {
      curp,
      grado: i.grado,
      grupo: i.grupo,
      carrera: i.carrera,
      nombre: i.nombre,
      fecha: e.fecha,
      clases_asistidas: Math.min(n, clasesDia),
      profesor_id: e.profesorId,
      grupo_materia_id: e.grupoMateriaId,
      periodo_id: e.periodoId,
    };
  });

  return {
    bloques,
    clases,
    asistencias,
    resumen: { presentes, faltas, fueraDeEscuela: fuera, regresaron, bloquesRegistrados: clasesDia },
  };
}
