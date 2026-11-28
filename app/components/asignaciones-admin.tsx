"use client";

// REACTIVADO en la UI de /configuracion por PROMPT C (R-5) y PROMPT D (R-4)
// (antes: DESACTIVADO, Bloque 17 de contexto.feliz).
/**
 * C4.12 — Panel de administración de asignaciones profesor → grupo_materia
 * (solo rol directivo; la autorización real se valida en las Server Actions).
 *
 * La identidad del profesor es SIEMPRE PROFESORES.ID; CLAVE solo aparece como
 * dato histórico informativo. El DDL de C4.11 debe estar aplicado; si no, las
 * acciones devuelven el error controlado de esquema pendiente.
 */
import { useEffect, useMemo, useState } from "react";
import { SolicitudesAsignacionPanel } from "@/app/components/solicitudes-asignacion-panel";
import {
  actionCrearAsignacionProfesor,
  actionDesactivarAsignacionProfesor,
  actionListarAsignacionesProfesorAdmin,
  actionListarGruposMateriasParaAsignacion,
  actionListarProfesoresParaAsignacion,
  type ProfesorParaAsignacion,
} from "@/app/actions/asignaciones-profesor";
import type {
  AsignacionAdminListado,
  GrupoMateriaParaAsignacion,
} from "@/lib/escolar/catalogo/asignaciones-profesor";

export function AsignacionesProfesorAdmin() {
  const [profesores, setProfesores] = useState<ProfesorParaAsignacion[]>([]);
  const [oferta, setOferta] = useState<GrupoMateriaParaAsignacion[]>([]);
  const [asignaciones, setAsignaciones] = useState<AsignacionAdminListado[]>([]);
  const [profesorId, setProfesorId] = useState("");
  const [grupoId, setGrupoId] = useState("");
  const [grupoMateriaId, setGrupoMateriaId] = useState("");
  const [busquedaProfesor, setBusquedaProfesor] = useState("");
  const [busquedaMateria, setBusquedaMateria] = useState("");
  const [cargando, setCargando] = useState(true);
  const [loteGrupo, setLoteGrupo] = useState("");
  const [procesandoLote, setProcesandoLote] = useState(false);
  const [resumenLote, setResumenLote] = useState<{
    ok: number;
    existentes: number;
    conOtroProfesor: number;
    errores: number;
    total: number;
  } | null>(null);
  const [mensaje, setMensaje] = useState<{
    tipo: "ok" | "err";
    texto: string;
  } | null>(null);

  // Solo imparten los de rol maestro; el técnico y los directivos no se
  // auto-asignan materias (identidad SIEMPRE PROFESORES.ID).
  const profesoresAsignables = useMemo(
    () => profesores.filter((p) => !/directivo|tecnico/i.test(p.permisos)),
    [profesores],
  );
  const profesoresFiltrados = useMemo(() => {
    const q = busquedaProfesor.trim().toLowerCase();
    if (!q) return profesoresAsignables;
    return profesoresAsignables.filter((p) =>
      p.nombre.toLowerCase().includes(q),
    );
  }, [profesoresAsignables, busquedaProfesor]);

  // Grupos únicos de la oferta (por descripción) y materias del grupo elegido.
  const grupos = useMemo(
    () => [...new Set(oferta.map((g) => g.descripcion))].sort(),
    [oferta],
  );
  const materiasDelGrupo = useMemo(
    () => oferta.filter((g) => g.descripcion === grupoId),
    [oferta, grupoId],
  );
  const materiasFiltradas = useMemo(() => {
    const q = busquedaMateria.trim().toLowerCase();
    if (!q) return materiasDelGrupo;
    return materiasDelGrupo.filter(
      (g) =>
        g.materiaNombre.toLowerCase().includes(q) ||
        g.materiaClave.toLowerCase().includes(q),
    );
  }, [materiasDelGrupo, busquedaMateria]);
  const materiaElegida = oferta.find((g) => g.grupoMateriaId === grupoMateriaId);
  const materiasDelLote = useMemo(
    () => oferta.filter((g) => g.descripcion === loteGrupo),
    [oferta, loteGrupo],
  );

  const recargar = async () => {
    setCargando(true);
    const [p, o, a] = await Promise.all([
      actionListarProfesoresParaAsignacion(),
      actionListarGruposMateriasParaAsignacion(),
      actionListarAsignacionesProfesorAdmin(),
    ]);
    if (Array.isArray(p)) {
      setProfesores(p);
    } else if ("error" in p) {
      setMensaje({ tipo: "err", texto: p.error });
    }
    if (Array.isArray(o)) {
      setOferta(o);
    } else if ("error" in o) {
      setMensaje({ tipo: "err", texto: o.error });
    }
    if ("ok" in a && a.ok) {
      setAsignaciones(a.asignaciones);
    } else if ("error" in a) {
      setMensaje({ tipo: "err", texto: a.error });
    }
    setCargando(false);
  };

  useEffect(() => {
    let activo = true;
    void (async () => {
      const [p, o, a] = await Promise.all([
        actionListarProfesoresParaAsignacion(),
        actionListarGruposMateriasParaAsignacion(),
        actionListarAsignacionesProfesorAdmin(),
      ]);
      if (!activo) return;
      if (Array.isArray(p)) {
        setProfesores(p);
      } else if ("error" in p) {
        setMensaje({ tipo: "err", texto: p.error });
      }
      if (Array.isArray(o)) {
        setOferta(o);
      } else if ("error" in o) {
        setMensaje({ tipo: "err", texto: o.error });
      }
      if ("ok" in a && a.ok) {
        setAsignaciones(a.asignaciones);
      } else if ("error" in a) {
        setMensaje({ tipo: "err", texto: a.error });
      }
      setCargando(false);
    })();
    return () => {
      activo = false;
    };
  }, []);

  const crear = async () => {
    // Alta individual: el técnico ve al dueño actual en el selector, así que
    // asignar lo REEMPLAZA (un dueño activo por materia, 2026-11-17).
    const r = await actionCrearAsignacionProfesor({
      profesorId,
      grupoMateriaId,
      reemplazar: true,
    });
    setMensaje(
      r.ok
        ? { tipo: "ok", texto: r.mensaje }
        : { tipo: "err", texto: r.error },
    );
    await recargar();
  };

  // PROMPT-3 (T3) — Alta en lote por grupo. Consume la MISMA action de alta
  // individual (una llamada por materia activa del grupo), de forma secuencial,
  // y resume creadas/existentes/errores. NO reemplaza: una materia que ya tiene
  // otro profesor se salta y se cuenta aparte (2026-11-17).
  const crearLote = async () => {
    if (!profesorId || !loteGrupo || materiasDelLote.length === 0) return;
    setProcesandoLote(true);
    setMensaje(null);
    let ok = 0;
    let existentes = 0;
    let conOtroProfesor = 0;
    let errores = 0;
    for (const gm of materiasDelLote) {
      const r = await actionCrearAsignacionProfesor({
        profesorId,
        grupoMateriaId: gm.grupoMateriaId,
      });
      if (r.ok) ok++;
      else if (/Ya existe/i.test(r.error)) existentes++;
      else if (/ya tiene profesor/i.test(r.error)) conOtroProfesor++;
      else errores++;
    }
    setResumenLote({
      ok,
      existentes,
      conOtroProfesor,
      errores,
      total: materiasDelLote.length,
    });
    setProcesandoLote(false);
    await recargar();
  };

  const desactivar = async (id: string) => {
    const r = await actionDesactivarAsignacionProfesor(id);
    setMensaje(
      r.ok
        ? { tipo: "ok", texto: r.mensaje }
        : { tipo: "err", texto: r.error },
    );
    await recargar();
  };

  return (
    <div className="mt-10 w-full rounded-[1.5rem] border border-[var(--oc-border)] bg-[var(--oc-surface)] p-5 ">
      <h2 className="text-sm font-extrabold uppercase tracking-wide text-[var(--oc-muted)]">
        Asignaciones de profesor → grupo·materia
      </h2>
      <p className="mt-1 text-xs font-semibold text-[var(--oc-muted)]">
        Identidad estructural: PROFESORES.ID. La CLAVE solo es dato histórico.
        El técnico asigna en volumen: 20 profesores × 24 grupos × 241 materias.
      </p>

      {/* PROMPT AE — lo que piden los profesores desde la app de pase de lista. */}
      <SolicitudesAsignacionPanel />

      {mensaje && (
        <p
          className={`mt-3 rounded-xl px-3 py-2 text-xs font-bold ${
            mensaje.tipo === "ok"
              ? "bg-[var(--oc-ok)]/15 text-[var(--oc-ok)]"
              : "bg-[var(--oc-alert)]/15 text-[var(--oc-alert-text)]"
          }`}
        >
          {mensaje.texto}
        </p>
      )}

      {cargando ? (
        <p className="mt-4 text-xs font-semibold text-[var(--oc-muted)]">
          Cargando…
        </p>
      ) : (
        <>
          <div className="mt-4">
            <label className="text-[11px] font-extrabold uppercase tracking-wide text-[var(--oc-muted)]">
              Profesor (buscador por nombre)
            </label>
            <input
              value={busquedaProfesor}
              onChange={(e) => setBusquedaProfesor(e.target.value)}
              placeholder="Escribe para filtrar…"
              className="mt-1 w-full rounded-xl border border-[var(--oc-border)] bg-[var(--oc-input)] px-3 py-2 text-xs font-bold text-[var(--oc-muted)] outline-none focus:border-[var(--oc-border-active)]"
            />
            <select
              value={profesorId}
              onChange={(e) => setProfesorId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--oc-border)] bg-[var(--oc-input)] px-3 py-2 text-xs font-bold text-[var(--oc-muted)]"
            >
              <option value="">Seleccionar…</option>
              {profesoresFiltrados.map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.id} — {p.nombre} ({p.permisos}) · CLAVE {p.clave}
                </option>
              ))}
            </select>
            {busquedaProfesor && profesoresFiltrados.length === 0 && (
              <p className="mt-1 text-[11px] font-semibold text-[var(--oc-alert-text)]">
                Sin coincidencias.
              </p>
            )}
          </div>

          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <div>
              <label className="text-[11px] font-extrabold uppercase tracking-wide text-[var(--oc-muted)]">
                Grupo
              </label>
              <select
                value={grupoId}
                onChange={(e) => {
                  setGrupoId(e.target.value);
                  setGrupoMateriaId("");
                }}
                className="mt-1 w-full rounded-xl border border-[var(--oc-border)] bg-[var(--oc-input)] px-3 py-2 text-xs font-bold text-[var(--oc-muted)]"
              >
                <option value="">Seleccionar grupo…</option>
                {grupos.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] font-extrabold uppercase tracking-wide text-[var(--oc-muted)]">
                Materia (buscador en el grupo)
              </label>
              <input
                value={busquedaMateria}
                onChange={(e) => setBusquedaMateria(e.target.value)}
                placeholder="Filtrar materia…"
                disabled={!grupoId}
                className="mt-1 w-full rounded-xl border border-[var(--oc-border)] bg-[var(--oc-input)] px-3 py-2 text-xs font-bold text-[var(--oc-muted)] outline-none focus:border-[var(--oc-border-active)] disabled:opacity-50"
              />
              <select
                value={grupoMateriaId}
                onChange={(e) => setGrupoMateriaId(e.target.value)}
                disabled={!grupoId}
                className="mt-1 w-full rounded-xl border border-[var(--oc-border)] bg-[var(--oc-input)] px-3 py-2 text-xs font-bold text-[var(--oc-muted)] disabled:opacity-50"
              >
                <option value="">
                  {grupoId ? "Seleccionar materia…" : "Elige el grupo primero"}
                </option>
                {materiasFiltradas.map((g) => (
                  <option key={g.grupoMateriaId} value={g.grupoMateriaId}>
                    {g.materiaNombre} · {g.periodoNombre}
                    {g.profesorActual ? ` · actual: ${g.profesorActual.nombre}` : " · sin profesor"}
                  </option>
                ))}
              </select>
              {materiaElegida?.profesorActual && (
                <p className="mt-1 text-[11px] font-semibold text-[var(--oc-alert-text)]">
                  Esta materia ya es de {materiaElegida.profesorActual.nombre}.
                  Asignarla la pasa al profesor seleccionado; la anterior queda
                  inactiva, con historial.
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => void crear()}
            disabled={!profesorId || !grupoMateriaId}
            className="mt-4 rounded-full border border-[var(--oc-border)] bg-[var(--oc-input)] px-4 py-2 text-[11px] font-extrabold uppercase tracking-wide text-[var(--oc-text)] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Crear asignación individual
          </button>

          {/* PROMPT-3 — Alta en lote por grupo: asigna TODAS las materias
              activas del grupo elegido al profesor seleccionado, una llamada a
              actionCrearAsignacionProfesor por fila (misma action; no se
              reescribe). */}
          <div className="mt-6 rounded-2xl border border-[var(--oc-border)] bg-[var(--oc-surface)] p-4">
            <h3 className="text-xs font-extrabold uppercase tracking-wide text-[var(--oc-muted)]">
              Alta en lote por grupo
            </h3>
            <p className="mt-1 text-[11px] font-semibold text-[var(--oc-muted)]">
              Asigna al profesor seleccionado las materias activas de un grupo
              que no tienen profesor (o ya son suyas). Las que tienen otro
              profesor no se tocan: para cambiarlas, usa la asignación
              individual.
            </p>
            <select
              value={loteGrupo}
              onChange={(e) => setLoteGrupo(e.target.value)}
              className="mt-2 w-full rounded-xl border border-[var(--oc-border)] bg-[var(--oc-input)] px-3 py-2 text-xs font-bold text-[var(--oc-muted)]"
            >
              <option value="">Seleccionar grupo…</option>
              {grupos.map((g) => (
                <option key={g} value={g}>
                  {g} —{" "}
                  {oferta.filter((o) => o.descripcion === g).length} materias
                </option>
              ))}
            </select>
            {loteGrupo && (
              <p className="mt-2 text-[11px] font-bold text-[var(--oc-text)]">
                {materiasDelLote.length} materias de {loteGrupo}:{" "}
                {materiasDelLote.filter((m) => !m.profesorActual).length} sin
                profesor se asignarán al seleccionado; las que ya tienen otro
                profesor se saltan.
              </p>
            )}
            <button
              type="button"
              onClick={() => void crearLote()}
              disabled={!profesorId || !loteGrupo || procesandoLote}
              className="mt-3 rounded-full border border-[var(--oc-border)] bg-[var(--oc-input)] px-4 py-2 text-[11px] font-extrabold uppercase tracking-wide text-[var(--oc-text)] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {procesandoLote
                ? "Asignando…"
                : `Asignar ${materiasDelLote.length} materias del grupo`}
            </button>
            {resumenLote && (
              <p
                className={`mt-2 rounded-xl px-3 py-2 text-xs font-bold ${
                  resumenLote.errores > 0
                    ? "bg-[var(--oc-alert)]/15 text-[var(--oc-alert-text)]"
                    : "bg-[var(--oc-ok)]/15 text-[var(--oc-ok)]"
                }`}
                role="status"
              >
                Lote: {resumenLote.ok} creadas · {resumenLote.existentes} ya
                existían · {resumenLote.conOtroProfesor} con otro profesor (no
                se tocaron) · {resumenLote.errores} con error (de{" "}
                {resumenLote.total}).
              </p>
            )}
          </div>

          <div className="mt-6">
            <h3 className="text-xs font-extrabold uppercase tracking-wide text-[var(--oc-muted)]">
              Asignaciones existentes ({asignaciones.length})
            </h3>
            {asignaciones.length === 0 ? (
              <p className="mt-2 text-xs font-semibold text-[var(--oc-muted)]">
                Sin asignaciones (asignaciones_profesor = 0). El fallback
                FALLBACK_TODAS_LAS_MATERIAS permanece activo.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-[var(--oc-border)] rounded-xl border border-[var(--oc-border)] bg-[var(--oc-input)]">
                {asignaciones.map((a) => (
                  <li
                    key={a.asignacionId}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                    title={a.tablaLegacy ?? undefined}
                  >
                    <div className="text-xs font-bold text-[var(--oc-muted)]">
                      <span
                        className={`mr-2 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                          a.activo
                            ? "bg-[var(--oc-ok)]/15 text-[var(--oc-ok)]"
                            : "bg-[var(--oc-surface)] text-[var(--oc-muted)]"
                        }`}
                        title={
                          a.activo
                            ? undefined
                            : a.hasta
                              ? `Asignación desactivada el ${new Date(a.hasta).toLocaleString("es-MX")}`
                              : "Asignación inactiva"
                        }
                      >
                        {a.activo
                          ? "activa"
                          : `inactiva${a.hasta ? ` · ${new Date(a.hasta).toLocaleDateString("es-MX")}` : ""}`}
                      </span>
                      ID {a.profesorId} — {a.profesorNombre} →{" "}
                      {a.grupoDescripcion} / {a.materiaNombreVisible}
                      {a.carreraClave ? ` · ${a.carreraClave}` : ""} ·{" "}
                      {a.periodoNombre}
                      {!a.activo && a.hasta
                        ? ` — dejó de impartirla el ${new Date(a.hasta).toLocaleDateString("es-MX")}`
                        : ""}
                    </div>
                    {a.activo && (
                      <button
                        type="button"
                        onClick={() => void desactivar(a.asignacionId)}
                        className="rounded-full border border-[var(--oc-border)] bg-[var(--oc-input)] px-3 py-1 text-[10px] font-extrabold uppercase tracking-wide text-[var(--oc-text)] transition hover:brightness-105"
                      >
                        Desactivar
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

        </>
      )}
    </div>
  );
}
