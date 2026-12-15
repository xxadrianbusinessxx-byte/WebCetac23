"use client";

/**
 * editor-excel.tsx — PROMPT AI (2026-12-15). Botón «Editar en la web» y la
 * ventana a pantalla completa con la hoja de cálculo.
 *
 * Quien lo usa da dos funciones (server actions ya cableadas con su contexto):
 * `abrir()` y `guardar(formData)`. «Guardar» SOLO guarda el Excel: cargar los
 * datos al sistema o publicar siguen siendo pasos aparte en su panel.
 */
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import type { LibroU } from "@/lib/escolar/excel-vista/libro-univer-puro";
import type { ApiLienzo } from "./editor-excel-univer";

const LienzoUniver = dynamic(() => import("./editor-excel-univer"), {
  ssr: false,
  loading: () => <p className="p-6 text-sm text-slate-600">Cargando la hoja de cálculo…</p>,
});

export type AbiertoEditor =
  | { ok: true; libro: LibroU; base: string; guardado: boolean; avisos: string[]; nombre: string }
  | { ok: false; error: string };
export type GuardadoEditor = { ok: true; base: string; cambios: number; avisos: string[] } | { ok: false; error: string };
export type BajadoEditor = { ok: true; base64: string; nombreArchivo: string } | { ok: false; error: string };

/** Baja un .xlsx que llegó en base64. */
function bajarXlsx(base64: string, nombre: string) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

type Props = {
  /** Texto del botón. */
  etiqueta?: string;
  /** Qué se está editando (va en la barra de la ventana). */
  titulo: string;
  abrir: () => Promise<AbiertoEditor>;
  /** Recibe un FormData con `base` y `libro`; quien llama añade lo suyo. */
  guardar: (datos: FormData) => Promise<GuardadoEditor>;
  /** Campos que van con cada guardado (vista, grupo, materia…). */
  campos?: Record<string, string>;
  /** Tras guardar bien (para refrescar el panel que lo abrió). */
  alGuardar?: () => void;
  /** Si se da, aparece «Bajar lo guardado» (la copia de trabajo en .xlsx). */
  bajarGuardado?: () => Promise<BajadoEditor>;
  deshabilitado?: boolean;
  className?: string;
};

export default function EditorExcel({
  etiqueta = "Editar en la web",
  titulo,
  abrir,
  guardar,
  campos,
  alGuardar,
  bajarGuardado,
  deshabilitado,
  className,
}: Props) {
  const [abierto, setAbierto] = useState<Extract<AbiertoEditor, { ok: true }> | null>(null);
  const [abriendo, setAbriendo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: "ok" | "error" | "aviso"; texto: string } | null>(null);
  const api = useRef<ApiLienzo | null>(null);
  const base = useRef<string>("");

  const alAbrir = async () => {
    setAbriendo(true);
    setMensaje(null);
    try {
      const r = await abrir();
      if (!r.ok) {
        setMensaje({ tipo: "error", texto: r.error });
        return;
      }
      base.current = r.base;
      setAbierto(r);
      if (r.avisos.length) setMensaje({ tipo: "aviso", texto: r.avisos.join(" ") });
    } catch {
      setMensaje({ tipo: "error", texto: "No se pudo abrir el Excel. Inténtalo de nuevo." });
    } finally {
      setAbriendo(false);
    }
  };

  const alGuardarClick = useCallback(async () => {
    if (!api.current || guardando) return;
    setGuardando(true);
    setMensaje(null);
    try {
      const fd = new FormData();
      for (const [k, v] of Object.entries(campos ?? {})) fd.append(k, v);
      fd.append("base", base.current);
      fd.append("libro", new File([await api.current.exportar()], "libro.json.gz", { type: "application/gzip" }));
      const r = await guardar(fd);
      if (!r.ok) {
        setMensaje({ tipo: "error", texto: r.error });
        return;
      }
      base.current = r.base;
      api.current.marcarGuardado();
      const texto = r.cambios > 0 ? "Guardado." : "Guardado (sin cambios).";
      setMensaje({ tipo: r.avisos.length ? "aviso" : "ok", texto: [texto, ...r.avisos].join(" ") });
      alGuardar?.();
    } catch {
      setMensaje({ tipo: "error", texto: "No se pudo guardar. Revisa tu conexión e inténtalo de nuevo." });
    } finally {
      setGuardando(false);
    }
  }, [campos, guardar, guardando, alGuardar]);

  const [bajando, setBajando] = useState(false);
  const alBajar = async () => {
    if (!bajarGuardado) return;
    setBajando(true);
    setMensaje(null);
    try {
      const r = await bajarGuardado();
      if (r.ok) bajarXlsx(r.base64, r.nombreArchivo);
      else setMensaje({ tipo: "error", texto: r.error });
    } catch {
      setMensaje({ tipo: "error", texto: "No se pudo bajar el archivo." });
    } finally {
      setBajando(false);
    }
  };

  const cerrar = () => {
    if (api.current?.hayCambios() && !window.confirm("Hay cambios sin guardar. ¿Cerrar de todos modos?")) return;
    api.current = null;
    setAbierto(null);
    setMensaje(null);
  };

  // Ctrl+S guarda (y no abre el «Guardar como» del navegador).
  useEffect(() => {
    if (!abierto) return;
    const tecla = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void alGuardarClick();
      }
    };
    const salir = (e: BeforeUnloadEvent) => {
      if (api.current?.hayCambios()) e.preventDefault();
    };
    window.addEventListener("keydown", tecla);
    window.addEventListener("beforeunload", salir);
    return () => {
      window.removeEventListener("keydown", tecla);
      window.removeEventListener("beforeunload", salir);
    };
  }, [abierto, alGuardarClick]);

  const colorMensaje =
    mensaje?.tipo === "error" ? "text-red-700" : mensaje?.tipo === "aviso" ? "text-amber-700" : "text-emerald-700";

  return (
    <>
      <button
        type="button"
        onClick={alAbrir}
        disabled={deshabilitado || abriendo}
        className={className ?? "rounded-md border border-emerald-700 bg-emerald-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"}
      >
        {abriendo ? "Abriendo…" : etiqueta}
      </button>
      {bajarGuardado && (
        <button
          type="button"
          onClick={alBajar}
          disabled={deshabilitado || bajando}
          className="ml-2 text-xs font-semibold text-[var(--oc-text)] underline underline-offset-2 disabled:opacity-50"
        >
          {bajando ? "Bajando…" : "Bajar lo guardado (.xlsx)"}
        </button>
      )}
      {!abierto && mensaje && <p className={`mt-1 text-sm ${colorMensaje}`}>{mensaje.texto}</p>}
      {abierto && (
        <div className="fixed inset-0 z-[100] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label={titulo}>
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-4 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-slate-900">{titulo}</p>
              <p className="truncate text-xs text-slate-500">
                {abierto.nombre}
                {abierto.guardado ? "" : " · aún no guardado"}
              </p>
            </div>
            {mensaje && <p className={`max-w-xl text-sm ${colorMensaje}`}>{mensaje.texto}</p>}
            <button
              type="button"
              onClick={alGuardarClick}
              disabled={guardando}
              className="rounded-md bg-emerald-700 px-4 py-1.5 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              {guardando ? "Guardando…" : "Guardar"}
            </button>
            <button type="button" onClick={cerrar} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
              Cerrar
            </button>
          </div>
          <div className="min-h-0 flex-1">
            <LienzoUniver libro={abierto.libro} onApi={(a) => (api.current = a)} />
          </div>
        </div>
      )}
    </>
  );
}
