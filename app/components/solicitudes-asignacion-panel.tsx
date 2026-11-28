"use client";

/**
 * solicitudes-asignacion-panel.tsx — las solicitudes de cambio de dueño que los
 * profesores mandan desde la app de pase de lista (PROMPT AE, Parte C).
 *
 * Vive dentro de Técnico › Asignaciones. La solicitud NO asigna nada: el técnico
 * hace el cambio con el formulario de abajo, como siempre, y aquí la marca como
 * resuelta (o la descarta). Sin solicitudes no se dibuja nada.
 */
import { useEffect, useState } from "react";
import {
  actionCerrarSolicitudAsignacion,
  actionListarSolicitudesAsignacion,
} from "@/app/actions/mis-materias";
import type { SolicitudAsignacion } from "@/lib/escolar/catalogo/mis-materias";

const ESTILO_BOTON_SOLICITUD =
  "rounded-full border border-[var(--oc-border)] bg-[var(--oc-input)] px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-wide text-[var(--oc-text)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50";

export function SolicitudesAsignacionPanel() {
  const [solicitudes, setSolicitudes] = useState<SolicitudAsignacion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupada, setOcupada] = useState<string | null>(null);

  // Sube tras cerrar una solicitud: vuelve a pedir la lista.
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let vivo = true;
    void actionListarSolicitudesAsignacion().then((r) => {
      if (!vivo) return;
      if (r.ok) {
        setSolicitudes(r.solicitudes);
        setError(null);
      } else {
        setError(r.error);
      }
    });
    return () => {
      vivo = false;
    };
  }, [version]);

  async function cerrar(id: string, estado: "resuelta" | "descartada") {
    setOcupada(id);
    const r = await actionCerrarSolicitudAsignacion({ solicitudId: id, estado });
    setOcupada(null);
    if (!r.ok) setError(r.error);
    setVersion((v) => v + 1);
  }

  if (error) {
    return (
      <p className="mt-3 rounded-xl bg-[var(--oc-alert)]/15 px-3 py-2 text-xs font-bold text-[var(--oc-alert-text)]">
        {error}
      </p>
    );
  }
  if (!solicitudes || solicitudes.length === 0) return null;

  return (
    <div className="mt-4 rounded-2xl border border-[var(--oc-border-active)] bg-[var(--oc-input)] p-4">
      <h3 className="text-[11px] font-extrabold uppercase tracking-wide text-[var(--oc-text)]">
        Solicitudes de profesores ({solicitudes.length})
      </h3>
      <p className="mt-1 text-[11px] font-semibold text-[var(--oc-muted)]">
        Haz el cambio con el formulario de abajo y luego márcala como resuelta.
      </p>
      <ul className="mt-3 flex flex-col gap-2">
        {solicitudes.map((s) => (
          <li
            key={s.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--oc-border)] bg-[var(--oc-surface)] px-3 py-2"
          >
            <div className="min-w-0 text-xs">
              <p className="font-extrabold text-[var(--oc-text)]">
                {s.grupo} · {s.materia}
              </p>
              <p className="font-semibold text-[var(--oc-muted)]">
                Pide: {s.solicitante} (ID {s.solicitanteId}) · Dueño actual: {s.duenoActual ?? "sin dueño"} ·{" "}
                {new Date(s.creadaEn).toLocaleDateString("es-MX")}
              </p>
              <p className="mt-1 font-semibold text-[var(--oc-text)]">«{s.motivo}»</p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                className={ESTILO_BOTON_SOLICITUD}
                disabled={ocupada === s.id}
                onClick={() => void cerrar(s.id, "resuelta")}
              >
                Resuelta
              </button>
              <button
                type="button"
                className={ESTILO_BOTON_SOLICITUD}
                disabled={ocupada === s.id}
                onClick={() => void cerrar(s.id, "descartada")}
              >
                Descartar
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
