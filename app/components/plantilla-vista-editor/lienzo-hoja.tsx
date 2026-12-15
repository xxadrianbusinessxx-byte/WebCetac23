"use client";

/**
 * lienzo-hoja.tsx — el lienzo de HOJA del editor (decisión 10): la hoja de
 * papel dibujada por `HojaConPlantilla` en modo edición, más una capa de
 * interacción: clic para elegir bloque, arrastre para mover (un paso al
 * soltar), 8 asas para redimensionar y la rejilla de 1 % siempre visible.
 * Flechas = 1 % y Shift+flechas = 5 % lo maneja el editor (`index.tsx`).
 *
 * Sin dependencias nuevas: Pointer Events nativos con `setPointerCapture`.
 */
import { useRef } from "react";
import {
  ordenDeLectura,
  type Bloque,
  type Caja,
  type PlantillaVista,
} from "@/lib/escolar/plantilla/plantilla-vista-puro";
import { HojaConPlantilla } from "@/app/components/plantilla-vista/render-hoja";

type Asa = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

const ASAS: { asa: Asa; style: React.CSSProperties; etiqueta: string }[] = [
  { asa: "nw", etiqueta: "Redimensionar arriba-izquierda", style: { left: "-0.6%", top: "-6%", cursor: "nwse-resize" } },
  { asa: "n", etiqueta: "Redimensionar arriba", style: { left: "47%", top: "-6%", cursor: "ns-resize" } },
  { asa: "ne", etiqueta: "Redimensionar arriba-derecha", style: { right: "-0.6%", top: "-6%", cursor: "nesw-resize" } },
  { asa: "e", etiqueta: "Redimensionar derecha", style: { right: "-0.6%", top: "40%", cursor: "ew-resize" } },
  { asa: "se", etiqueta: "Redimensionar abajo-derecha", style: { right: "-0.6%", bottom: "-6%", cursor: "nwse-resize" } },
  { asa: "s", etiqueta: "Redimensionar abajo", style: { left: "47%", bottom: "-6%", cursor: "ns-resize" } },
  { asa: "sw", etiqueta: "Redimensionar abajo-izquierda", style: { left: "-0.6%", bottom: "-6%", cursor: "nesw-resize" } },
  { asa: "w", etiqueta: "Redimensionar izquierda", style: { left: "-0.6%", top: "40%", cursor: "ew-resize" } },
];

export function LienzoHoja({
  plantilla,
  datos,
  seleccion,
  onSeleccionar,
  onMover,
  onRedimensionar,
}: {
  plantilla: PlantillaVista;
  datos: unknown;
  seleccion: string | null;
  onSeleccionar: (id: string | null) => void;
  onMover: (id: string, x: number, y: number) => void;
  onRedimensionar: (id: string, caja: Caja) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  // El punto del puntero, en % de la hoja.
  const pct = (e: React.PointerEvent): { x: number; y: number } | null => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return null;
    return {
      x: ((e.clientX - rect.left) / rect.width) * 100,
      y: ((e.clientY - rect.top) / rect.height) * 100,
    };
  };

  const arrancarMover = (e: React.PointerEvent<HTMLElement>, b: Bloque) => {
    if (!b.caja) return;
    e.stopPropagation();
    onSeleccionar(b.id);
    const inicio = pct(e);
    if (!inicio) return;
    const cajaOriginal = { ...b.caja };
    const objetivo = e.currentTarget;
    objetivo.setPointerCapture(e.pointerId);
    const alMover = (ev: Event) => {
      void ev;
    };
    const alSoltar = (ev: PointerEvent) => {
      objetivo.removeEventListener("pointermove", alMover);
      objetivo.removeEventListener("pointerup", alSoltar);
      const fin = pct(ev as unknown as React.PointerEvent);
      if (!fin) return;
      const dx = fin.x - inicio.x;
      const dy = fin.y - inicio.y;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return; // fue un clic, no un arrastre
      onMover(b.id, cajaOriginal.x + dx, cajaOriginal.y + dy);
    };
    objetivo.addEventListener("pointermove", alMover);
    objetivo.addEventListener("pointerup", alSoltar);
  };

  const arrancarRedimensionar = (e: React.PointerEvent<HTMLElement>, b: Bloque, asa: Asa) => {
    if (!b.caja) return;
    e.stopPropagation();
    e.preventDefault();
    const inicio = pct(e);
    if (!inicio) return;
    const cajaOriginal = { ...b.caja };
    const objetivo = e.currentTarget.parentElement ?? e.currentTarget;
    objetivo.setPointerCapture(e.pointerId);
    const alSoltar = (ev: PointerEvent) => {
      objetivo.removeEventListener("pointerup", alSoltar);
      const fin = pct(ev as unknown as React.PointerEvent);
      if (!fin) return;
      let { x, y, ancho, alto } = cajaOriginal;
      const dx = fin.x - inicio.x;
      const dy = fin.y - inicio.y;
      if (asa.includes("e")) ancho = cajaOriginal.ancho + dx;
      if (asa.includes("s")) alto = cajaOriginal.alto + dy;
      if (asa.includes("w")) {
        ancho = cajaOriginal.ancho - dx;
        x = cajaOriginal.x + dx;
      }
      if (asa.includes("n")) {
        alto = cajaOriginal.alto - dy;
        y = cajaOriginal.y + dy;
      }
      onRedimensionar(b.id, { x, y, ancho, alto });
    };
    objetivo.addEventListener("pointerup", alSoltar);
  };

  return (
    <div
      ref={ref}
      className="relative mx-auto w-full max-w-4xl shadow-lg [container-type:inline-size]"
      onClick={() => onSeleccionar(null)}
      role="presentation"
      style={{
        aspectRatio: "11 / 8.5",
        backgroundImage:
          "linear-gradient(to right, rgba(0,0,0,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(0,0,0,0.06) 1px, transparent 1px)",
        backgroundSize: "1% 1%",
      }}
    >
      {/* El papel. Los bloques no toman eventos: la capa de arriba manda. */}
      <div className="pointer-events-none absolute inset-0">
        <HojaConPlantilla plantilla={plantilla} datos={datos} modoEdicion />
      </div>

      {/* Capa de interacción, caja por caja. */}
      <div className="absolute inset-0">
        {ordenDeLectura(plantilla.bloques).map((b) => {
          if (!b.caja) return null;
          const elegido = seleccion === b.id;
          return (
            <div
              key={b.id}
              data-bloque-id={b.id}
              role="button"
              tabIndex={0}
              aria-label={`Bloque ${b.tipo} #${b.id}`}
              className={`absolute cursor-move ${elegido ? "outline outline-2 outline-[var(--oc-border-active)]" : "outline outline-1 outline-dashed outline-[#b3b3b3]"}`}
              style={{
                left: `${b.caja.x}%`,
                top: `${b.caja.y}%`,
                width: `${b.caja.ancho}%`,
                height: `${b.caja.alto}%`,
                zIndex: b.capa ?? 0,
              }}
              onPointerDown={(e) => arrancarMover(e, b)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSeleccionar(b.id);
                }
              }}
            >
              {elegido &&
                ASAS.map(({ asa, style, etiqueta }) => (
                  <button
                    key={asa}
                    type="button"
                    aria-label={etiqueta}
                    className="absolute h-2.5 w-2.5 rounded-sm border border-[var(--oc-border-active)] bg-white"
                    style={style}
                    onPointerDown={(e) => arrancarRedimensionar(e, b, asa)}
                  />
                ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
