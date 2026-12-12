"use client";

/**
 * bloques-asistencia.tsx — los bloques con DATOS de la vista «asistencia»
 * (PROMPT AG, decisión 14). Extraen, tal cual, las secciones de hoy de
 * `calendario-asistencia-alumno.tsx`: resumen con porcentaje, desglose por
 * parcial, leyenda de colores, calendario mensual y detalle del día. Son
 * PRESENTACIONALES: el estado (mes visible, día elegido, justificar, anular)
 * sigue en el componente padre, que pasa callbacks y el contenido interactivo
 * del detalle como `extrasDetalle`.
 */
import type { ReactNode } from "react";
import {
  datosDeCampos,
  type Bloque,
} from "@/lib/escolar/plantilla/plantilla-vista-puro";
import type {
  ColorDia,
  DiaEstadoAsistencia,
  MateriaDelDia,
  ResumenPorParcial,
} from "@/lib/escolar/asistencia/asistencias";
import { BloquePanelSimple } from "./render-panel";

/**
 * tokens: `--oc-alert` es solo punto; el texto va con `--oc-alert-text`. Lo
 * mismo con el naranja nuevo (`--oc-warn` / `--oc-warn-text`). Nada de hex.
 */
const INFO_COLOR: Record<
  ColorDia,
  { etiqueta: string; corta: string; clase: string; punto: string }
> = {
  verde: {
    etiqueta: "Asistió a todo",
    corta: "completa",
    clase: "bg-[var(--oc-ok)]/20 border-[var(--oc-ok)]/60 text-[var(--oc-text)]",
    punto: "bg-[var(--oc-ok)]",
  },
  naranja: {
    etiqueta: "Asistió a la mitad o más",
    corta: "mitad o más",
    clase: "bg-[var(--oc-warn)]/20 border-[var(--oc-warn)]/60 text-[var(--oc-warn-text)]",
    punto: "bg-[var(--oc-warn)]",
  },
  rojo: {
    etiqueta: "Asistió a menos de la mitad",
    corta: "menos de la mitad",
    clase: "bg-[var(--oc-alert)]/20 border-[var(--oc-alert)]/60 text-[var(--oc-alert-text)]",
    punto: "bg-[var(--oc-alert)]",
  },
  pendiente: {
    etiqueta: "Pendiente",
    corta: "pendiente",
    clase: "bg-[var(--oc-input)] border-[var(--oc-border-active)] text-[var(--oc-text)]",
    punto: "bg-[var(--oc-muted)]",
  },
  sin_clase: {
    etiqueta: "Sin clase",
    corta: "sin clase",
    clase: "bg-[var(--oc-surface)] border-[var(--oc-border)] text-[var(--oc-muted)]",
    punto: "bg-[var(--oc-border)]",
  },
};

/** Orden único de los colores: leyenda, resumen del mes y resumen por parcial. */
export const ORDEN_COLORES: readonly ColorDia[] = [
  "verde",
  "naranja",
  "rojo",
  "pendiente",
  "sin_clase",
];

/** Texto de UNA línea de materia en el detalle del día (PROMPT S · B). */
function lineaMateria(m: MateriaDelDia): string {
  if (m.tipo === "justificacion") return m.nombre;
  if (m.estado === "pendiente") return `${m.nombre} · pendiente`;
  const asistidas = m.asistidas ?? 0;
  if (m.clasesJustificadas > 0) {
    return `${m.nombre} · ${asistidas} de ${m.clases} — justificada`;
  }
  if (m.estado === "completa") return `${m.nombre} · ${asistidas} de ${m.clases} ✓`;
  if (m.estado === "falta") return `${m.nombre} · ${asistidas} de ${m.clases} — faltó`;
  return `${m.nombre} · ${asistidas} de ${m.clases}`;
}

const NOMBRES_MESES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

const NOMBRES_DIAS = ["L", "M", "M", "J", "V", "S", "D"];

/** Lo que el padre pasa a `dibujarBloqueAsistencia` para pintar CUALQUIER
 *  bloque: los datos derivados, el mes visible y los callbacks. */
export type DatosDibujoAsistencia = {
  nombreAlumno?: string;
  resumen: { porColor: Record<ColorDia, number>; porcentaje: number };
  resumenPorParcial: ResumenPorParcial[];
  conflictos: { fecha: string; parciales: { id: string; numero: number; nombre: string }[] }[];
  diasSinParcial: string[];
  mesVisible: Date;
  celdasMes: (string | null)[];
  diasPorFecha: Map<string, DiaEstadoAsistencia>;
  seleccionado: string | null;
  hoyISO: string;
  onSeleccionarFecha: (fecha: string) => void;
  cambiarMes: (delta: number) => void;
  /** La parte interactiva del detalle (justificar / anular), armada en el padre. */
  extrasDetalle?: ReactNode;
};

function PildoraMes({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-full border border-[var(--oc-border)] bg-[var(--oc-input)] px-4 py-2 text-[11px] font-extrabold uppercase tracking-wide text-[var(--oc-text)] transition hover:brightness-110"
    >
      {children}
    </button>
  );
}

/** Resumen del mes: conteos por color y el porcentaje EN CLASES. */
export function BloqueResumenAsistencia({
  resumen,
  mostrarConteos,
}: {
  resumen: DatosDibujoAsistencia["resumen"];
  mostrarConteos: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2 rounded-3xl border border-[var(--oc-border)] bg-[var(--oc-input)] p-3 text-[10px] font-bold text-[var(--oc-text)]">
      {mostrarConteos &&
        ORDEN_COLORES.map((c) => (
          <span key={c} className="flex items-center gap-1" title={INFO_COLOR[c].etiqueta}>
            <span className={`h-2 w-2 rounded-full ${INFO_COLOR[c].punto}`} />
            {resumen.porColor[c]} {INFO_COLOR[c].corta}
          </span>
        ))}
      <span className="ml-1 rounded-full border border-[var(--oc-border-active)] bg-[var(--oc-surface)] px-3 py-1 text-[11px] font-extrabold text-[var(--oc-text)]">
        {resumen.porcentaje}% asistencia
      </span>
    </div>
  );
}

/** Desglose POR PARCIAL (derivado del ciclo, resuelto en servidor). */
export function BloqueDesgloseParciales({
  resumenPorParcial,
  conflictos,
  diasSinParcial,
  titulo,
}: {
  resumenPorParcial: ResumenPorParcial[];
  conflictos: DatosDibujoAsistencia["conflictos"];
  diasSinParcial: string[];
  titulo: string;
}) {
  if (resumenPorParcial.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5 rounded-3xl border border-[var(--oc-border)] bg-[var(--oc-input)] p-3 text-[10px] font-bold text-[var(--oc-text)]">
      {titulo !== "" && (
        <p className="text-center text-[10px] font-extrabold uppercase tracking-wide text-[var(--oc-muted)]">
          {titulo}
        </p>
      )}
      {resumenPorParcial.map((r) => (
        <div
          key={r.parcial.id}
          className="flex flex-wrap items-center justify-between gap-2"
        >
          <span className="text-[10px] font-extrabold uppercase tracking-wide text-[var(--oc-text)]">
            {r.parcial.nombre} · {r.parcial.fecha_inicio} a {r.parcial.fecha_fin}
          </span>
          <span className="flex flex-wrap items-center gap-2">
            {ORDEN_COLORES.map((c) => (
              <span key={c} className="flex items-center gap-1" title={INFO_COLOR[c].etiqueta}>
                <span className={`h-2 w-2 rounded-full ${INFO_COLOR[c].punto}`} />
                {r.diasPorColor[c]}
              </span>
            ))}
            <span className="rounded-full border border-[var(--oc-border-active)] bg-[var(--oc-surface)] px-2 py-0.5 text-[10px] font-extrabold text-[var(--oc-text)]">
              {r.porcentaje}%
            </span>
          </span>
        </div>
      ))}
      {conflictos.length > 0 && (
        <p className="text-[10px] font-semibold text-[var(--oc-alert-text)]" role="alert">
          {conflictos.length} día(s) caen en parciales solapados y no se cuentan
          en ningún resumen.
        </p>
      )}
      {diasSinParcial.length > 0 && (
        <p className="text-[10px] font-semibold text-[var(--oc-alert-text)]">
          {diasSinParcial.length} día(s) no pertenecen a ningún parcial activo y
          no se asignan a un parcial.
        </p>
      )}
    </div>
  );
}

/** La leyenda de los cinco colores, con los rótulos de hoy (viven aquí). */
export function BloqueLeyendaColores() {
  return (
    <div className="flex flex-wrap items-center justify-center gap-3 rounded-full border border-[var(--oc-border)] bg-[var(--oc-input)] px-3 py-2 text-[10px] font-bold text-[var(--oc-muted)]">
      {ORDEN_COLORES.map((c) => (
        <span key={c} className="flex items-center gap-1">
          <span className={`h-2 w-2 rounded-full ${INFO_COLOR[c].punto}`} />
          {INFO_COLOR[c].etiqueta}
        </span>
      ))}
    </div>
  );
}

/** El calendario mensual: las celdas las da el padre (useMemo); los clics
 *  regresan por callbacks. */
export function BloqueCalendarioMensual({
  datos,
}: {
  datos: Pick<
    DatosDibujoAsistencia,
    "mesVisible" | "celdasMes" | "diasPorFecha" | "seleccionado" | "hoyISO" | "onSeleccionarFecha" | "cambiarMes"
  >;
}) {
  return (
    <div className="rounded-3xl border border-[var(--oc-border)] bg-[var(--oc-input)] p-3">
      <div className="mb-2 flex items-center justify-between">
        <PildoraMes onClick={() => datos.cambiarMes(-1)}>‹</PildoraMes>
        <p className="text-sm font-extrabold uppercase tracking-wide text-[var(--oc-text)]">
          {NOMBRES_MESES[datos.mesVisible.getMonth()]} {datos.mesVisible.getFullYear()}
        </p>
        <PildoraMes onClick={() => datos.cambiarMes(1)}>›</PildoraMes>
      </div>

      <div className="grid grid-cols-7 gap-1">
        {NOMBRES_DIAS.map((d, i) => (
          <div
            key={i}
            className="pb-1 text-center text-[10px] font-extrabold uppercase tracking-wide text-[var(--oc-muted)]"
          >
            {d}
          </div>
        ))}
        {datos.celdasMes.map((fecha, i) => {
          if (!fecha) return <div key={`v-${i}`} />;
          const dia = datos.diasPorFecha.get(fecha);
          const color: ColorDia = dia?.color ?? "sin_clase";
          const info = INFO_COLOR[color];
          const esSeleccionado = datos.seleccionado === fecha;
          const esHoy = fecha === datos.hoyISO;
          return (
            <button
              key={fecha}
              type="button"
              onClick={() => datos.onSeleccionarFecha(fecha)}
              className={`flex min-h-[3rem] flex-col items-center justify-center rounded-xl border p-1 text-xs font-bold transition hover:brightness-105 sm:min-h-[3.5rem] ${info.clase} ${
                esSeleccionado ? "ring-2 ring-[var(--oc-border-active)]" : ""
              } ${esHoy ? "outline outline-2 outline-[var(--oc-border-active)]" : ""}`}
              title={info.etiqueta}
            >
              <span>{Number(fecha.slice(8))}</span>
              <span className={`h-1.5 w-1.5 rounded-full ${info.punto}`} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** El detalle del día elegido. Las secciones de justificar y anular llegan
 *  como `extras` (el estado y las actions viven en el padre). */
export function BloqueDetalleDia({
  dia,
  fecha,
  extras,
}: {
  dia: DiaEstadoAsistencia;
  fecha: string;
  extras?: ReactNode;
}) {
  return (
    <div className="rounded-3xl border border-[var(--oc-border-active)] bg-[var(--oc-input)] p-4">
      <p className="mb-2 text-center text-[10px] font-extrabold uppercase tracking-wide text-[var(--oc-muted)]">
        {fecha} · {INFO_COLOR[dia.color].etiqueta}
      </p>
      {dia.materias.length > 0 ? (
        <div className="flex flex-col gap-2 text-xs font-semibold text-[var(--oc-text)]">
          <p className="text-center font-extrabold">
            Hubo {dia.materias.reduce((s, m) => s + m.clases, 0)} clases ·
            asistió a {dia.materias.reduce((s, m) => s + (m.asistidas ?? 0), 0)}
          </p>
          <ul className="flex flex-col gap-1">
            {dia.materias.map((m, i) => (
              <li key={`${m.grupoMateriaId ?? "null"}-${i}`} className="text-center">
                {lineaMateria(m)}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-1 text-xs font-semibold text-[var(--oc-text)]">
          <p>Clases esperadas: {dia.clasesEsperadas}</p>
          <p>
            Clases asistidas:{" "}
            {dia.clasesAsistidas === null ? "—" : dia.clasesAsistidas}
          </p>
        </div>
      )}
      {extras}
    </div>
  );
}

/** La función `dibujar` de la vista asistencia: un bloque → su JSX. */
export function dibujarBloqueAsistencia(
  bloque: Bloque,
  datos: DatosDibujoAsistencia,
): ReactNode {
  const o = bloque.opciones;
  switch (bloque.tipo) {
    case "resumen":
      return (
        <BloqueResumenAsistencia
          resumen={datos.resumen}
          mostrarConteos={o.mostrarConteos !== false}
        />
      );
    case "desglose_parciales":
      return (
        <BloqueDesgloseParciales
          resumenPorParcial={datos.resumenPorParcial}
          conflictos={datos.conflictos}
          diasSinParcial={datos.diasSinParcial}
          titulo={typeof o.titulo === "string" ? o.titulo : "Por parcial"}
        />
      );
    case "leyenda_colores":
      return <BloqueLeyendaColores />;
    case "calendario_mensual":
      return <BloqueCalendarioMensual datos={datos} />;
    case "detalle_dia": {
      const dia = datos.seleccionado ? datos.diasPorFecha.get(datos.seleccionado) : null;
      if (!dia) return null;
      return (
        <BloqueDetalleDia dia={dia} fecha={datos.seleccionado!} extras={datos.extrasDetalle} />
      );
    }
    default:
      // Los `{campo}` de los textos sueltos: lo que el resumen dice de sí.
      return (
        <BloquePanelSimple
          bloque={bloque}
          campos={datosDeCampos("asistencia", {
            nombreAlumno: datos.nombreAlumno,
            porcentaje: datos.resumen.porcentaje,
            asistencias: datos.resumen.porColor.verde,
            faltas: datos.resumen.porColor.rojo,
            pendientes: datos.resumen.porColor.pendiente,
          })}
        />
      );
  }
}
