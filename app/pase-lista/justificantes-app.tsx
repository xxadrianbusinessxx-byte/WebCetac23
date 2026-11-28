"use client";

/**
 * justificantes-app.tsx — pestaña «Justificantes» de la app (PROMPT AE,
 * decisión 15). Las solicitudes del padre o del directivo para las materias de
 * ESTE profesor, con la MISMA regla de alcance y las MISMAS actions que
 * Calendario › Asistencias del portal: no hay un segundo camino.
 *
 * Necesita red: justificar no entra en la cola (el directivo puede resolver el
 * día mientras tanto) y la lista trae datos del alumno que no se guardan en el
 * teléfono.
 */
import { useEffect, useState } from "react";
import {
  actionJustificarMateriasProfesor,
  actionListarJustificacionesParaProfesor,
} from "@/app/actions/justificaciones";
import type { JustificacionParaProfesor } from "@/lib/escolar/asistencia/justificacion-dias";

export function JustificantesApp({ enLinea }: { enLinea: boolean }) {
  const [lista, setLista] = useState<JustificacionParaProfesor[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [elegidas, setElegidas] = useState<Record<string, string[]>>({});
  const [aviso, setAviso] = useState<Record<string, string>>({});
  const [ocupada, setOcupada] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!enLinea) return;
    let vivo = true;
    void actionListarJustificacionesParaProfesor().then((r) => {
      if (!vivo) return;
      if (r.ok) {
        setLista(r.justificaciones);
        setError(null);
      } else setError(r.error);
    });
    return () => {
      vivo = false;
    };
  }, [enLinea, version]);

  function alternar(id: string, gm: string) {
    setElegidas((prev) => {
      const actual = prev[id] ?? [];
      return { ...prev, [id]: actual.includes(gm) ? actual.filter((x) => x !== gm) : [...actual, gm] };
    });
  }

  async function justificar(j: JustificacionParaProfesor) {
    const ids = elegidas[j.id] ?? [];
    if (ids.length === 0) return;
    setOcupada(j.id);
    const r = await actionJustificarMateriasProfesor({ justificacionId: j.id, grupoMateriaIds: ids });
    setOcupada(null);
    setAviso((prev) => ({ ...prev, [j.id]: r.ok ? r.mensaje : r.error }));
    if (r.ok) setVersion((v) => v + 1);
  }

  if (!enLinea) {
    return <p className="rounded-2xl bg-[var(--oc-surface)] p-4 text-sm font-semibold text-[var(--oc-muted)]">Necesitas conexión para justificar.</p>;
  }
  if (error) return <p className="rounded-2xl bg-[var(--oc-alert)]/15 p-4 text-sm font-bold text-[var(--oc-alert-text)]">{error}</p>;
  if (!lista) return <p className="p-4 text-sm font-semibold text-[var(--oc-muted)]">Cargando justificantes…</p>;
  if (lista.length === 0) {
    return <p className="rounded-2xl bg-[var(--oc-surface)] p-4 text-sm font-semibold text-[var(--oc-muted)]">No hay justificantes pendientes de tus materias.</p>;
  }

  return (
    <ul className="flex flex-col gap-3">
      {lista.map((j) => (
        <li key={j.id} className="rounded-2xl border border-[var(--oc-border)] bg-[var(--oc-surface)] p-3">
          <p className="text-sm font-extrabold text-[var(--oc-text)]">{j.alumnoNombre}</p>
          <p className="text-[11px] font-semibold text-[var(--oc-muted)]">
            {j.grado} {j.grupo} · {j.fecha}
            {j.tieneArchivo ? " · con comprobante (en el portal)" : ""}
          </p>
          <p className="mt-1 text-xs font-semibold text-[var(--oc-text)]">«{j.motivo}»</p>
          <div className="mt-2 flex flex-col gap-1">
            {j.materias.map((m) => (
              <label key={m.grupoMateriaId} className="flex items-center gap-2 text-xs font-bold text-[var(--oc-text)]">
                <input
                  type="checkbox"
                  checked={(elegidas[j.id] ?? []).includes(m.grupoMateriaId)}
                  onChange={() => alternar(j.id, m.grupoMateriaId)}
                />
                {m.nombre} — asistió {m.asistidas} de {m.clases}
              </label>
            ))}
          </div>
          <button
            type="button"
            className="mt-2 rounded-full bg-[var(--oc-mint)] px-4 py-2 text-[11px] font-extrabold uppercase tracking-wide text-[var(--oc-mint-ink)] disabled:opacity-50"
            disabled={ocupada !== null || (elegidas[j.id] ?? []).length === 0}
            onClick={() => void justificar(j)}
          >
            {ocupada === j.id ? "Justificando…" : "Justificar lo elegido"}
          </button>
          {aviso[j.id] && <p className="mt-2 text-xs font-bold text-[var(--oc-text)]">{aviso[j.id]}</p>}
        </li>
      ))}
    </ul>
  );
}
