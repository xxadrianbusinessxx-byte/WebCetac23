"use client";

/**
 * lista-bloques.tsx — la lista del editor (decisión 10): seleccionar,
 * duplicar, borrar (deshabilitado en los OBLIGATORIOS, con la razón) y
 * «Añadir bloque» con el catálogo de la vista. Los errores de validación de
 * cada bloque se marcan junto a su nombre.
 */
import { useState } from "react";
import {
  BLOQUES_DE_VISTA,
  ordenDeLectura,
  razonDeObligatorio,
  type Bloque,
  type ErrorPlantilla,
  type Vista,
} from "@/lib/escolar/plantilla/plantilla-vista-puro";

export type PropsListaBloques = {
  vista: Vista;
  bloques: readonly Bloque[];
  seleccion: string | null;
  errores: ErrorPlantilla[];
  onSeleccionar: (id: string | null) => void;
  onDuplicar: (id: string) => void;
  onQuitar: (id: string) => void;
  onAnadir: (tipo: Bloque["tipo"]) => void;
};

export function ListaBloques(p: PropsListaBloques) {
  const [nuevo, setNuevo] = useState<string>(BLOQUES_DE_VISTA[p.vista][0]!);
  const idsConError = new Set(p.errores.filter((e) => e.bloqueId).map((e) => e.bloqueId!));
  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-y-auto">
      <p className="text-[10px] font-extrabold uppercase tracking-widest text-[var(--oc-muted)]">
        Bloques ({p.bloques.length})
      </p>
      <ul className="flex flex-col gap-1">
        {ordenDeLectura(p.bloques).map((b) => {
          const obligatorio = razonDeObligatorio(p.vista, b.tipo);
          const conError = idsConError.has(b.id);
          return (
            <li key={b.id}>
              <div
                className={`flex items-center gap-1 rounded-xl border px-2 py-1.5 ${
                  p.seleccion === b.id
                    ? "border-[var(--oc-border-active)]"
                    : conError
                      ? "border-[var(--oc-alert)]/60"
                      : "border-[var(--oc-border)]"
                }`}
              >
                <button
                  type="button"
                  className="flex-1 text-left text-[11px] font-bold text-[var(--oc-text)]"
                  onClick={() => p.onSeleccionar(b.id)}
                >
                  {b.tipo}
                  <span className="ml-1 font-normal text-[var(--oc-muted)]">#{b.id}</span>
                </button>
                <button
                  type="button"
                  className="rounded px-1 text-[11px] font-bold text-[var(--oc-text)] hover:brightness-110"
                  title="Duplicar"
                  onClick={() => p.onDuplicar(b.id)}
                >
                  ⧉
                </button>
                <button
                  type="button"
                  className="rounded px-1 text-[11px] font-bold text-[var(--oc-text)] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
                  title={obligatorio || "Quitar"}
                  disabled={obligatorio !== ""}
                  onClick={() => p.onQuitar(b.id)}
                >
                  ✕
                </button>
              </div>
              {conError && (
                <p className="px-2 text-[10px] font-semibold text-[var(--oc-alert-text)]">
                  {p.errores.find((e) => e.bloqueId === b.id)?.mensaje}
                </p>
              )}
            </li>
          );
        })}
      </ul>

      <div className="mt-2 flex items-center gap-1 border-t border-[var(--oc-border)] pt-2">
        <select
          value={nuevo}
          onChange={(e) => setNuevo(e.target.value)}
          className="min-w-0 flex-1 rounded-xl border border-[var(--oc-border)] bg-[var(--oc-input)] px-2 py-1.5 text-[11px] font-bold text-[var(--oc-text)]"
          aria-label="Tipo de bloque a añadir"
        >
          {BLOQUES_DE_VISTA[p.vista].map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="rounded-xl border border-[var(--oc-border-active)] bg-[var(--oc-mint)] px-2 py-1.5 text-[11px] font-extrabold uppercase text-[var(--oc-mint-ink)]"
          onClick={() => p.onAnadir(nuevo as Bloque["tipo"])}
        >
          Añadir
        </button>
      </div>
    </div>
  );
}
