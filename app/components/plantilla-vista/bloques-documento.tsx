"use client";

/**
 * bloques-documento.tsx — los bloques de HOJA de las vistas «boleta» y
 * «registro» (PROMPT AG, decisión 14). Aquí vive lo que hoy está en
 * `boleta-vista.tsx`: el estilo de papel, la tabla de materias con promedio y
 * asistencia, la tabla del registro por parcial, la socioemocional y los
 * datos del alumno. El encabezado ya no es un componente: son bloques de la
 * plantilla predeterminada (imagen SEP + textos con `{campo}`).
 *
 * Medidas en `cqw` para que la hoja sea la misma a cualquier tamaño, `<img>`
 * y no next/image, colores de papel y no del tema.
 */
import type { ReactNode } from "react";
import { CARPETA_DECORACIONES_PUBLIC } from "@/lib/decoraciones/config";
import {
  interpolar,
  type Bloque,
} from "@/lib/escolar/plantilla/plantilla-vista-puro";

const BORDE = "0.12cqw solid #444";
const CELDA: React.CSSProperties = { border: BORDE, padding: "0.55cqw 1cqw" };

const TEXTO_VACIO = "—";

type Opciones = Record<string, unknown>;

const textoDe = (o: Opciones, clave: string, porDefecto: string): string =>
  typeof o[clave] === "string" && o[clave] !== "" ? (o[clave] as string) : porDefecto;

const banderaDe = (o: Opciones, clave: string, porDefecto: boolean): boolean =>
  typeof o[clave] === "boolean" ? (o[clave] as boolean) : porDefecto;

/** Bloque de texto con `{campo}`. */
function BloqueTextoHoja({ bloque, campos }: { bloque: Bloque; campos: Record<string, string> }) {
  const texto = typeof bloque.opciones.texto === "string" ? bloque.opciones.texto : "";
  return <div>{interpolar(texto, campos)}</div>;
}

/** Una de las cinco imágenes del catálogo, con su ajuste. */
function BloqueImagenHoja({ bloque }: { bloque: Bloque }) {
  const o = bloque.opciones;
  const archivo = typeof o.archivo === "string" ? o.archivo : "";
  if (!archivo) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- como la constancia: una imagen diferida sale en blanco
    <img
      src={`${CARPETA_DECORACIONES_PUBLIC}/${archivo}`}
      alt=""
      loading="eager"
      decoding="sync"
      style={{
        width: "100%",
        height: "100%",
        objectFit: o.ajuste === "cubrir" ? "cover" : "contain",
      }}
    />
  );
}

/** Los datos del alumno: campos y rótulos son opciones de la plantilla. */
function BloqueDatosAlumno({
  bloque,
  campos,
}: {
  bloque: Bloque;
  campos: Record<string, string>;
}) {
  const o = bloque.opciones;
  const camposLista = Array.isArray(o.campos)
    ? (o.campos as string[])
    : ["nombre", "numeroControl", "curp", "gradoGrupo", "carrera"];
  const rotulos =
    o.rotulos && typeof o.rotulos === "object"
      ? (o.rotulos as Record<string, string>)
      : {};
  const enDosColumnas = o.columnas !== 1;
  const columna = camposLista.length > 1 && enDosColumnas ? "1.4fr 1fr" : "1fr";
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: columna,
        gap: "0.7cqw 3cqw",
        fontSize: "1.3cqw",
        borderTop: BORDE,
        borderBottom: BORDE,
        padding: "1.2cqw 0",
        height: "100%",
        alignContent: "start",
        boxSizing: "border-box",
      }}
    >
      {camposLista.map((campo, i) => {
        const esUltimo = i === camposLista.length - 1;
        const abarca =
          enDosColumnas && camposLista.length % 2 === 1 && esUltimo
            ? { gridColumn: "1 / -1" }
            : {};
        return (
          <div key={campo} style={{ display: "flex", gap: "0.8cqw", alignItems: "baseline", ...abarca }}>
            <span style={{ fontWeight: 700, whiteSpace: "nowrap" }}>
              {rotulos[campo] ?? campo}:
            </span>
            <span>{campos[campo] ?? ""}</span>
          </div>
        );
      })}
    </div>
  );
}

/** La tabla de la boleta: materia, calificación, promedio y asistencia. */
function BloqueTablaMaterias({
  bloque,
  datos,
  campos,
  tamanoCqw,
}: {
  bloque: Bloque;
  datos: Record<string, unknown>;
  campos: Record<string, string>;
  tamanoCqw: number;
}) {
  const o = bloque.opciones;
  const celda = CELDA;
  const filas = Array.isArray(datos.filas) ? (datos.filas as Record<string, unknown>[]) : [];
  const mostrarPromedio = banderaDe(o, "mostrarPromedio", true);
  const mostrarAsistencia = banderaDe(o, "mostrarAsistencia", true);
  // La tabla nunca desborda su caja: `HojaConPlantilla` ya ajustó el tamaño
  // con `tamanoQueCabe` (decisión 11) y aquí llega el que cabe.
  return (
    <table
      style={{
        width: "100%",
        height: "100%",
        borderCollapse: "collapse",
        fontSize: `${tamanoCqw}cqw`,
        boxSizing: "border-box",
      }}
    >
      <thead>
        <tr style={{ background: "#e6e6e6" }}>
          <th style={{ ...celda, textAlign: "left" }}>{textoDe(o, "rotuloMateria", "Materia")}</th>
          <th style={{ ...celda, width: "26%", textAlign: "center" }}>
            {textoDe(o, "rotuloCalificacion", "Calificación")}
          </th>
        </tr>
      </thead>
      <tbody>
        {filas.length === 0 ? (
          <tr>
            <td style={{ ...celda, textAlign: "center", fontStyle: "italic" }} colSpan={2}>
              {textoDe(o, "textoSinMaterias", "El grupo no tiene materias activas.")}
            </td>
          </tr>
        ) : (
          filas.map((f, i) => (
            <tr key={`${i}-${String(f.materia ?? "")}`}>
              <td style={celda}>{String(f.materia ?? TEXTO_VACIO)}</td>
              <td
                style={{
                  ...celda,
                  textAlign: "center",
                  fontStyle: f.estado === "calificada" ? "normal" : "italic",
                }}
              >
                {String(f.calificacion ?? "")}
              </td>
            </tr>
          ))
        )}
      </tbody>
      <tfoot>
        {mostrarPromedio && (
          <tr style={{ background: "#f2f2f2", fontWeight: 700 }}>
            <td style={celda}>{textoDe(o, "rotuloPromedio", "Promedio general")}</td>
            <td style={{ ...celda, textAlign: "center" }}>{campos.promedioGeneral}</td>
          </tr>
        )}
        {mostrarAsistencia && (
          <tr style={{ background: "#f2f2f2", fontWeight: 700 }}>
            <td style={celda}>{textoDe(o, "rotuloAsistencia", "Asistencia del parcial")}</td>
            <td style={{ ...celda, textAlign: "center" }}>{campos.asistencia}</td>
          </tr>
        )}
      </tfoot>
    </table>
  );
}

/** La tabla del registro: una columna por parcial visible, más el promedio. */
function BloqueTablaRegistro({
  bloque,
  datos,
  campos,
  tamanoCqw,
}: {
  bloque: Bloque;
  datos: Record<string, unknown>;
  campos: Record<string, string>;
  tamanoCqw: number;
}) {
  const o = bloque.opciones;
  const celda = CELDA;
  const centro: React.CSSProperties = { ...celda, textAlign: "center" };
  const columnas = Array.isArray(datos.columnas) ? (datos.columnas as string[]) : [];
  const filas = Array.isArray(datos.filas) ? (datos.filas as Record<string, unknown>[]) : [];
  const mostrarPromedioGeneral = banderaDe(o, "mostrarPromedioGeneral", true);
  const span = columnas.length + 2;
  return (
    <table
      style={{
        width: "100%",
        height: "100%",
        borderCollapse: "collapse",
        fontSize: `${tamanoCqw}cqw`,
        boxSizing: "border-box",
      }}
    >
      <thead>
        <tr style={{ background: "#e6e6e6" }}>
          <th style={{ ...celda, textAlign: "left" }}>{textoDe(o, "rotuloMateria", "Materia")}</th>
          {columnas.map((c) => (
            <th key={c} style={{ ...centro, width: "11%" }}>
              {c}
            </th>
          ))}
          <th style={{ ...centro, width: "12%" }}>{textoDe(o, "rotuloPromedio", "Promedio")}</th>
        </tr>
      </thead>
      <tbody>
        {filas.length === 0 ? (
          <tr>
            <td style={{ ...centro, fontStyle: "italic" }} colSpan={span}>
              {textoDe(o, "textoSinNotas", "Todavía no hay calificaciones cargadas.")}
            </td>
          </tr>
        ) : (
          filas.map((f, i) => (
            <tr key={`${i}-${String(f.materia ?? "")}`}>
              <td style={celda}>{String(f.materia ?? TEXTO_VACIO)}</td>
              {(Array.isArray(f.celdas) ? (f.celdas as unknown[]) : []).map((v, j) => (
                <td key={j} style={centro}>
                  {String(v ?? "")}
                </td>
              ))}
              <td style={{ ...centro, fontWeight: 700 }}>{String(f.promedio ?? "")}</td>
            </tr>
          ))
        )}
      </tbody>
      {mostrarPromedioGeneral && (
        <tfoot>
          <tr style={{ background: "#f2f2f2", fontWeight: 700 }}>
            <td style={celda} colSpan={span - 1}>
              {textoDe(o, "rotuloPromedioGeneral", "Promedio general")}
            </td>
            <td style={centro}>{campos.promedioGeneral}</td>
          </tr>
        </tfoot>
      )}
    </table>
  );
}

/** La socioemocional, aparte y con la marca «(no promedia)». */
function BloqueTablaSocioemocional({
  bloque,
  datos,
  tamanoCqw,
}: {
  bloque: Bloque;
  datos: Record<string, unknown>;
  tamanoCqw: number;
}) {
  const o = bloque.opciones;
  const celda = CELDA;
  const centro: React.CSSProperties = { ...celda, textAlign: "center" };
  const columnas = Array.isArray(datos.columnas) ? (datos.columnas as string[]) : [];
  const filas = Array.isArray(datos.socioemocional)
    ? (datos.socioemocional as Record<string, unknown>[])
    : [];
  if (filas.length === 0) return null;
  const mostrarMarca = banderaDe(o, "mostrarMarca", true);
  return (
    <table
      style={{
        width: "100%",
        height: "100%",
        borderCollapse: "collapse",
        fontSize: `${tamanoCqw}cqw`,
        boxSizing: "border-box",
      }}
    >
      <tbody>
        {filas.map((m, i) => (
          <tr key={`${i}-${String(m.materia ?? "")}`}>
            <td style={celda}>
              {String(m.materia ?? "")}{" "}
              {mostrarMarca && <span style={{ fontStyle: "italic" }}>(no promedia)</span>}
            </td>
            {(Array.isArray(m.celdas) ? (m.celdas as unknown[]) : []).map((v, j) => (
              <td key={j} style={{ ...centro, width: "11%" }}>
                {mostrarMarca && (
                  <span style={{ fontSize: "0.9cqw", color: "#555" }}>{columnas[j]} </span>
                )}
                {String(v ?? "")}
              </td>
            ))}
            <td style={{ ...celda, width: "12%" }} />
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * La función `dibujar` de la HOJA: un bloque → su JSX, con los datos del
 * documento y el mapa de `{campo}` ya resuelto. `tamanoCqw` es el tamaño
 * pedido del estilo; para las tablas `HojaConPlantilla` lo ajusta con
 * `tamanoQueCabe` (decisión 11) y aquí llega el que cabe.
 */
export function dibujarBloqueDocumento(o: {
  bloque: Bloque;
  datos: Record<string, unknown>;
  campos: Record<string, string>;
  tamanoCqw: number;
}): ReactNode {
  const { bloque, datos, campos, tamanoCqw } = o;
  switch (bloque.tipo) {
    case "texto":
      return <BloqueTextoHoja bloque={bloque} campos={campos} />;
    case "imagen":
      return <BloqueImagenHoja bloque={bloque} />;
    case "linea":
      return <hr style={{ border: "none", borderTop: BORDE, margin: 0, width: "100%" }} />;
    case "datos_alumno":
      return <BloqueDatosAlumno bloque={bloque} campos={campos} />;
    case "tabla_materias":
      return <BloqueTablaMaterias bloque={bloque} datos={datos} campos={campos} tamanoCqw={tamanoCqw} />;
    case "tabla_registro":
      return <BloqueTablaRegistro bloque={bloque} datos={datos} campos={campos} tamanoCqw={tamanoCqw} />;
    case "tabla_socioemocional":
      return <BloqueTablaSocioemocional bloque={bloque} datos={datos} tamanoCqw={tamanoCqw} />;
    case "leyenda":
      // La leyenda no se edita (decisión 3): su texto lo pone la vista.
      return <div>{campos.leyenda}</div>;
    default:
      return null;
  }
}
