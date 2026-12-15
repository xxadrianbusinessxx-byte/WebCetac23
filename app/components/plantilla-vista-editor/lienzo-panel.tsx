"use client";

/**
 * lienzo-panel.tsx — el lienzo de PANEL del editor (decisión 10): la pieza
 * dibujada por `PanelConPlantilla` con los DATOS DE EJEMPLO del puro, más la
 * capa de interacción: clic para elegir bloque, asa para arrastrar y
 * reordenar, botones ↑ ↓ como alternativa de teclado y el conmutador
 * «Computadora / Celular (375 px)» para la vista previa.
 *
 * Sin dependencias nuevas: Pointer Events nativos con `setPointerCapture`.
 */
import { useMemo, useRef, useState } from "react";
import {
  ordenDeLectura,
  type Bloque,
  type PlantillaVista,
  type Vista,
} from "@/lib/escolar/plantilla/plantilla-vista-puro";
import { DATOS_EJEMPLO } from "@/lib/escolar/plantilla/plantillas-predeterminadas-puro";
import { PanelConPlantilla } from "@/app/components/plantilla-vista/render-panel";
import {
  dibujarBloqueCalificaciones,
  type DatosCalificacionesPieza,
  type ItemNota,
} from "@/app/components/plantilla-vista/bloques-calificaciones";
import {
  dibujarBloqueAsistencia,
  type DatosDibujoAsistencia,
} from "@/app/components/plantilla-vista/bloques-asistencia";
import {
  totalesEnClases,
  type ColorDia,
  type MateriaDelDia,
} from "@/lib/escolar/asistencia/asistencia-dia-materia";
import { diasPorColorVacio, type ResumenPorParcial } from "@/lib/escolar/asistencia/asistencia-parcial";
import type { DiaEstadoAsistencia } from "@/lib/escolar/asistencia/asistencia-plantillas";
import { fechaISO } from "@/lib/escolar/ciclo/calendario";

type AnchoVista = "computadora" | "celular";

export function LienzoPanel({
  vista,
  dibujar: dibujarReal,
  plantilla,
  seleccion,
  onSeleccionar,
  onReordenar,
}: {
  vista: Vista;
  /** Los bloques con los datos reales de la vista; sin él, los de ejemplo. */
  dibujar?: (bloque: Bloque) => React.ReactNode;
  plantilla: PlantillaVista;
  seleccion: string | null;
  onSeleccionar: (id: string | null) => void;
  onReordenar: (id: string, indice: number) => void;
}) {
  const [ancho, setAncho] = useState<AnchoVista>("computadora");
  const ref = useRef<HTMLDivElement>(null);
  const [objetivo, setObjetivo] = useState<number | null>(null);

  // Sin datos reales (la pieza del profesor): los de ejemplo, tal cual los define el puro (datos claramente falsos).
  // El puro los declara como `Record<string, unknown>`; aquí se leen con una
  // forma local: son NUESTRO constante, no una respuesta externa.
  const datosCalificaciones: DatosCalificacionesPieza = useMemo(() => {
    const d = DATOS_EJEMPLO.calificaciones as unknown as {
      materia: string;
      grado: string;
      grupo: string;
      promedio: number | null;
      final: number | null;
      promedioActividades: number | null;
      actividades: ItemNota[];
      parciales: ItemNota[];
    };
    return {
      materia: d.materia,
      grado: d.grado,
      grupo: d.grupo,
      promedio: d.promedio,
      final: d.final,
      promedioActividades: d.promedioActividades,
      actividades: [...d.actividades],
      parciales: [...d.parciales],
      resultado: [
        { clave: "Promedio", valor: d.promedio },
        ...(d.final != null ? [{ clave: "Final", valor: d.final }] : []),
      ],
      hayNotas: d.actividades.length > 0 || d.parciales.length > 0,
    };
  }, []);

  const datosAsistencia: DatosDibujoAsistencia = useMemo(() => {
    const d = DATOS_EJEMPLO.asistencia as unknown as {
      nombreAlumno: string;
      porcentaje: number;
      dias: { fecha: string; color: ColorDia; materias: MateriaDelDia[] }[];
      resumenPorParcial: ResumenPorParcial[];
    };
    const porColor = diasPorColorVacio();
    for (const dia of d.dias) porColor[dia.color]++;
    let clases = 0;
    let asistidas = 0;
    for (const dia of d.dias) {
      const t = totalesEnClases(dia.materias);
      clases += t.clases;
      asistidas += t.asistidas;
    }
    const porcentaje = clases === 0 ? 0 : Math.round((asistidas / clases) * 100);
    const mesVisible = new Date(2026, 2, 1); // marzo 2026, el mes de ejemplo
    const offset = (mesVisible.getDay() + 6) % 7;
    const celdas: (string | null)[] = [];
    for (let i = 0; i < offset; i++) celdas.push(null);
    for (let dia = 1; dia <= 31; dia++) celdas.push(fechaISO(new Date(2026, 2, dia)));
    return {
      nombreAlumno: d.nombreAlumno,
      resumen: { porColor, porcentaje },
      resumenPorParcial: d.resumenPorParcial.map((r) => ({ ...r })),
      conflictos: [],
      diasSinParcial: [],
      mesVisible,
      celdasMes: celdas,
      diasPorFecha: new Map(d.dias.map((dia) => [dia.fecha, dia as DiaEstadoAsistencia])),
      seleccionado: "2026-03-02",
      hoyISO: "2026-03-10",
      onSeleccionarFecha: () => {},
      cambiarMes: () => {},
      extrasDetalle: null,
    };
  }, []);

  const dibujar = (bloque: Bloque) =>
    dibujarReal ? dibujarReal(bloque) : vista === "calificaciones"
      ? dibujarBloqueCalificaciones(bloque, datosCalificaciones)
      : dibujarBloqueAsistencia(bloque, datosAsistencia);

  // Reordenar por arrastre: el índice objetivo se deduce de la posición del
  // puntero contra las cajas reales de los bloques; se aplica al soltar.
  const orden = ordenDeLectura(plantilla.bloques);

  const arrancarReorden = (e: React.PointerEvent<HTMLElement>, id: string) => {
    e.preventDefault();
    e.stopPropagation();
    onSeleccionar(id);
    const objetivoEl = e.currentTarget;
    objetivoEl.setPointerCapture(e.pointerId);
    const alMover = (ev: PointerEvent) => {
      const cont = ref.current;
      if (!cont) return;
      const cajas = [...cont.querySelectorAll<HTMLElement>("[data-bloque-id]")];
      const idx = cajas.findIndex((el) => {
        const r = el.getBoundingClientRect();
        return ev.clientY >= r.top && ev.clientY <= r.bottom;
      });
      setObjetivo(idx < 0 ? null : idx);
    };
    const alSoltar = (ev: PointerEvent) => {
      objetivoEl.removeEventListener("pointermove", alMover);
      objetivoEl.removeEventListener("pointerup", alSoltar);
      const cont = ref.current;
      if (cont) {
        const cajas = [...cont.querySelectorAll<HTMLElement>("[data-bloque-id]")];
        const idx = cajas.findIndex((el) => {
          const r = el.getBoundingClientRect();
          return ev.clientY >= r.top && ev.clientY <= r.bottom;
        });
        if (idx >= 0) {
          const idDestino = cajas[idx]!.dataset.bloqueId!;
          const indiceActual = orden.findIndex((b) => b.id === idDestino);
          onReordenar(id, indiceActual);
        }
      }
      setObjetivo(null);
    };
    objetivoEl.addEventListener("pointermove", alMover);
    objetivoEl.addEventListener("pointerup", alSoltar);
  };

  const moverConTeclado = (id: string, delta: number) => {
    const i = orden.findIndex((b) => b.id === id);
    if (i < 0) return;
    onReordenar(id, i + delta);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-center gap-2">
        <span className="text-[10px] font-extrabold uppercase tracking-wide text-[var(--oc-muted)]">
          Vista previa
        </span>
        <div className="flex gap-1">
          <button
            type="button"
            aria-pressed={ancho === "computadora"}
            onClick={() => setAncho("computadora")}
            className={`rounded-lg border px-2 py-1 text-[10px] font-extrabold ${
              ancho === "computadora"
                ? "border-[var(--oc-border-active)] bg-[var(--oc-input)] text-[var(--oc-text)]"
                : "border-[var(--oc-border)] text-[var(--oc-muted)]"
            }`}
          >
            Computadora
          </button>
          <button
            type="button"
            aria-pressed={ancho === "celular"}
            onClick={() => setAncho("celular")}
            className={`rounded-lg border px-2 py-1 text-[10px] font-extrabold ${
              ancho === "celular"
                ? "border-[var(--oc-border-active)] bg-[var(--oc-input)] text-[var(--oc-text)]"
                : "border-[var(--oc-border)] text-[var(--oc-muted)]"
            }`}
          >
            Celular (375 px)
          </button>
        </div>
      </div>

      <div
        className="mx-auto w-full"
        style={{ maxWidth: ancho === "celular" ? 375 : "56rem" }}
      >
        <div
          ref={ref}
          className="rounded-2xl border border-[var(--oc-border)] bg-[var(--oc-surface)] p-3"
          onClick={() => onSeleccionar(null)}
        >
          <div className="relative">
            <PanelConPlantilla plantilla={plantilla} dibujar={dibujar} />
            {/* Capa de interacción: una rejilla GEMELA de la del panel (mismas
                12 columnas y gap) para que cada caja cubra su bloque. */}
            <div className="absolute inset-0 grid grid-cols-12 gap-3">
              {orden.map((b, i) => {
                const elegido = seleccion === b.id;
                return (
                  <div
                    key={b.id}
                    data-bloque-id={b.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`Bloque ${b.tipo} #${b.id}`}
                    className={`min-w-0 ${
                      objetivo === i
                        ? "outline outline-2 outline-dashed outline-[var(--oc-border-active)]"
                        : elegido
                          ? "outline outline-2 outline-[var(--oc-border-active)]"
                          : "outline outline-1 outline-dashed outline-[#b3b3b3]"
                    }`}
                    style={{
                      gridColumn: `span ${b.columnas ?? 12} / span ${b.columnas ?? 12}`,
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSeleccionar(b.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSeleccionar(b.id);
                      }
                    }}
                  />
                );
              })}
            </div>
          </div>
        </div>

        {/* El asa y los botones del bloque elegido, fuera del papel para no
            tapar la vista previa. */}
        {seleccion && (
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              aria-label={`Arrastrar para reordenar ${seleccion}`}
              className="cursor-grab rounded-full border border-[var(--oc-border)] bg-[var(--oc-input)] px-3 py-1.5 text-[11px] font-extrabold text-[var(--oc-text)]"
              onPointerDown={(e) => arrancarReorden(e, seleccion)}
            >
              ≡ Arrastrar para reordenar
            </button>
            <button
              type="button"
              aria-label="Subir el bloque"
              className="rounded-full border border-[var(--oc-border)] bg-[var(--oc-input)] px-3 py-1.5 text-[11px] font-extrabold text-[var(--oc-text)]"
              onClick={() => moverConTeclado(seleccion, -1)}
            >
              ↑
            </button>
            <button
              type="button"
              aria-label="Bajar el bloque"
              className="rounded-full border border-[var(--oc-border)] bg-[var(--oc-input)] px-3 py-1.5 text-[11px] font-extrabold text-[var(--oc-text)]"
              onClick={() => moverConTeclado(seleccion, 1)}
            >
              ↓
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
