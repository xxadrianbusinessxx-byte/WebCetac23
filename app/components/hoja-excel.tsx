"use client";

/**
 * hoja-excel.tsx — PROMPT AH (2026-12-15). Dibuja el RECORTE de un Excel que ya
 * hizo el servidor: el encabezado de la hoja y la fila de UN alumno, con su
 * formato. Aquí no se decide nada: las celdas combinadas llegan como
 * `colSpan`/`rowSpan` y el estilo sale SOLO de `estiloDeCelda` (lista cerrada).
 * El texto se dibuja como texto de React, nunca como HTML.
 *
 * Con más columnas que pantalla se desplaza dentro de `VisorConZoom`, como la
 * boleta. Colores de papel (blanco y negro por omisión), no del tema: es la hoja.
 */
import type { CSSProperties } from "react";
import { VisorConZoom } from "@/app/components/ui/visor-con-zoom";
import { estiloDeCelda, type RecorteAlumno } from "@/lib/escolar/excel-vista/hoja-excel-puro";

const ANCHO_COLUMNA = 64;
const PAPEL: CSSProperties = {
  background: "#fff",
  color: "#111",
  fontFamily: "Calibri, Arial, Helvetica, sans-serif",
  fontSize: "11pt",
  borderCollapse: "collapse",
  tableLayout: "fixed",
};
const CELDA: CSSProperties = {
  padding: "2px 4px",
  overflow: "hidden",
  textOverflow: "ellipsis",
  verticalAlign: "bottom",
  border: "1px solid #e5e7eb",
};

export function HojaExcel({ recorte, etiqueta }: { recorte: RecorteAlumno; etiqueta: string }) {
  const anchos = recorte.anchos.map((a) => a ?? ANCHO_COLUMNA);
  const total = anchos.reduce((s, a) => s + a, 0);
  return (
    <VisorConZoom etiqueta={etiqueta} anchoMaximo={Math.max(320, total)}>
      <div style={{ overflowX: "auto", background: "#fff", borderRadius: 8 }}>
        <table style={{ ...PAPEL, width: total }} aria-label={`${etiqueta} (hoja ${recorte.hoja})`}>
          <colgroup>
            {anchos.map((a, i) => (
              <col key={i} style={{ width: a }} />
            ))}
          </colgroup>
          <tbody>
            {recorte.filas.map((fila, f) => (
              <tr key={f} style={fila.alto ? { height: fila.alto } : undefined}>
                {fila.celdas.map((celda, c) =>
                  celda === null ? null : (
                    <td
                      key={c}
                      colSpan={celda.colSpan}
                      rowSpan={celda.rowSpan}
                      style={{ ...CELDA, ...estiloDeCelda(celda.estilo) }}
                    >
                      {celda.texto}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </VisorConZoom>
  );
}
