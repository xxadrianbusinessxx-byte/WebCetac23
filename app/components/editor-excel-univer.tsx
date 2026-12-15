"use client";

/**
 * editor-excel-univer.tsx — PROMPT AI (2026-12-15). La hoja de cálculo (Univer)
 * dentro de la web. Este archivo es el ÚNICO que importa Univer y su CSS, y solo
 * se carga con `next/dynamic` cuando alguien abre el editor: el resto del sitio
 * no descarga nada de esto.
 *
 * Recibe el libro ya convertido por el servidor (`LibroU`) y entrega, al
 * guardar, el libro editado en gzip (las fórmulas compartidas ya escritas en
 * cada celda, para que el servidor no tenga que resolverlas).
 */
import { useEffect, useRef } from "react";
import { UniverSheetsCorePreset } from "@univerjs/preset-sheets-core";
import esES from "@univerjs/preset-sheets-core/locales/es-ES";
import { createUniver, LocaleType, mergeLocales } from "@univerjs/presets";
import "@univerjs/preset-sheets-core/lib/index.css";
import type { LibroU } from "@/lib/escolar/excel-vista/libro-univer-puro";

export type ApiLienzo = {
  /** El libro editado, como gzip de su JSON. */
  exportar: () => Promise<Blob>;
  /** ¿Cambió algo desde que se abrió (o desde el último guardado)? */
  hayCambios: () => boolean;
  /** Tras guardar bien: lo de ahora pasa a ser «sin cambios». */
  marcarGuardado: () => void;
};

/** Mismas cotas que el servidor (`LIMITES_EXCEL`): no se lee más allá. */
const MAX_FILAS = 300;
const MAX_COLUMNAS = 80;

type Snapshot = {
  sheetOrder: string[];
  sheets: Record<string, { cellData?: Record<string, Record<string, Record<string, unknown>>> }>;
};

export default function LienzoUniver({ libro, onApi }: { libro: LibroU; onApi: (api: ApiLienzo) => void }) {
  const contenedor = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = contenedor.current;
    if (!el) return;
    // Cada montaje en su propio nodo: Univer monta su propia raíz de React y no
    // se puede desmontar mientras React renderiza (ver la limpieza).
    const nodo = document.createElement("div");
    nodo.style.width = "100%";
    nodo.style.height = "100%";
    el.appendChild(nodo);
    const { univer, univerAPI } = createUniver({
      locale: LocaleType.ES_ES,
      locales: { [LocaleType.ES_ES]: mergeLocales(esES) },
      presets: [UniverSheetsCorePreset({ container: nodo })],
    });
    const wb = univerAPI.createWorkbook(JSON.parse(JSON.stringify(libro)));

    /** El libro de ahora, con cada fórmula escrita en su celda. */
    const instantanea = (): Snapshot => {
      const snap = wb.save() as unknown as Snapshot;
      for (const hoja of wb.getSheets()) {
        const datos = snap.sheets[hoja.getSheetId()];
        if (!datos) continue;
        const filas = Math.min(hoja.getMaxRows(), MAX_FILAS);
        const cols = Math.min(hoja.getMaxColumns(), MAX_COLUMNAS);
        const formulas = hoja.getRange(0, 0, filas, cols).getFormulas();
        const celdas = (datos.cellData ??= {});
        formulas.forEach((fila, f) =>
          fila.forEach((formula, c) => {
            if (!formula) return;
            const celda = ((celdas[f] ??= {})[c] ??= {});
            celda.f = formula;
            delete celda.si;
          }),
        );
      }
      return snap;
    };

    let referencia = JSON.stringify(wb.save());
    onApi({
      exportar: async () => {
        const json = JSON.stringify(instantanea());
        const flujo = new Blob([json]).stream().pipeThrough(new CompressionStream("gzip"));
        return new Response(flujo).blob();
      },
      hayCambios: () => JSON.stringify(wb.save()) !== referencia,
      marcarGuardado: () => {
        referencia = JSON.stringify(wb.save());
      },
    });

    return () => {
      // Fuera del render en curso: desmontar en el mismo tick choca con React.
      setTimeout(() => {
        univer.dispose();
        nodo.remove();
      }, 0);
    };
    // El libro se monta UNA vez; reabrir el editor crea otro componente.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={contenedor} className="h-full w-full" />;
}
