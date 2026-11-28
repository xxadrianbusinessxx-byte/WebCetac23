"use client";

/**
 * fuera-de-escuela-alumno.tsx — la marca «fuera de escuela» en «Datos
 * personales» (PROMPT AE, decisión 7).
 *
 * La ve quien ya ve al alumno. Marcar lo pueden Administración y el Directivo
 * desde aquí (el profesor lo hace al pasar lista); quitarla, solo ellos dos. Los
 * flags llegan del servidor con la misma `puede()` que las actions. Si no está
 * marcado y quien mira no puede marcar, no se dibuja nada.
 */
import { useEffect, useState } from "react";
import {
  actionEstadoFueraDeEscuela,
  actionMarcarFueraDeEscuela,
  actionQuitarFueraDeEscuela,
} from "@/app/actions/fuera-de-escuela";
import type { MarcaFueraDeEscuela } from "@/lib/escolar/alumno/fuera-de-escuela";

const ESTILO_BOTON_MARCA =
  "rounded-full border border-[var(--oc-border)] bg-[var(--oc-input)] px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-wide text-[var(--oc-text)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50";

export function FueraDeEscuelaAlumno({ curp }: { curp: string }) {
  const [estado, setEstado] = useState<{
    marca: MarcaFueraDeEscuela | null;
    puedeMarcar: boolean;
    puedeQuitar: boolean;
  } | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  // Sube tras marcar o quitar: vuelve a pedir el estado al servidor.
  const [version, setVersion] = useState(0);
  const recargar = () => setVersion((v) => v + 1);

  useEffect(() => {
    let vivo = true;
    void actionEstadoFueraDeEscuela({ curp }).then((r) => {
      if (vivo && r.ok) setEstado({ marca: r.marca, puedeMarcar: r.puedeMarcar, puedeQuitar: r.puedeQuitar });
    });
    return () => {
      vivo = false;
    };
  }, [curp, version]);

  if (!estado) return null;
  const { marca, puedeMarcar, puedeQuitar } = estado;
  if (!marca && !puedeMarcar) return null;

  async function marcar() {
    const motivo = window.prompt("Motivo (opcional): por qué no se sabe si regresará.") ?? null;
    if (motivo === null) return;
    setOcupado(true);
    const r = await actionMarcarFueraDeEscuela({ curp, motivo });
    setOcupado(false);
    setMensaje(r.ok ? r.mensaje : r.error);
    recargar();
  }

  async function quitar() {
    if (!window.confirm("¿Quitar la marca? El alumno vuelve a contar en el pase de lista.")) return;
    setOcupado(true);
    const r = await actionQuitarFueraDeEscuela({ curp });
    setOcupado(false);
    setMensaje(r.ok ? r.mensaje : r.error);
    recargar();
  }

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 ${
        marca
          ? "border-[var(--oc-alert)]/40 bg-[var(--oc-alert)]/15"
          : "border-[var(--oc-border)] bg-[var(--oc-surface)]"
      }`}
    >
      <div className="min-w-0 text-xs font-semibold">
        {marca ? (
          <>
            <p className="font-extrabold text-[var(--oc-alert-text)]">Fuera de escuela desde {marca.desde}</p>
            <p className="text-[var(--oc-muted)]">
              Sigue inscrito; no cuenta en el pase de lista y sus días quedan pendientes, nunca en falta.
              {marca.motivo ? ` Motivo: ${marca.motivo}` : ""}
            </p>
          </>
        ) : (
          <p className="text-[var(--oc-muted)]">
            Si el alumno dejó de asistir y no se sabe si regresará, márcalo como fuera de escuela.
          </p>
        )}
        {mensaje && <p className="mt-1 text-[var(--oc-text)]">{mensaje}</p>}
      </div>
      {marca && puedeQuitar && (
        <button type="button" className={ESTILO_BOTON_MARCA} disabled={ocupado} onClick={() => void quitar()}>
          Quitar marca
        </button>
      )}
      {!marca && puedeMarcar && (
        <button type="button" className={ESTILO_BOTON_MARCA} disabled={ocupado} onClick={() => void marcar()}>
          Marcar fuera de escuela
        </button>
      )}
    </div>
  );
}
