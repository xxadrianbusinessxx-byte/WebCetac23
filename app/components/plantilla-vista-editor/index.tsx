"use client";

/**
 * plantilla-vista-editor/index.tsx — el EDITOR de plantillas de vista (PROMPT
 * AG, Parte D, decisión 10). Se carga con `import()` dinámico solo al pulsar
 * el botón (ver `boton-editar-plantilla.tsx`): no entra en el bundle de quien
 * solo mira.
 *
 * Estado y reglas:
 *  - Carga con `actionAbrirEditorPlantilla` (borrador ?? publicada ?? la del
 *    nivel siguiente) y guarda con `reducirEditor`; SE GUARDA SOLO AL PULSAR
 *    Guardar (no hay autoguardado).
 *  - El servidor vuelve a validar; el editor valida con `validarPlantilla`
 *    como cortesía: con errores, Guardar y Publicar van deshabilitados.
 *  - Deshacer/Rehacer: Ctrl+Z / Ctrl+Y, 50 pasos (el reductor los acota).
 *  - Las confirmaciones (Publicar, Descartar, Restablecer, Cerrar con cambios)
 *    usan `confirm` nativo; nada de dependencias nuevas.
 */
import { useCallback, useEffect, useMemo, useReducer, useState, type ReactNode } from "react";
import {
  actionAbrirEditorPlantilla,
  actionDescartarBorradorPlantilla,
  actionGuardarBorradorPlantilla,
  actionPublicarPlantilla,
  actionRestablecerPlantilla,
} from "@/app/actions/plantilla-vista";
import {
  editorVacio,
  hayCambios,
  reducirEditor,
  type AccionEditor,
  type EstadoEditor,
} from "@/lib/escolar/plantilla/editor-plantilla-puro";
import {
  DATOS_EJEMPLO,
} from "@/lib/escolar/plantilla/plantillas-predeterminadas-puro";
import {
  validarPlantilla,
  type Alcance,
  type Bloque,
  type Vista,
} from "@/lib/escolar/plantilla/plantilla-vista-puro";
import { BarraEditor } from "./barra-editor";
import { ListaBloques } from "./lista-bloques";
import { Inspector } from "./inspector";
import { LienzoHoja } from "./lienzo-hoja";
import { LienzoPanel } from "./lienzo-panel";

export type PropsEditorPlantilla = {
  vista: Vista;
  alcanceInicial: Alcance;
  grupoMateriaId?: string | null;
  etiquetaMateria?: string | null;
  /** Calificaciones abierta desde la vista del alumno por directivo o
   *  Administración: elegir «Toda la escuela» o «Solo esta materia». */
  elegirAlcance?: boolean;
  /** Hoja: los datos reales para la vista previa; si no, los de ejemplo. */
  datos?: unknown;
  /** Panel: cómo dibuja la vista sus bloques con sus datos reales. */
  dibujarVistaPrevia?: (bloque: Bloque) => ReactNode;
  onCerrar: () => void;
};

type Abierta = {
  ok: true;
  plantilla: EstadoEditor["plantilla"];
  base: string | null;
  editandoBorrador: boolean;
  publicada: { actualizadoEn: string; editadoPorNombre: string | null } | null;
  siguiente: { origen: "materia" | "plantel" | "predeterminada" };
  faltaSql: boolean;
};

type RespuestaAbrir =
  | { ok: true; plantilla: EstadoEditor["plantilla"]; base: string | null; editandoBorrador: boolean; publicada: Abierta["publicada"]; siguiente: Abierta["siguiente"]; faltaSql: boolean }
  | { ok: false; error: string };

const NOMBRES_VISTA: Record<Vista, string> = {
  boleta: "boleta",
  registro: "registro",
  calificaciones: "calificaciones",
  asistencia: "asistencia",
};

/** «Borrador guardado a las 10:42» a partir del texto ISO que devolvió la base. */
function horaDe(texto: string): string {
  const d = new Date(texto);
  return Number.isNaN(d.getTime()) ? texto : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/** Filas reales de los datos, para el aviso de la tabla que no cabe. */
function filasDe(vista: Vista, datos: unknown): number | undefined {
  if (datos === null || typeof datos !== "object") return undefined;
  const d = datos as Record<string, unknown>;
  if (vista === "boleta") return Array.isArray(d.filas) ? d.filas.length + 3 : undefined;
  if (vista === "registro") {
    return Array.isArray(d.filas) ? d.filas.length + 2 : undefined;
  }
  return undefined;
}

export default function EditorPlantilla({
  vista,
  alcanceInicial,
  grupoMateriaId = null,
  etiquetaMateria = null,
  elegirAlcance = false,
  datos,
  dibujarVistaPrevia,
  onCerrar,
}: PropsEditorPlantilla) {
  // El alcance que se edita. Solo cambia si `elegirAlcance` (decisión 9); el
  // servidor vuelve a autorizar cada alcance en cada action.
  const [alcance, setAlcance] = useState<Alcance>(alcanceInicial);
  const [estado, enviar] = useReducer(
    (e: EstadoEditor, a: AccionEditor) => reducirEditor(e, a),
    editorVacio(vista),
  );
  const [abierta, setAbierta] = useState<Abierta | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [avisoServidor, setAvisoServidor] = useState<string | null>(null);
  const [base, setBase] = useState<string | null>(null);

  // Sin setState síncrono: el effect lo llama al montar y «recargar» (eventos)
  // enciende el letrero de carga antes de llamarlo de nuevo.
  const abrir = useCallback(() => {
    void actionAbrirEditorPlantilla({ vista, alcance, grupoMateriaId: alcance === "materia" ? grupoMateriaId : null }).then(
      (r) => {
        setCargando(false);
        setErrorCarga(null);
        const d = r as RespuestaAbrir;
        if (!d.ok) {
          setErrorCarga(d.error);
          return;
        }
        setAbierta({
          ok: true,
          plantilla: d.plantilla,
          base: d.base,
          editandoBorrador: d.editandoBorrador,
          publicada: d.publicada,
          siguiente: { origen: d.siguiente.origen },
          faltaSql: d.faltaSql,
        });
        setBase(d.base);
        enviar({ tipo: "cargar", plantilla: d.plantilla });
      },
    );
  }, [vista, alcance, grupoMateriaId]);

  useEffect(() => {
    abrir();
  }, [abrir]);

  const materiaDelAlcance = alcance === "materia" ? grupoMateriaId : null;
  const cambios = hayCambios(estado);
  const validacion = useMemo(
    () => validarPlantilla(vista, estado.plantilla),
    [vista, estado.plantilla],
  );
  const errores = validacion.ok ? [] : validacion.errores;
  const bloqueElegido = estado.seleccion
    ? estado.plantilla.bloques.find((b) => b.id === estado.seleccion) ?? null
    : null;

  // Deshacer/Rehacer por teclado, sin pisar los campos de texto.
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      const objetivo = e.target as HTMLElement | null;
      const escribiendo =
        objetivo && (objetivo.tagName === "INPUT" || objetivo.tagName === "TEXTAREA" || objetivo.tagName === "SELECT" || objetivo.isContentEditable);
      if (escribiendo) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        enviar({ tipo: e.shiftKey ? "rehacer" : "deshacer" });
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        enviar({ tipo: "rehacer" });
      } else if (estado.seleccion && (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "ArrowUp" || e.key === "ArrowDown")) {
        // Flechas = 1 %; Shift+flechas = 5 % (decisión 10), sobre la HOJA.
        const paso = e.shiftKey ? 5 : 1;
        const b = estado.plantilla.bloques.find((x) => x.id === estado.seleccion);
        if (!b?.caja) return;
        e.preventDefault();
        const dx = e.key === "ArrowLeft" ? -paso : e.key === "ArrowRight" ? paso : 0;
        const dy = e.key === "ArrowUp" ? -paso : e.key === "ArrowDown" ? paso : 0;
        enviar({ tipo: "mover", id: b.id, x: b.caja.x + dx, y: b.caja.y + dy });
      }
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [estado.seleccion, estado.plantilla]);

  const letrero = abierta?.publicada
    ? `Publicada${abierta.publicada.editadoPorNombre ? ` por ${abierta.publicada.editadoPorNombre}` : ""} el ${horaDe(abierta.publicada.actualizadoEn)}`
    : abierta?.editandoBorrador && base
      ? `Borrador guardado a las ${horaDe(base)}`
      : "Sin borrador guardado";

  const guardarBorrador = () => {
    if (!validacion.ok) return;
    setOcupado(true);
    setAvisoServidor(null);
    void actionGuardarBorradorPlantilla({
      vista,
      alcance,
      grupoMateriaId: materiaDelAlcance,
      contenido: estado.plantilla,
      base,
    }).then((r) => {
      setOcupado(false);
      const d = r as { ok?: boolean; error?: string; actualizadoEn?: string | null };
      if (!d.ok) {
        setAvisoServidor(d.error ?? "No se pudo guardar.");
        return;
      }
      setBase(d.actualizadoEn ?? null);
      setAbierta((prev) =>
        prev
          ? {
              ...prev,
              base: d.actualizadoEn ?? null,
              editandoBorrador: true,
            }
          : prev,
      );
      enviar({ tipo: "guardado", plantilla: estado.plantilla });
    });
  };

  const publicar = () => {
    if (!validacion.ok) return;
    const seguir = window.confirm(
      "Lo verán alumnos y tutores al instante. La plantilla publicada actual se reemplaza y no se puede recuperar. ¿Publicar?",
    );
    if (!seguir) return;
    setOcupado(true);
    setAvisoServidor(null);
    void actionPublicarPlantilla({
      vista,
      alcance,
      grupoMateriaId: materiaDelAlcance,
      base,
      contenido: cambios ? estado.plantilla : null,
    }).then((r) => {
      setOcupado(false);
      const d = r as { ok?: boolean; error?: string; actualizadoEn?: string | null };
      if (!d.ok) {
        setAvisoServidor(d.error ?? "No se pudo publicar.");
        return;
      }
      setBase(null);
      setAbierta((prev) =>
        prev
          ? {
              ...prev,
              editandoBorrador: false,
              publicada: {
                actualizadoEn: d.actualizadoEn ?? new Date().toISOString(),
                editadoPorNombre: null,
              },
            }
          : prev,
      );
      if (cambios) enviar({ tipo: "guardado", plantilla: estado.plantilla });
    });
  };

  const recargar = () => {
    setCargando(true);
    setAvisoServidor(null);
    abrir();
  };

  const descartar = () => {
    if (!window.confirm("Se descarta el borrador y se vuelve a ver la plantilla publicada. ¿Seguir?")) return;
    setOcupado(true);
    void actionDescartarBorradorPlantilla({ vista, alcance, grupoMateriaId: materiaDelAlcance, base }).then(
      (r) => {
        setOcupado(false);
        const d = r as { ok?: boolean; error?: string };
        if (!d.ok) {
          setAvisoServidor(d.error ?? "No se pudo descartar.");
          return;
        }
        recargar();
      },
    );
  };

  const restablecer = () => {
    const origen = abierta?.siguiente.origen ?? "predeterminada";
    const queSeVera =
      origen === "plantel"
        ? "la plantilla publicada de la escuela"
        : "la plantilla predeterminada";
    if (!window.confirm(`Se borra la plantilla publicada y el borrador de este nivel; después se verá ${queSeVera}. ¿Restablecer?`)) return;
    setOcupado(true);
    void actionRestablecerPlantilla({ vista, alcance, grupoMateriaId: materiaDelAlcance }).then((r) => {
      setOcupado(false);
      const d = r as { ok?: boolean; error?: string };
      if (!d.ok) {
        setAvisoServidor(d.error ?? "No se pudo restablecer.");
        return;
      }
      recargar();
    });
  };

  const cambiarAlcance = (nuevo: Alcance) => {
    if (nuevo === alcance) return;
    if (cambios && !window.confirm("Tienes cambios sin guardar en este alcance. ¿Cambiar de todos modos?")) return;
    setCargando(true);
    setAvisoServidor(null);
    setAlcance(nuevo);
  };

  const cerrar = () => {
    if (cambios && !window.confirm("Tienes cambios sin guardar. ¿Cerrar de todos modos?")) return;
    onCerrar();
  };

  const datosPreview = datos ?? DATOS_EJEMPLO[vista];
  const superficie = vista === "boleta" || vista === "registro" ? "hoja" : "panel";

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/50" role="dialog" aria-modal="true" aria-label={`Editor de la plantilla de ${NOMBRES_VISTA[vista]}`}>
      <div className="flex h-full flex-col bg-[var(--oc-surface)]">
        <BarraEditor
          titulo={
            alcance === "materia"
              ? `Plantilla de ${NOMBRES_VISTA[vista]} · ${etiquetaMateria ?? "materia"}`
              : `Plantilla de ${NOMBRES_VISTA[vista]} · escuela`
          }
          estado={letrero}
          cambios={cambios}
          errores={errores}
          aviso={avisoServidor ?? estado.aviso}
          faltaSql={abierta?.faltaSql ?? false}
          ocupado={ocupado || cargando}
          puedeDeshacer={estado.historial.length > 0}
          puedeRehacer={estado.futuro.length > 0}
          onDeshacer={() => enviar({ tipo: "deshacer" })}
          onRehacer={() => enviar({ tipo: "rehacer" })}
          onGuardar={guardarBorrador}
          onPublicar={publicar}
          onDescartar={descartar}
          onRestablecer={restablecer}
          onCerrar={cerrar}
        />

        {elegirAlcance && grupoMateriaId && (
          <div role="radiogroup" aria-label="Qué se edita" className="flex items-center gap-2 border-b border-[var(--oc-border)] px-3 py-2">
            <span className="text-[10px] font-extrabold uppercase tracking-wide text-[var(--oc-muted)]">Qué se edita</span>
            {([
              ["plantel", "Toda la escuela"],
              ["materia", `Solo esta materia (${etiquetaMateria ?? "materia"})`],
            ] as const).map(([valor, texto]) => (
              <button
                key={valor}
                type="button"
                role="radio"
                aria-checked={alcance === valor}
                disabled={ocupado || cargando}
                onClick={() => cambiarAlcance(valor)}
                className={`rounded-lg border px-2 py-1 text-[11px] font-extrabold ${
                  alcance === valor
                    ? "border-[var(--oc-border-active)] bg-[var(--oc-input)] text-[var(--oc-text)]"
                    : "border-[var(--oc-border)] text-[var(--oc-muted)]"
                }`}
              >
                {texto}
              </button>
            ))}
          </div>
        )}

        {errorCarga ? (
          <div className="flex flex-1 items-center justify-center p-6">
            <p className="text-sm font-semibold text-[var(--oc-alert-text)]" role="alert">
              {errorCarga}
            </p>
          </div>
        ) : cargando ? (
          <div className="flex flex-1 items-center justify-center p-6">
            <p className="text-sm font-semibold text-[var(--oc-muted)]">Abriendo el editor…</p>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 gap-3 overflow-hidden p-3">
            {/* Lista de bloques */}
            <aside className="w-56 shrink-0 overflow-y-auto rounded-2xl border border-[var(--oc-border)] bg-[var(--oc-input)] p-2">
              <ListaBloques
                vista={vista}
                bloques={estado.plantilla.bloques}
                seleccion={estado.seleccion}
                errores={errores}
                onSeleccionar={(id) => enviar({ tipo: "seleccionar", id })}
                onDuplicar={(id) => enviar({ tipo: "duplicar", id })}
                onQuitar={(id) => enviar({ tipo: "quitar", id })}
                onAnadir={(tipo) => {
                  const id = `${tipo}-${Date.now().toString(36).slice(-4)}`;
                  enviar({
                    tipo: "anadir",
                    bloque: {
                      id,
                      tipo,
                      ...(superficie === "hoja"
                        ? { caja: { x: 10, y: 10, ancho: 40, alto: 10 }, capa: 0 }
                        : { columnas: 12 }),
                      estilo: {},
                      opciones: tipo === "texto" ? { texto: "Texto nuevo" } : {},
                    },
                  });
                }}
              />
            </aside>

            {/* Lienzo */}
            <main className="flex min-w-0 flex-1 items-start justify-center overflow-y-auto rounded-2xl border border-[var(--oc-border)] bg-[var(--oc-input)] p-3">
              {superficie === "hoja" ? (
                <LienzoHoja
                  plantilla={estado.plantilla}
                  datos={datosPreview}
                  seleccion={estado.seleccion}
                  onSeleccionar={(id) => enviar({ tipo: "seleccionar", id })}
                  onMover={(id, x, y) => enviar({ tipo: "mover", id, x, y })}
                  onRedimensionar={(id, caja) => enviar({ tipo: "redimensionar", id, caja })}
                />
              ) : (
                <LienzoPanel
                  vista={vista}
                  dibujar={dibujarVistaPrevia}
                  plantilla={estado.plantilla}
                  seleccion={estado.seleccion}
                  onSeleccionar={(id) => enviar({ tipo: "seleccionar", id })}
                  onReordenar={(id, indice) => enviar({ tipo: "reordenar", id, indice })}
                />
              )}
            </main>

            {/* Inspector */}
            <aside className="w-72 shrink-0 overflow-y-auto rounded-2xl border border-[var(--oc-border)] bg-[var(--oc-input)] p-3">
              {bloqueElegido ? (
                <Inspector
                  vista={vista}
                  superficie={superficie}
                  alcance={alcance}
                  bloque={bloqueElegido}
                  filasTabla={
                    bloqueElegido.tipo.startsWith("tabla") ? filasDe(vista, datosPreview) : undefined
                  }
                  onCaja={(caja) => bloqueElegido && enviar({ tipo: "redimensionar", id: bloqueElegido.id, caja })}
                  onColumnas={(columnas) => enviar({ tipo: "cambiarColumnas", id: bloqueElegido.id, columnas })}
                  onEstilo={(estilo) => enviar({ tipo: "editarEstilo", id: bloqueElegido.id, estilo })}
                  onOpciones={(opciones) => enviar({ tipo: "editarOpciones", id: bloqueElegido.id, opciones })}
                />
              ) : (
                <p className="text-[11px] font-semibold text-[var(--oc-muted)]">
                  Elige un bloque en la lista o en el lienzo para editarlo.
                </p>
              )}
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
