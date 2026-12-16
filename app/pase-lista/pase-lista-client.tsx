"use client";

/**
 * pase-lista-client.tsx — la app instalable de pase de lista (PROMPT AE, Parte E2).
 *
 * Pestañas: Pasar lista · Pendientes · Calificaciones · Justificantes · Mis materias.
 * «Calificaciones» (2026-11-30) es la misma subida del portal; solo sale con
 * `calificacion.subir` y, a diferencia del pase de lista, exige red.
 *
 * Sin red (decisión 10): al abrir se usa el paquete guardado en el teléfono y,
 * si hay red, se pide uno nuevo. Cada pase de lista entra PRIMERO a la cola local
 * y luego se intenta subir; lo que no sube se reintenta al volver la conexión.
 * El `loteId` hace que reintentar no duplique nada en el servidor.
 */
import Link from "next/link";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { correComoApp } from "./instalacion-cliente";
import { actionPaqueteDelDia, actionSubirPaseLista } from "@/app/actions/pase-lista";
import type { PaqueteDelDia } from "@/lib/escolar/asistencia/pase-lista";
import { lotesReemplazados, paqueteConSubida } from "@/lib/escolar/asistencia/sesion-escaneo-puro";
import {
  borrarBorrador,
  guardarLote,
  guardarPaquete,
  leerPaquete,
  listarCola,
  quitarLote,
  type LoteLocal,
} from "./almacen-local";
import { PasarListaApp, type PedidoSubida } from "./pasar-lista-app";
import { MisMateriasApp } from "./mis-materias-app";
import { JustificantesApp } from "./justificantes-app";
import { CalificacionesApp } from "./calificaciones-app";

type Pestana = "pasar" | "pendientes" | "calificaciones" | "justificantes" | "materias";

const sinSuscripcion = () => () => {};

/** Sube un lote. Devuelve el texto para el profesor y deja la cola al día. */
async function intentarSubir(lote: LoteLocal): Promise<string> {
  try {
    const r = await actionSubirPaseLista({
      loteId: lote.loteId,
      grupoMateriaId: lote.grupoMateriaId,
      fecha: lote.fecha,
      bloque: lote.bloque,
      presentes: lote.presentes,
      fueraDeEscuela: lote.fueraDeEscuela,
      reemplazar: lote.reemplazar,
    });
    if (r.ok) {
      await quitarLote(lote.loteId);
      // El bloque queda con su lista en el paquete guardado: «Continuar
      // escaneo» la ve aunque no se descargue otro paquete.
      const guardado = await leerPaquete();
      if (guardado) await guardarPaquete(paqueteConSubida(guardado, lote));
      const s = r.resumen;
      return `Subido: ${s.presentes} presentes · ${s.faltas} faltas${s.fueraDeEscuela ? ` · ${s.fueraDeEscuela} fuera de escuela` : ""}.`;
    }
    await guardarLote({ ...lote, estado: r.conflicto ? "conflicto" : "error", mensaje: r.error });
    return r.error;
  } catch {
    // Sin red (o el servidor no respondió): queda pendiente y se reintenta.
    await guardarLote({ ...lote, estado: "pendiente", mensaje: "Sin conexión: se subirá al volver la red." });
    return "Sin conexión: el pase de lista quedó guardado en el teléfono y se subirá al volver la red.";
  }
}

export function PaseListaClient({
  nombre,
  puedeSubirCalificaciones,
}: {
  nombre: string;
  /** Lo resuelve el servidor con `puede()`; la app no pregunta por el rol. */
  puedeSubirCalificaciones: boolean;
}) {
  const [pestana, setPestana] = useState<Pestana>("pasar");
  // Instalada no necesita el enlace a la guía; en el servidor se asume que sí lo es.
  const esApp = useSyncExternalStore(sinSuscripcion, correComoApp, () => true);
  const [paquete, setPaquete] = useState<PaqueteDelDia | null>(null);
  const [errorPaquete, setErrorPaquete] = useState<string | null>(null);
  const [enLinea, setEnLinea] = useState(true);
  const [cola, setCola] = useState<LoteLocal[]>([]);
  const [versionPaquete, setVersionPaquete] = useState(0);
  const [versionCola, setVersionCola] = useState(0);

  const reintentarTodo = useCallback(async () => {
    for (const lote of await listarCola()) {
      if (lote.estado === "pendiente") await intentarSubir(lote);
    }
    setVersionCola((v) => v + 1);
  }, []);

  // Red: al volver, reintenta lo pendiente y refresca el paquete. Al abrir con
  // red, lo mismo (en una promesa, no en el cuerpo del efecto).
  useEffect(() => {
    const alVolver = () => {
      setEnLinea(true);
      void reintentarTodo().then(() => setVersionPaquete((v) => v + 1));
    };
    const alIrse = () => setEnLinea(false);
    void Promise.resolve(navigator.onLine).then((hay) => {
      setEnLinea(hay);
      if (hay) void reintentarTodo();
    });
    window.addEventListener("online", alVolver);
    window.addEventListener("offline", alIrse);
    return () => {
      window.removeEventListener("online", alVolver);
      window.removeEventListener("offline", alIrse);
    };
  }, [reintentarTodo]);

  // Paquete: primero el guardado; luego, si hay red, uno nuevo.
  useEffect(() => {
    let vivo = true;
    void leerPaquete().then((p) => {
      if (vivo && p) setPaquete((actual) => actual ?? p);
    });
    if (navigator.onLine) {
      void actionPaqueteDelDia()
        .then(async (r) => {
          if (!vivo) return;
          if (r.ok) {
            await guardarPaquete(r.paquete);
            setPaquete(r.paquete);
            setErrorPaquete(null);
          } else setErrorPaquete(r.error);
        })
        .catch(() => undefined);
    }
    return () => {
      vivo = false;
    };
  }, [versionPaquete]);

  useEffect(() => {
    let vivo = true;
    void listarCola().then((c) => {
      if (vivo) setCola(c);
    });
    return () => {
      vivo = false;
    };
  }, [versionCola]);


  async function subir(p: PedidoSubida): Promise<string> {
    const lote: LoteLocal = {
      ...p,
      loteId: crypto.randomUUID(),
      reemplazar: false,
      creadoEn: new Date().toISOString(),
      estado: "pendiente",
      mensaje: null,
    };
    await guardarLote(lote); // primero al teléfono: nada se pierde si se corta
    await borrarBorrador(); // el escaneo ya vive en la cola: deja de ser borrador
    // Un pase nuevo del mismo bloque sustituye al que aún no subía (lo lleva
    // dentro si se continuó, o lo reemplaza si se empezó de cero).
    for (const id of lotesReemplazados(await listarCola(), lote)) await quitarLote(id);
    const texto = await intentarSubir(lote);
    const guardado = await leerPaquete();
    if (guardado) setPaquete(guardado);
    setVersionCola((v) => v + 1);
    setVersionPaquete((v) => v + 1);
    return texto;
  }

  async function reemplazar(lote: LoteLocal) {
    if (!window.confirm(`El ${lote.fecha} ya tiene asistencia subida por Excel para ${lote.materia}. ¿Reemplazarla con este pase de lista?`)) return;
    await intentarSubir({ ...lote, reemplazar: true, estado: "pendiente" });
    setVersionCola((v) => v + 1);
  }

  async function descartar(lote: LoteLocal) {
    if (!window.confirm("¿Descartar este pase de lista? No se subirá.")) return;
    await quitarLote(lote.loteId);
    setVersionCola((v) => v + 1);
  }

  const pendientes = cola.length;
  const pestanas: { id: Pestana; texto: string }[] = [
    { id: "pasar", texto: "Pasar lista" },
    { id: "pendientes", texto: pendientes ? `Pendientes (${pendientes})` : "Pendientes" },
    ...(puedeSubirCalificaciones ? [{ id: "calificaciones" as const, texto: "Calificaciones" }] : []),
    { id: "justificantes", texto: "Justificantes" },
    { id: "materias", texto: "Mis materias" },
  ];

  return (
    <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-4 px-4 pb-10 pt-[max(1rem,env(safe-area-inset-top))] text-[var(--oc-text)]" style={{ background: "var(--oc-bg)" }}>
      <header className="flex items-center justify-between">
        <div>
          <p className="text-[10px] font-extrabold uppercase tracking-wide text-[var(--oc-muted)]">CETAC 23 · Pase de lista</p>
          <p className="text-sm font-extrabold">{nombre}</p>
        </div>
        <div className="flex items-center gap-2">
        {!esApp && (
          <Link href="/pase-lista/instalar" className="rounded-full border border-[var(--oc-border)] px-3 py-1 text-[10px] font-extrabold uppercase text-[var(--oc-muted)]">
            Instalar
          </Link>
        )}
        <span className={`rounded-full px-3 py-1 text-[10px] font-extrabold uppercase ${enLinea ? "bg-[var(--oc-mint)]/20 text-[var(--oc-mint)]" : "bg-[var(--oc-alert)]/20 text-[var(--oc-alert-text)]"}`}>
          {enLinea ? "En línea" : "Sin conexión"}
        </span>
        </div>
      </header>

      {/* Con cinco pestañas no caben en una fila de teléfono: dos filas (3 + 2). */}
      <nav className={`grid gap-1 rounded-2xl bg-[var(--oc-surface)] p-1 ${pestanas.length > 4 ? "grid-cols-3" : "grid-cols-4"}`}>
        {pestanas.map((p) => (
          <button key={p.id} type="button" onClick={() => setPestana(p.id)}
            className={`rounded-xl px-1 py-2 text-[10px] font-extrabold uppercase tracking-wide ${pestana === p.id ? "bg-[var(--oc-mint)] text-[var(--oc-mint-ink)]" : "text-[var(--oc-muted)]"}`}>
            {p.texto}
          </button>
        ))}
      </nav>

      {pestana === "pasar" &&
        (paquete ? (
          <>
            <p className="text-[10px] font-semibold text-[var(--oc-muted)]">
              Datos del {new Date(paquete.generadoEn).toLocaleString("es-MX")} · ciclo {paquete.ciclo}
            </p>
            <PasarListaApp key={paquete.generadoEn} paquete={paquete} cola={cola} onSubir={subir} />
          </>
        ) : (
          <p className="rounded-2xl bg-[var(--oc-surface)] p-4 text-sm font-semibold text-[var(--oc-muted)]">
            {errorPaquete ?? (enLinea ? "Preparando tus grupos…" : "Abre la app una vez con internet para descargar tus grupos.")}
          </p>
        ))}

      {pestana === "pendientes" && (
        <div className="flex flex-col gap-2">
          {cola.length === 0 && <p className="rounded-2xl bg-[var(--oc-surface)] p-4 text-sm font-semibold text-[var(--oc-muted)]">Todo está subido.</p>}
          {cola.map((l) => (
            <div key={l.loteId} className="rounded-xl border border-[var(--oc-border)] bg-[var(--oc-surface)] p-3 text-xs font-bold">
              <p className="text-sm font-extrabold">{l.grupo} · {l.materia}</p>
              <p className="text-[var(--oc-muted)]">{l.fecha} · {l.bloque}.ª clase · {l.presentes.length} presentes</p>
              {l.mensaje && <p className={l.estado === "pendiente" ? "text-[var(--oc-muted)]" : "text-[var(--oc-alert-text)]"}>{l.mensaje}</p>}
              <div className="mt-2 flex gap-2">
                {l.estado === "conflicto" && <button type="button" className="rounded-full bg-[var(--oc-mint)] px-3 py-1.5 text-[10px] font-extrabold uppercase text-[var(--oc-mint-ink)]" onClick={() => void reemplazar(l)}>Reemplazar Excel</button>}
                <button type="button" className="rounded-full border border-[var(--oc-border)] px-3 py-1.5 text-[10px] font-extrabold uppercase" onClick={() => void descartar(l)}>Descartar</button>
              </div>
            </div>
          ))}
          {cola.some((l) => l.estado === "pendiente") && (
            <button type="button" disabled={!enLinea} onClick={() => void reintentarTodo()} className="rounded-full bg-[var(--oc-mint)] px-5 py-3 text-xs font-extrabold uppercase text-[var(--oc-mint-ink)] disabled:opacity-50">
              Subir pendientes
            </button>
          )}
        </div>
      )}

      {pestana === "calificaciones" && puedeSubirCalificaciones && <CalificacionesApp enLinea={enLinea} />}
      {pestana === "justificantes" && <JustificantesApp enLinea={enLinea} />}
      {pestana === "materias" && <MisMateriasApp enLinea={enLinea} onCambio={() => setVersionPaquete((v) => v + 1)} />}
    </div>
  );
}
