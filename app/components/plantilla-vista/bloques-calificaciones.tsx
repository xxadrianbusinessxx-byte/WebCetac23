"use client";

/**
 * bloques-calificaciones.tsx — los bloques con DATOS de la vista
 * «calificaciones» (PROMPT AG, decisión 14). Reproducen lo que hoy dibuja la
 * pieza `materias-calificacion` de `contenido-alumno-oceano.tsx`: Actividades,
 * Evaluaciones, Resultado, el Promedio calculado y el aviso cuando no hay
 * notas. `dibujarBloqueCalificaciones` es la función `dibujar` que
 * `PanelConPlantilla` le pide: un bloque por vez, siempre con los datos de
 * ESTA materia; el bloque que no es de datos cae a los simples del panel.
 */
import type { ReactNode } from "react";
import {
  datosDeCampos,
  interpolar,
  type Bloque,
} from "@/lib/escolar/plantilla/plantilla-vista-puro";
import { BloquePanelSimple } from "./render-panel";

/** Una fila de notas: rótulo y valor (lo que hoy dibuja `listaNotas`). */
export type ItemNota = { clave: string | null; valor: number | null };

/** Los datos de la pieza, ya resueltos: las listas y los campos de `{campo}`. */
export type DatosCalificacionesPieza = {
  materia: string;
  grado: string;
  grupo: string;
  promedio: number | null;
  final: number | null;
  promedioActividades: number | null;
  actividades: ItemNota[];
  parciales: ItemNota[];
  resultado: ItemNota[];
  /** Si hay cualquier nota: el aviso solo se muestra cuando NO las hay. */
  hayNotas: boolean;
};

const TEXTO_VACIO = "—";

/** Las tres presentaciones de un grupo de notas. */
function GrupoNotas({
  titulo,
  items,
  presentacion,
}: {
  titulo: string;
  items: ItemNota[];
  presentacion: string;
}) {
  if (items.length === 0) return null;
  if (presentacion === "tabla") {
    return (
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr>
            <th className="border border-[var(--oc-border)] bg-[var(--oc-input)] px-2 py-1.5 text-left text-[10px] font-extrabold uppercase tracking-wide text-[var(--oc-muted)]">
              {titulo}
            </th>
            <th className="border border-[var(--oc-border)] bg-[var(--oc-input)] px-2 py-1.5 text-center text-[10px] font-extrabold uppercase tracking-wide text-[var(--oc-muted)]">
              Nota
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((it, i) => (
            <tr key={`${it.clave ?? "sin-clave"}-${i}`}>
              <td className="border border-[var(--oc-border)] px-2 py-1.5 font-bold text-[var(--oc-text)]">
                {it.clave ?? TEXTO_VACIO}
              </td>
              <td className="border border-[var(--oc-border)] px-2 py-1.5 text-center font-extrabold text-[var(--oc-text)]">
                {it.valor ?? TEXTO_VACIO}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  if (presentacion === "lista") {
    return (
      <div>
        <p className="mb-1 text-[10px] font-extrabold uppercase tracking-widest text-[var(--oc-muted)]">
          {titulo}
        </p>
        <ul className="flex flex-col divide-y divide-[var(--oc-border)]">
          {items.map((it, i) => (
            <li
              key={`${it.clave ?? "sin-clave"}-${i}`}
              className="flex items-center justify-between gap-3 py-1.5"
            >
              <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--oc-muted)]">
                {it.clave ?? TEXTO_VACIO}
              </span>
              <span className="text-sm font-extrabold text-[var(--oc-text)]">
                {it.valor ?? TEXTO_VACIO}
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  // «tarjetas»: lo que se ve hoy (PROMPT S).
  return (
    <div className="rounded-3xl border border-[var(--oc-border)] bg-[var(--oc-input)] p-3 sm:p-4">
      <p className="mb-2 text-center text-[10px] font-extrabold uppercase tracking-widest text-[var(--oc-muted)]">
        {titulo}
      </p>
      <ul className="flex flex-col gap-1.5">
        {items.map((it, i) => (
          <li
            key={`${it.clave ?? "sin-clave"}-${i}`}
            className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--oc-border)] bg-[var(--oc-surface)] px-3 py-2"
          >
            <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--oc-muted)]">
              {it.clave ?? TEXTO_VACIO}
            </span>
            <span className="text-sm font-extrabold text-[var(--oc-text)]">
              {it.valor ?? TEXTO_VACIO}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** El Promedio calculado, tal cual hoy: la caja grande con borde de acento.
 *  `nota` es un pie de texto opcional con `{campo}`. */
function PromedioCalculado({
  titulo,
  nota,
  campos,
  valor,
}: {
  titulo: string;
  nota: string;
  campos: Record<string, string>;
  valor: number | null;
}) {
  if (valor == null) return null;
  const pie = nota === "" ? null : interpolar(nota, campos);
  return (
    <div className="rounded-3xl border border-[var(--oc-border-active)] bg-[var(--oc-input)] p-3 sm:p-4">
      <p className="mb-1 text-center text-[10px] font-extrabold uppercase tracking-widest text-[var(--oc-muted)]">
        {titulo === "" ? "Promedio calculado" : titulo}
      </p>
      <p className="text-center text-2xl font-extrabold text-[var(--oc-text)]">{valor}</p>
      {pie && (
        <p className="mt-1 text-center text-[10px] font-semibold text-[var(--oc-muted)]">{pie}</p>
      )}
    </div>
  );
}

/**
 * La función `dibujar` de la vista calificaciones: un bloque → su JSX, con los
 * datos de la pieza. El aviso sin notas NO se dibuja cuando ya hay notas.
 */
export function dibujarBloqueCalificaciones(
  bloque: Bloque,
  datos: DatosCalificacionesPieza,
): ReactNode {
  const o = bloque.opciones;
  switch (bloque.tipo) {
    case "actividades":
      return (
        <GrupoNotas
          titulo={typeof o.titulo === "string" ? o.titulo : "Actividades"}
          items={datos.actividades}
          presentacion={typeof o.presentacion === "string" ? o.presentacion : "tarjetas"}
        />
      );
    case "evaluaciones":
      return (
        <GrupoNotas
          titulo={typeof o.titulo === "string" ? o.titulo : "Evaluaciones"}
          items={datos.parciales}
          presentacion={typeof o.presentacion === "string" ? o.presentacion : "tarjetas"}
        />
      );
    case "resultado": {
      const items = datos.resultado.filter((it) => {
        if (it.clave === "Promedio" && o.mostrarPromedio === false) return false;
        if (it.clave === "Final" && o.mostrarFinal === false) return false;
        return true;
      });
      return (
        <GrupoNotas
          titulo={typeof o.titulo === "string" ? o.titulo : "Resultado"}
          items={items}
          presentacion={typeof o.presentacion === "string" ? o.presentacion : "tarjetas"}
        />
      );
    }
    case "promedio_calculado":
      return (
        <PromedioCalculado
          titulo={typeof o.titulo === "string" ? o.titulo : "Promedio calculado"}
          nota={typeof o.nota === "string" ? o.nota : ""}
          campos={datosDeCampos("calificaciones", datos)}
          valor={datos.promedioActividades}
        />
      );
    case "aviso_sin_notas":
      if (datos.hayNotas) return null;
      return (
        <p className="w-full text-center text-sm font-semibold text-[var(--oc-muted)]">
          {typeof o.texto === "string" ? o.texto : "Tu profesor aún no ha subido calificaciones de esta materia."}
        </p>
      );
    default:
      return <BloquePanelSimple bloque={bloque} campos={datosDeCampos("calificaciones", datos)} />;
  }
}
