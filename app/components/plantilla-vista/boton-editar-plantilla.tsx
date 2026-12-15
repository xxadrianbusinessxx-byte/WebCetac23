"use client";

/**
 * boton-editar-plantilla.tsx — el botón «Editar plantilla» (PROMPT AG, Parte D,
 * decisiones 9 y 10). El editor NO viaja en el bundle de quien solo mira: se
 * carga con `import()` dinámico al pulsarlo, y solo si la pantalla mide al
 * menos 1024 px de ancho.
 *
 * La vista previa usa los MISMOS datos que la vista estaba mostrando: en la
 * hoja, `datos` (la boleta o el registro armados); en el panel,
 * `dibujarVistaPrevia`, la misma función con la que la vista dibuja sus
 * bloques. Sin ninguno de los dos, el editor usa los datos de ejemplo.
 */
import { createElement, useState, type ComponentType, type ReactNode } from "react";
import type { Alcance, Bloque, Vista } from "@/lib/escolar/plantilla/plantilla-vista-puro";
import type { PropsEditorPlantilla } from "@/app/components/plantilla-vista-editor";

const AVISO_PANTALLA = "El editor de plantillas se usa en una computadora.";

export function BotonEditarPlantilla({
  vista,
  alcance,
  grupoMateriaId = null,
  etiquetaMateria = null,
  elegirAlcance = false,
  datos,
  dibujarVistaPrevia,
  etiquetaBoton = "Editar plantilla",
  alCerrar,
}: {
  vista: Vista;
  alcance: Alcance;
  grupoMateriaId?: string | null;
  etiquetaMateria?: string | null;
  /** Calificaciones vista por directivo o Administración: el editor ofrece
   *  «Toda la escuela» o «Solo esta materia» (decisión 9). */
  elegirAlcance?: boolean;
  datos?: unknown;
  dibujarVistaPrevia?: (bloque: Bloque) => ReactNode;
  etiquetaBoton?: string;
  /** Al cerrar el editor (p. ej. refrescar la lista del panel del profesor). */
  alCerrar?: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [editor, setEditor] = useState<ComponentType<PropsEditorPlantilla> | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const abrir = () => {
    if (window.innerWidth < 1024) {
      setAviso(AVISO_PANTALLA);
      return;
    }
    setAviso(null);
    setAbierto(true);
    import("@/app/components/plantilla-vista-editor")
      .then((mod) => setEditor(() => mod.default))
      .catch(() => {
        setAbierto(false);
        setAviso("No se pudo abrir el editor. Recarga la página e inténtalo de nuevo.");
      });
  };

  const cerrar = () => {
    setAbierto(false);
    setEditor(null);
    alCerrar?.();
  };

  return (
    <>
      <div className="flex flex-col items-end gap-1">
        <button
          type="button"
          onClick={abrir}
          className="rounded-lg border border-[var(--oc-border)] bg-[var(--oc-input)] px-3 py-1.5 text-[11px] font-extrabold text-[var(--oc-text)] hover:bg-[var(--oc-hover)]"
        >
          {etiquetaBoton}
        </button>
        {aviso && (
          <p role="alert" className="text-[11px] font-semibold text-[var(--oc-alert-text)]">
            {aviso}
          </p>
        )}
      </div>
      {abierto &&
        (editor ? (
          createElement(editor, {
            vista,
            alcanceInicial: alcance,
            grupoMateriaId,
            etiquetaMateria,
            elegirAlcance,
            datos,
            dibujarVistaPrevia,
            onCerrar: cerrar,
          })
        ) : (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
            role="dialog"
            aria-modal="true"
            aria-label="Abriendo el editor"
          >
            <p className="text-sm font-semibold text-white">Abriendo el editor…</p>
          </div>
        ))}
    </>
  );
}
