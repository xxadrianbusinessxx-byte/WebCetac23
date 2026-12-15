"use client";

/**
 * plantillas-materias-panel.tsx — la pieza «Materias › Plantilla del alumno»
 * del profesor (PROMPT AG, decisión 9). Lista SUS materias con dueño activo
 * (`actionPlantillasDeMisMaterias`, que el servidor acota a la sesión), cada
 * una con el estado de su plantilla de calificaciones (sin / borrador /
 * publicada) y el botón «Diseñar» que abre EL MISMO editor (decisión 10) con
 * alcance «materia», cargado con `import()` dinámico solo al pulsarlo.
 *
 * Además, copiar (decisión 5): la plantilla de una materia (publicada, o su
 * borrador si no hay publicada) va a los BORRADORES de las materias elegidas;
 * el servidor comprueba dueño activo en cada destino. La lista se refresca al
 * cerrar el editor.
 */
import { useCallback, useEffect, useState } from "react";
import {
  actionCopiarPlantillaAMaterias,
  actionPlantillasDeMisMaterias,
} from "@/app/actions/plantilla-vista";
import type { MateriaConPlantilla } from "@/lib/escolar/plantilla/plantilla-vista";
import { BotonEditarPlantilla } from "./plantilla-vista/boton-editar-plantilla";

const CLASE_AVISO =
  "rounded-2xl border border-[var(--oc-border)] bg-[var(--oc-surface)] px-4 py-3 text-xs font-semibold text-[var(--oc-muted)]";
const CLASE_ERROR =
  "rounded-2xl border border-[var(--oc-alert)]/40 bg-[var(--oc-alert)]/15 px-4 py-3 text-xs font-semibold text-[var(--oc-alert-text)]";
const CLASE_CHECK = "h-4 w-4 accent-[var(--oc-mint)]";

const ETIQUETA_ESTADO: Record<MateriaConPlantilla["estado"], string> = {
  sin: "Sin plantilla propia",
  borrador: "Borrador",
  publicada: "Publicada",
};

export function PlantillasMateriasPanel() {
  const [materias, setMaterias] = useState<MateriaConPlantilla[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [origen, setOrigen] = useState<string | null>(null);
  const [destinos, setDestinos] = useState<string[]>([]);
  const [copiando, setCopiando] = useState(false);
  const [avisoCopia, setAvisoCopia] = useState<string | null>(null);

  // Sin setState síncrono: lo llama el effect al montar y los eventos al
  // cerrar el editor o terminar una copia.
  const cargar = useCallback(() => {
    void actionPlantillasDeMisMaterias().then((r) => {
      const d = r as { ok?: boolean; error?: string; materias?: MateriaConPlantilla[] };
      if (!d.ok) {
        setError(d.error ?? "No se pudo leer la lista.");
        return;
      }
      setError(null);
      setMaterias(d.materias ?? []);
    });
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const conPlantilla = (materias ?? []).filter((m) => m.estado !== "sin");

  const copiar = () => {
    if (!origen || destinos.length === 0) return;
    // Decisión 9: si un destino ya tiene borrador, se pisa; se avisa antes.
    const conBorrador = (materias ?? []).filter(
      (m) => destinos.includes(m.grupoMateriaId) && m.estado === "borrador",
    );
    if (
      conBorrador.length > 0 &&
      !window.confirm(
        `${conBorrador.map((m) => m.materia).join(", ")} ya ${conBorrador.length === 1 ? "tiene" : "tienen"} borrador y se reemplazará. ¿Copiar de todos modos?`,
      )
    ) {
      return;
    }
    setCopiando(true);
    setAvisoCopia(null);
    void actionCopiarPlantillaAMaterias({ origenGrupoMateriaId: origen, destinos }).then((r) => {
      setCopiando(false);
      const d = r as { ok?: boolean; error?: string; copiadas?: string[]; rechazadas?: { grupoMateriaId: string; motivo: string }[] };
      if (!d.ok) {
        setAvisoCopia(d.error ?? "No se pudo copiar.");
        return;
      }
      const partes: string[] = [];
      if (d.copiadas?.length) partes.push(`Copiada a ${d.copiadas.length} materia(s) como borrador.`);
      if (d.rechazadas?.length) partes.push(`Rechazadas: ${d.rechazadas.length}.`);
      setAvisoCopia(partes.join(" ") || "No se copió a ninguna materia.");
      cargar();
    });
  };

  if (error) return <p className={CLASE_ERROR} role="alert">{error}</p>;
  if (materias === null) return <p className={CLASE_AVISO}>Cargando tus materias…</p>;
  if (materias.length === 0) {
    return (
      <p className={CLASE_AVISO}>
        Aún no tienes materias asignadas. Tómalas en la app de pase de lista o pídelas al técnico.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs font-semibold text-[var(--oc-muted)]">
        El diseño de cada plantilla lo verán tus alumnos en «Calificaciones». Guarda borrador,
        revísalo y publícalo cuando esté listo.
      </p>

      <ul className="flex flex-col gap-2">
        {materias.map((m) => (
          <li
            key={m.grupoMateriaId}
            className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--oc-border)] bg-[var(--oc-surface)] px-4 py-3"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-[var(--oc-text)]">{m.materia}</p>
              {m.grupo && (
                <p className="text-[10px] font-bold uppercase tracking-wide text-[var(--oc-muted)]">
                  {m.grupo}
                </p>
              )}
            </div>
            <span
              className={`rounded-full border px-3 py-1 text-[10px] font-extrabold uppercase tracking-wide ${
                m.estado === "publicada"
                  ? "border-[var(--oc-ok)]/60 bg-[var(--oc-ok)]/15 text-[var(--oc-text)]"
                  : m.estado === "borrador"
                    ? "border-[var(--oc-warn)]/60 bg-[var(--oc-warn)]/15 text-[var(--oc-text)]"
                    : "border-[var(--oc-border)] bg-[var(--oc-input)] text-[var(--oc-muted)]"
              }`}
            >
              {ETIQUETA_ESTADO[m.estado]}
            </span>
            <BotonEditarPlantilla
              vista="calificaciones"
              alcance="materia"
              grupoMateriaId={m.grupoMateriaId}
              etiquetaMateria={m.materia}
              etiquetaBoton="Diseñar"
              alCerrar={cargar}
            />
          </li>
        ))}
      </ul>

      {conPlantilla.length > 0 && (
        <section className="flex flex-col gap-3 rounded-2xl border border-[var(--oc-border)] bg-[var(--oc-surface)] px-4 py-4">
          <p className="text-[10px] font-extrabold uppercase tracking-widest text-[var(--oc-muted)]">
            Copiar a otras materias
          </p>
          <p className="text-xs font-semibold text-[var(--oc-muted)]">
            La plantilla de una materia (publicada, o su borrador si aún no hay publicada) llega
            como BORRADOR a las materias que elijas. Cada destino conserva su propia copia.
          </p>
          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-extrabold uppercase tracking-wide text-[var(--oc-muted)]">
              Origen
            </span>
            <select
              value={origen ?? ""}
              onChange={(e) => {
                setOrigen(e.target.value || null);
                setDestinos((prev) => prev.filter((d) => d !== e.target.value));
              }}
              className="max-w-md rounded-xl border border-[var(--oc-border)] bg-[var(--oc-input)] px-3 py-2 text-xs font-bold text-[var(--oc-text)]"
            >
              <option value="">Elige la materia origen…</option>
              {conPlantilla.map((m) => (
                <option key={m.grupoMateriaId} value={m.grupoMateriaId}>
                  {m.materia} ({m.estado === "publicada" ? "publicada" : "borrador"})
                </option>
              ))}
            </select>
          </label>

          {origen && (
            <fieldset className="flex flex-col gap-1.5">
              <legend className="text-[10px] font-extrabold uppercase tracking-wide text-[var(--oc-muted)]">
                Destinos
              </legend>
              {materias
                .filter((m) => m.grupoMateriaId !== origen)
                .map((m) => (
                  <label key={m.grupoMateriaId} className="flex items-center gap-2 text-xs font-semibold text-[var(--oc-text)]">
                    <input
                      type="checkbox"
                      className={CLASE_CHECK}
                      checked={destinos.includes(m.grupoMateriaId)}
                      onChange={(e) =>
                        setDestinos((prev) =>
                          e.target.checked
                            ? [...prev, m.grupoMateriaId]
                            : prev.filter((d) => d !== m.grupoMateriaId),
                        )
                      }
                    />
                    {m.materia}
                  </label>
                ))}
            </fieldset>
          )}

          {avisoCopia && (
            <p role="status" className="text-xs font-bold text-[var(--oc-text)]">
              {avisoCopia}
            </p>
          )}
          <div>
            <button
              type="button"
              onClick={copiar}
              disabled={copiando || destinos.length === 0}
              className="rounded-full border border-[var(--oc-border-active)] bg-[var(--oc-mint)] px-4 py-2 text-[11px] font-extrabold uppercase tracking-wide text-[var(--oc-mint-ink)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {copiando ? "Copiando…" : `Copiar a ${destinos.length} materia(s)`}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
