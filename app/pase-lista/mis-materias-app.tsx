"use client";

/**
 * mis-materias-app.tsx — pestaña «Mis materias» de la app (PROMPT AE, decisión 6).
 * Toma materias sin dueño, suelta las suyas y pide cambios al técnico. Qué botón
 * va en cada materia lo decide el servidor (`accionesMateria`), no esta pantalla.
 */
import { useEffect, useMemo, useState } from "react";
import {
  actionListarMisMaterias,
  actionSoltarMateria,
  actionSolicitarCambioMateria,
  actionTomarMateria,
} from "@/app/actions/mis-materias";
import type { MateriaDelProfesor } from "@/lib/escolar/catalogo/mis-materias";

const BOTON_MATERIA =
  "rounded-full border border-[var(--oc-border)] bg-[var(--oc-input)] px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-wide text-[var(--oc-text)] disabled:opacity-50";

export function MisMateriasApp({ enLinea, onCambio }: { enLinea: boolean; onCambio: () => void }) {
  const [materias, setMaterias] = useState<MateriaDelProfesor[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [filtro, setFiltro] = useState("");
  const [soloMias, setSoloMias] = useState(true);
  const [ocupada, setOcupada] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!enLinea) return;
    let vivo = true;
    void actionListarMisMaterias().then((r) => {
      if (!vivo) return;
      if (r.ok) {
        setMaterias(r.materias);
        setError(null);
      } else setError(r.error);
    });
    return () => {
      vivo = false;
    };
  }, [enLinea, version]);

  const visibles = useMemo(() => {
    const f = filtro.trim().toLowerCase();
    return (materias ?? []).filter(
      (m) =>
        (!soloMias || m.estado === "mia" || f) &&
        (!f || `${m.grupo} ${m.materia}`.toLowerCase().includes(f)),
    );
  }, [materias, filtro, soloMias]);

  async function hacer(m: MateriaDelProfesor, que: "tomar" | "soltar" | "pedir") {
    let r: { ok: true; mensaje: string } | { ok: false; error: string };
    if (que === "pedir") {
      const motivo = window.prompt(
        `Motivo para el técnico (${m.grupo} · ${m.materia}). Ej.: «Es mía y la tiene otro profesor» o «La tomé por error».`,
      );
      if (!motivo) return;
      setOcupada(m.grupoMateriaId);
      r = await actionSolicitarCambioMateria({ grupoMateriaId: m.grupoMateriaId, motivo });
    } else {
      if (que === "soltar" && !window.confirm(`¿Soltar ${m.materia} de ${m.grupo}? Quedará sin dueño.`)) return;
      setOcupada(m.grupoMateriaId);
      r =
        que === "tomar"
          ? await actionTomarMateria({ grupoMateriaId: m.grupoMateriaId })
          : await actionSoltarMateria({ grupoMateriaId: m.grupoMateriaId });
    }
    setOcupada(null);
    setAviso(r.ok ? r.mensaje : r.error);
    setVersion((v) => v + 1);
    if (r.ok && que !== "pedir") onCambio();
  }

  if (!enLinea) {
    return <p className="rounded-2xl bg-[var(--oc-surface)] p-4 text-sm font-semibold text-[var(--oc-muted)]">Necesitas conexión para ver y cambiar tus materias.</p>;
  }
  if (error) return <p className="rounded-2xl bg-[var(--oc-alert)]/15 p-4 text-sm font-bold text-[var(--oc-alert-text)]">{error}</p>;
  if (!materias) return <p className="p-4 text-sm font-semibold text-[var(--oc-muted)]">Cargando materias…</p>;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs font-semibold text-[var(--oc-muted)]">
        Toma las materias que impartes para poder pasar lista en ellas. Si una ya tiene otro profesor, pide el cambio al técnico.
      </p>
      <input
        value={filtro}
        onChange={(e) => setFiltro(e.target.value)}
        placeholder="Buscar grupo o materia (ej. 1RO A, Inglés)…"
        className="rounded-xl border border-[var(--oc-border)] bg-[var(--oc-input)] px-3 py-2 text-sm font-semibold text-[var(--oc-text)] outline-none"
      />
      <label className="flex items-center gap-2 text-xs font-bold text-[var(--oc-muted)]">
        <input type="checkbox" checked={soloMias} onChange={(e) => setSoloMias(e.target.checked)} />
        Solo las mías (al buscar se muestran todas)
      </label>
      {aviso && <p className="rounded-xl bg-[var(--oc-surface)] px-3 py-2 text-xs font-bold text-[var(--oc-text)]">{aviso}</p>}
      {visibles.length === 0 && (
        <p className="text-sm font-semibold text-[var(--oc-muted)]">
          {soloMias && !filtro ? "Aún no tienes materias. Búscalas por grupo y tómalas." : "Nada coincide con la búsqueda."}
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {visibles.map((m) => (
          <li key={m.grupoMateriaId} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--oc-border)] bg-[var(--oc-surface)] px-3 py-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold text-[var(--oc-text)]">{m.materia}</p>
              <p className="text-[11px] font-semibold text-[var(--oc-muted)]">
                {m.grupo} · {m.estado === "mia" ? "Tuya" : m.estado === "sin_dueno" ? "Sin dueño" : `De ${m.dueno ?? "otro profesor"}`}
                {m.solicitudPendiente ? " · cambio pedido" : ""}
              </p>
            </div>
            <div className="flex shrink-0 gap-1">
              {m.acciones.tomar && <button type="button" className={BOTON_MATERIA} disabled={ocupada !== null} onClick={() => void hacer(m, "tomar")}>Tomar</button>}
              {m.acciones.soltar && <button type="button" className={BOTON_MATERIA} disabled={ocupada !== null} onClick={() => void hacer(m, "soltar")}>Soltar</button>}
              {m.acciones.pedirCambio && <button type="button" className={BOTON_MATERIA} disabled={ocupada !== null} onClick={() => void hacer(m, "pedir")}>Pedir cambio</button>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
