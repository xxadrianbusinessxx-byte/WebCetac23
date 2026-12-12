"use client";

/**
 * render-hoja.tsx — el renderizador de HOJA de las plantillas de vista
 * (PROMPT AG, decisión 14). El papel es carta horizontal en blanco y negro;
 * cada bloque se dibuja en su caja (`x`, `y`, `ancho`, `alto`, en % de la
 * hoja), en el orden de lectura y con la capa que pida. Las tablas ajustan su
 * letra con `tamanoQueCabe` (decisión 11): nunca desbordan su caja.
 *
 * El envoltorio con `[container-type:inline-size]` lo pone quien monta la hoja
 * (como `BoletaAlumnoPanel`): las medidas en `cqw` lo necesitan.
 */
import type { CSSProperties } from "react";
import {
  datosDeCampos,
  estiloDeBloque,
  ordenDeLectura,
  tamanoQueCabe,
  type PlantillaVista,
  type TamanoTexto,
} from "@/lib/escolar/plantilla/plantilla-vista-puro";
import { dibujarBloqueDocumento } from "./bloques-documento";

/** Los tamaños de texto de la hoja, en cqw (el mismo valor que usa el puro). */
const TAMANO_CQW: Record<TamanoTexto, number> = {
  xs: 0.9,
  sm: 1.15,
  md: 1.3,
  lg: 1.6,
  xl: 2,
  "2xl": 2.6,
};

/** El papel: carta horizontal, en blanco y negro, como un documento. */
const HOJA_CSS: CSSProperties = {
  position: "relative",
  aspectRatio: "11 / 8.5",
  background: "#fff",
  color: "#111",
  fontFamily: "Arial, Helvetica, sans-serif",
  boxSizing: "border-box",
  overflow: "hidden",
};

const ES_TABLA = new Set(["tabla_materias", "tabla_registro", "tabla_socioemocional"]);

/**
 * La hoja dibujada por una plantilla. `datos` es la respuesta de la vista
 * (`BoletaArmada`, `RegistroArmado` o los datos de ejemplo del editor); los
 * `{campo}` de los textos salen de ahí con `datosDeCampos`.
 */
export function HojaConPlantilla({
  plantilla,
  datos,
  modoEdicion = false,
}: {
  plantilla: PlantillaVista;
  datos: unknown;
  /** En el editor: resalta la caja de cada bloque, sin interacción. */
  modoEdicion?: boolean;
}) {
  const campos = datosDeCampos(plantilla.vista, datos);
  const datosObjeto =
    datos !== null && typeof datos === "object" ? (datos as Record<string, unknown>) : {};
  return (
    <div style={HOJA_CSS}>
      {ordenDeLectura(plantilla.bloques).map((bloque) => {
        const estilo = estiloDeBloque(bloque.estilo, "hoja");
        const caja = bloque.caja;
        const posicion: CSSProperties = caja
          ? {
              position: "absolute",
              left: `${caja.x}%`,
              top: `${caja.y}%`,
              width: `${caja.ancho}%`,
              height: `${caja.alto}%`,
              zIndex: bloque.capa ?? 0,
            }
          : { position: "relative" };
        if (modoEdicion) posicion.outline = "1px dashed #b3b3b3";
        // Las tablas conservan el tamaño pedido solo si cabe en su caja
        // (decisión 11): si no, baja hasta el piso de 0.8 cqw.
        let tamanoCqw = TAMANO_CQW[bloque.estilo?.tamano ?? "md"];
        if (caja && ES_TABLA.has(bloque.tipo)) {
          const filas =
            bloque.tipo === "tabla_materias"
              ? (Array.isArray(datosObjeto.filas) ? datosObjeto.filas.length : 0) + 3
              : bloque.tipo === "tabla_registro"
                ? (Array.isArray(datosObjeto.filas) ? datosObjeto.filas.length : 0) + 2
                : (Array.isArray(datosObjeto.socioemocional) ? datosObjeto.socioemocional.length : 0);
          tamanoCqw = tamanoQueCabe({ altoCaja: caja.alto, filas, tamanoPedido: tamanoCqw });
        }
        return (
          <div
            key={bloque.id}
            data-bloque-id={bloque.id}
            style={{
              ...posicion,
              ...estilo,
              boxSizing: "border-box",
              overflow: "hidden",
              ...(!caja ? { width: "100%" } : {}),
            }}
          >
            {dibujarBloqueDocumento({ bloque, datos: datosObjeto, campos, tamanoCqw })}
          </div>
        );
      })}
    </div>
  );
}
