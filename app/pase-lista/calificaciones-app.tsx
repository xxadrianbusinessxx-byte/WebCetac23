"use client";

/**
 * calificaciones-app.tsx — pestaña «Calificaciones» de la app de pase de lista.
 *
 * Es la MISMA subida de calificaciones del portal (Materias › Avance, modo
 * configuración), montada con las mismas piezas y sin nada añadido:
 *
 *   MateriaSelector       → elegir la materia
 *   SelectorArchivo       → elegir el Excel o CSV
 *   MateriaMapeoColumnas  → qué columna es cada cosa, y subir
 *
 * Nada de lógica propia: la lista de materias sale de la misma action con el
 * mismo alcance (`actionListarMateriasConNombreVisible`, R-4) y la subida, del
 * mismo asistente que llama a las mismas actions. Si la web cambia, la app
 * cambia con ella; una copia aquí se desincronizaría (R6).
 *
 * Sin cola local: a diferencia del pase de lista, subir calificaciones exige
 * red, igual que en la web.
 */
import { useEffect, useState } from "react";
import { actionListarMateriasConNombreVisible } from "@/app/actions/materias";
import {
  MateriaMapeoColumnas,
  useMateriaMapeo,
} from "@/app/components/materia-mapeo-columnas";
import { MateriaSelector } from "@/app/components/materia-selector";
import { SelectorArchivo } from "@/app/components/ui/selector-archivo";
import type { MateriaConNombreVisible } from "@/lib/escolar/materia/nombres-visibles";

// Una clase y no otro componente `Aviso`: ya hay demasiadas copias (C11, F-UX1).
const AVISO = "rounded-2xl bg-[var(--oc-surface)] p-4 text-sm font-semibold text-[var(--oc-muted)]";

export function CalificacionesApp({ enLinea }: { enLinea: boolean }) {
  const [materias, setMaterias] = useState<MateriaConNombreVisible[] | null>(null);
  const [seleccionada, setSeleccionada] = useState("");
  const [listo, setListo] = useState<string | null>(null);
  const { asistente, abrir, cerrar } = useMateriaMapeo();

  useEffect(() => {
    if (!enLinea) return;
    let vivo = true;
    void actionListarMateriasConNombreVisible()
      .then((m) => {
        if (vivo) setMaterias(m);
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [enLinea]);

  if (!enLinea) {
    return <p className={AVISO}>Subir calificaciones necesita internet. Conéctate y vuelve a esta pestaña.</p>;
  }
  if (materias === null) return <p className={AVISO}>Cargando tus materias…</p>;
  if (materias.length === 0) return <p className={AVISO}>No tienes materias para calificar.</p>;

  const nombreVisible = materias.find((m) => m.idInterno === seleccionada)?.nombreVisible ?? "";

  return (
    <div className="flex flex-col gap-3">
      <MateriaSelector
        materias={materias}
        seleccionada={seleccionada}
        onSeleccionar={(id) => {
          cerrar();
          setListo(null);
          setSeleccionada(id);
        }}
        iniciarColapsado={Boolean(seleccionada)}
      />

      {!seleccionada ? (
        <p className={AVISO}>Elige una materia para subir sus calificaciones.</p>
      ) : asistente ? (
        <MateriaMapeoColumnas
          asistente={asistente}
          onCancelar={cerrar}
          onCompletado={(detalle) => {
            cerrar();
            // El texto es el que ya dio el asistente; no se inventa un «listo».
            setListo(detalle || null);
          }}
        />
      ) : (
        <div className="flex flex-col gap-3 rounded-2xl border border-[var(--oc-border)] bg-[var(--oc-surface)] p-4">
          <p className="text-sm font-extrabold">{nombreVisible || seleccionada}</p>
          {listo && <p className="text-xs font-bold text-[var(--oc-mint)]">{listo}</p>}
          <p className="text-xs font-semibold text-[var(--oc-muted)]">
            Elige el Excel y te preguntaré qué columna es cada cosa antes de subir.
          </p>
          <SelectorArchivo
            accept=".csv,.xlsx,.xls"
            etiqueta="Elegir archivo"
            etiquetaAccesible="Elegir el Excel de calificaciones a subir"
            ayuda="CSV o Excel · se te preguntará qué columna es cada cosa"
            onArchivo={(f) => {
              setListo(null);
              void abrir(f, seleccionada);
            }}
          />
        </div>
      )}
    </div>
  );
}
