"use client";

/**
 * barra-editor.tsx — la barra del editor de plantillas (PROMPT AG, decisión
 * 10): título, letrero de estado, errores de `validarPlantilla`, Deshacer y
 * Rehacer, y las escrituras (Guardar borrador, Publicar, Descartar,
 * Restablecer) que llegan al servidor por las actions de la Parte B. Las
 * confirmaciones las arma quien la monta (`index.tsx`); aquí solo botones.
 */
import type { ErrorPlantilla } from "@/lib/escolar/plantilla/plantilla-vista-puro";

export type PropsBarraEditor = {
  titulo: string;
  /** El letrero de estado: «Borrador guardado a las 10:42», «Cambios sin
   *  guardar», «Publicada por ‹nombre› el ‹fecha›»… */
  estado: string;
  cambios: boolean;
  errores: ErrorPlantilla[];
  /** Aviso de la última acción rechazada (el reductor o el servidor). */
  aviso: string | null;
  faltaSql: boolean;
  ocupado: boolean;
  puedeDeshacer: boolean;
  puedeRehacer: boolean;
  onDeshacer: () => void;
  onRehacer: () => void;
  onGuardar: () => void;
  onPublicar: () => void;
  onDescartar: () => void;
  onRestablecer: () => void;
  onCerrar: () => void;
};

const CLASE_BTN =
  "rounded-full border border-[var(--oc-border)] bg-[var(--oc-input)] px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wide text-[var(--oc-text)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50";
const CLASE_BTN_ACTIVA =
  "rounded-full border border-[var(--oc-border-active)] bg-[var(--oc-mint)] px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wide text-[var(--oc-mint-ink)] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50";

export function BarraEditor(p: PropsBarraEditor) {
  const hayErrores = p.errores.length > 0;
  return (
    <div className="flex flex-col gap-2 border-b border-[var(--oc-border)] bg-[var(--oc-surface)] px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-extrabold uppercase tracking-wide text-[var(--oc-text)]">
          {p.titulo}
        </p>
        <span
          className={`rounded-full border px-3 py-1 text-[10px] font-bold ${
            p.faltaSql
              ? "border-[var(--oc-alert)]/60 bg-[var(--oc-alert)]/15 text-[var(--oc-alert-text)]"
              : hayErrores
                ? "border-[var(--oc-alert)]/60 bg-[var(--oc-alert)]/15 text-[var(--oc-alert-text)]"
                : p.cambios
                  ? "border-[var(--oc-warn)]/60 bg-[var(--oc-warn)]/15 text-[var(--oc-warn-text)]"
                  : "border-[var(--oc-border)] bg-[var(--oc-input)] text-[var(--oc-muted)]"
          }`}
        >
          {p.faltaSql
            ? "Falta aplicar el SQL de plantillas en Supabase"
            : hayErrores
              ? `La plantilla tiene ${p.errores.length} error(es)`
              : p.estado}
        </span>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={CLASE_BTN}
            onClick={p.onDeshacer}
            disabled={!p.puedeDeshacer || p.ocupado}
            title="Deshacer (Ctrl+Z)"
          >
            Deshacer
          </button>
          <button
            type="button"
            className={CLASE_BTN}
            onClick={p.onRehacer}
            disabled={!p.puedeRehacer || p.ocupado}
            title="Rehacer (Ctrl+Y)"
          >
            Rehacer
          </button>
          <button
            type="button"
            className={CLASE_BTN_ACTIVA}
            onClick={p.onGuardar}
            disabled={p.ocupado || hayErrores || !p.cambios}
            title={hayErrores ? "Corrige los errores para guardar" : "Guardar borrador"}
          >
            Guardar borrador
          </button>
          <button
            type="button"
            className={CLASE_BTN_ACTIVA}
            onClick={p.onPublicar}
            disabled={p.ocupado || hayErrores}
            title={hayErrores ? "Corrige los errores para publicar" : "Publicar"}
          >
            Publicar
          </button>
          <button
            type="button"
            className={CLASE_BTN}
            onClick={p.onDescartar}
            disabled={p.ocupado}
          >
            Descartar borrador
          </button>
          <button
            type="button"
            className={CLASE_BTN}
            onClick={p.onRestablecer}
            disabled={p.ocupado}
          >
            Restablecer
          </button>
          <button type="button" className={CLASE_BTN} onClick={p.onCerrar}>
            Cerrar
          </button>
        </div>
      </div>

      {p.aviso && (
        <p className="text-xs font-semibold text-[var(--oc-alert-text)]" role="alert">
          {p.aviso}
        </p>
      )}
      {hayErrores && (
        <ul className="flex flex-col gap-0.5" role="alert">
          {p.errores.slice(0, 4).map((e, i) => (
            <li key={`${e.bloqueId ?? "general"}-${i}`} className="text-[11px] font-semibold text-[var(--oc-alert-text)]">
              {e.bloqueId ? `«${e.bloqueId}»: ` : ""}
              {e.mensaje}
            </li>
          ))}
          {p.errores.length > 4 && (
            <li className="text-[11px] font-semibold text-[var(--oc-muted)]">
              …y {p.errores.length - 4} más en la lista de bloques.
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
