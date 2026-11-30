"use client";

/**
 * etiquetas-medicas-extra.tsx — debajo de las diez etiquetas fijas de
 * «Seguimiento médico»: las que dio de alta la subida por Excel (2026-11-30).
 *
 * Mismo alcance que el apartado: las lee quien lo ve y las edita quien edita las
 * fijas (`puedeEditar` viene del servidor). Cada guardado deja historial en la
 * misma transacción, a nombre de quien firma la sesión. Si no hay ninguna
 * etiqueta extra —o falta el SQL—, no pinta nada.
 */
import { useEffect, useState } from "react";
import {
  actionGuardarEtiquetasMedicasAlumno,
  actionListarEtiquetasMedicasAlumno,
} from "@/app/actions/seguimiento-medico";
import type { EtiquetaMedicaDeAlumno } from "@/lib/escolar/alumno/seguimiento-medico";

export function EtiquetasMedicasExtra({
  curp,
  puedeEditar,
  onGuardado,
}: {
  curp: string;
  puedeEditar: boolean;
  onGuardado?: () => void;
}) {
  const [estado, setEstado] = useState<{ curp: string; etiquetas: EtiquetaMedicaDeAlumno[]; error: string | null } | null>(null);
  const [version, setVersion] = useState(0);
  const [editando, setEditando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [valores, setValores] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!curp) return;
    let activo = true;
    void actionListarEtiquetasMedicasAlumno(curp)
      .then((r) => {
        if (activo) setEstado(r.ok ? { curp, etiquetas: r.etiquetas, error: null } : { curp, etiquetas: [], error: r.error });
      })
      .catch(() => {
        if (activo) setEstado({ curp, etiquetas: [], error: "No se pudieron leer las etiquetas médicas." });
      });
    return () => {
      activo = false;
    };
  }, [curp, version]);

  const actual = estado && estado.curp === curp ? estado : null;
  if (!actual) return null;
  if (actual.error) {
    return (
      <p className="text-xs font-semibold text-[var(--oc-alert-text)]" role="alert">
        {actual.error}
      </p>
    );
  }
  if (actual.etiquetas.length === 0) return null;

  function abrir() {
    setValores(Object.fromEntries(actual!.etiquetas.map((e) => [e.clave, e.valor])));
    setMensaje(null);
    setEditando(true);
  }

  async function guardar() {
    setGuardando(true);
    try {
      const r = await actionGuardarEtiquetasMedicasAlumno({ curp, valores });
      if (r.ok) {
        setMensaje("Datos guardados.");
        setEditando(false);
        setVersion((v) => v + 1);
        onGuardado?.();
      } else {
        setMensaje(r.error);
      }
    } catch {
      setMensaje("No se pudo guardar. Inténtalo de nuevo.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[10px] font-extrabold uppercase tracking-widest text-[var(--oc-muted)]">Otras etiquetas</p>
        {puedeEditar && (
          <div className="flex items-center gap-2">
            {mensaje && <span className="text-[10px] font-semibold text-[var(--oc-muted)]">{mensaje}</span>}
            {editando ? (
              <>
                <button
                  type="button"
                  disabled={guardando}
                  onClick={() => void guardar()}
                  className="rounded-full bg-[var(--oc-mint)] px-4 py-1.5 text-[10px] font-extrabold uppercase tracking-wide text-[var(--oc-mint-ink)] disabled:opacity-60"
                >
                  {guardando ? "Guardando…" : "Guardar"}
                </button>
                <button
                  type="button"
                  disabled={guardando}
                  onClick={() => {
                    setEditando(false);
                    setMensaje(null);
                  }}
                  className="rounded-full border border-[var(--oc-border)] px-4 py-1.5 text-[10px] font-extrabold uppercase tracking-wide text-[var(--oc-text)]"
                >
                  Cancelar
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={abrir}
                className="rounded-full border border-[var(--oc-border)] px-4 py-1.5 text-[10px] font-extrabold uppercase tracking-wide text-[var(--oc-text)]"
              >
                Editar
              </button>
            )}
          </div>
        )}
      </div>

      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {actual.etiquetas.map((e) => (
          <li key={e.clave} className="rounded-2xl border border-[var(--oc-border)] bg-[var(--oc-input)] px-3 py-2">
            <p className="text-[10px] font-extrabold uppercase tracking-wide text-[var(--oc-muted)]">{e.nombre}</p>
            {editando ? (
              <input
                type="text"
                maxLength={200}
                value={valores[e.clave] ?? ""}
                onChange={(ev) => setValores((prev) => ({ ...prev, [e.clave]: ev.target.value }))}
                className="mt-0.5 w-full rounded-lg border border-[var(--oc-border)] bg-[var(--oc-surface)] px-2 py-1 text-sm font-semibold text-[var(--oc-text)] outline-none focus:border-[var(--oc-border-active)]"
              />
            ) : (
              <p className="mt-0.5 text-sm font-semibold text-[var(--oc-text)]">{e.valor || "—"}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
