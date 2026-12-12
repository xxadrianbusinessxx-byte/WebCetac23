"use client";

/**
 * render-panel.tsx — el renderizador de PANEL de las plantillas de vista
 * (PROMPT AG, decisión 14). Rejilla de 12 columnas; cada bloque ocupa las
 * columnas de `bloque.columnas`, con el estilo de la lista cerrada traducido
 * a `var(--oc-*)` por `estiloDeBloque`. Los bloques con datos (calificaciones,
 * asistencia) los dibuja la función `dibujar` de cada vista; aquí solo viven
 * el envoltorio y los bloques simples (texto, imagen, línea, espacio).
 */
import type { ReactNode } from "react";
import { CARPETA_DECORACIONES_PUBLIC } from "@/lib/decoraciones/config";
import {
  estiloDeBloque,
  interpolar,
  ordenDeLectura,
  type Bloque,
  type PlantillaVista,
} from "@/lib/escolar/plantilla/plantilla-vista-puro";

/** El panel: rejilla de 12 columnas. El orden del arreglo es el de lectura. */
export function PanelConPlantilla({
  plantilla,
  dibujar,
}: {
  plantilla: PlantillaVista;
  dibujar: (bloque: Bloque) => ReactNode;
}) {
  return (
    <div className="grid grid-cols-12 gap-3">
      {ordenDeLectura(plantilla.bloques).map((bloque) => (
        <div
          key={bloque.id}
          data-bloque-id={bloque.id}
          className="min-w-0"
          style={{
            gridColumn: `span ${bloque.columnas ?? 12} / span ${bloque.columnas ?? 12}`,
            ...estiloDeBloque(bloque.estilo, "panel"),
          }}
        >
          {dibujar(bloque)}
        </div>
      ))}
    </div>
  );
}

/** Los bloques sin datos de la vista: texto con `{campo}`, imagen del catálogo
 *  de `decoraciones imagenes/`, línea horizontal y espacio. */
export function BloquePanelSimple({
  bloque,
  campos,
}: {
  bloque: Bloque;
  campos: Record<string, string>;
}) {
  const o = bloque.opciones;
  if (bloque.tipo === "texto") {
    return (
      <p className="text-sm font-semibold text-[var(--oc-text)]">
        {interpolar(typeof o.texto === "string" ? o.texto : "", campos)}
      </p>
    );
  }
  if (bloque.tipo === "imagen") {
    const archivo = typeof o.archivo === "string" ? o.archivo : "";
    if (!archivo) return null;
    const cubrir = o.ajuste === "cubrir";
    return (
      // eslint-disable-next-line @next/next/no-img-element -- como la constancia: una imagen diferida sale en blanco
      <img
        src={`${CARPETA_DECORACIONES_PUBLIC}/${archivo}`}
        alt=""
        loading="lazy"
        className={`mx-auto block max-h-40 ${cubrir ? "h-full w-full object-cover" : "w-full object-contain"}`}
      />
    );
  }
  if (bloque.tipo === "linea") {
    return <hr className="border-t border-[var(--oc-border)]" />;
  }
  return null;
}
