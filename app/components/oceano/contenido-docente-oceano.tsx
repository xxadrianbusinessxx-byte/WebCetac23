"use client";

/**
 * contenido-docente-oceano.tsx — monta las piezas REALES de las pestañas que
 * comparten maestro y directivo en el shell Océano.
 *
 * Traduce el id de pieza que decide `lib/navegacion/contenido-docente.ts` a un
 * componente React. Aquí NO se decide qué hueco lleva qué: eso vive en el
 * módulo puro, y este archivo solo pinta.
 *
 * Los cuatro componentes que monta ya existían y funcionan; esta fase los
 * reubica y no cambia ni una firma. El ALCANCE —qué materias ve un maestro—
 * lo resuelve el servidor (R-4), así que la lista llega ya filtrada y esta
 * pantalla nunca pide «todo el catálogo».
 */
import { useCallback, useEffect, useState } from "react";
import { actionObtenerVistaMateria } from "@/app/actions/escolar";
import { DocumentosPanel } from "@/app/components/documentos-panel";
import { MensajesInternosPanel } from "@/app/components/mensajes-internos-panel";
import { AsistenciasPanel } from "@/app/components/asistencias-panel";
import { BuscadorAlumnoProfesor } from "@/app/components/buscador-alumno-profesor";
import { CalendarioEscolarPanel } from "@/app/components/calendario-escolar-panel";
import {
  JustificacionesAdmin,
  JustificacionesProfesor,
} from "@/app/components/justificaciones-admin";
import {
  MateriaMapeoColumnas,
  useMateriaMapeo,
} from "@/app/components/materia-mapeo-columnas";
import { MateriaSelector } from "@/app/components/materia-selector";
import { MateriaTablaVistaPanel } from "@/app/components/materia-tabla-vista";
import { PlantillasMateriasPanel } from "@/app/components/plantillas-materias-panel";
import { SelectorArchivo } from "@/app/components/ui/selector-archivo";
import { esModoConfiguracion, type PiezaDocente } from "@/lib/navegacion/contenido-docente";
import type { MateriaConNombreVisible } from "@/lib/escolar/materia/nombres-visibles";
import type { MateriaTablaVista } from "@/lib/escolar/types";

/** Datos ya resueltos por el servidor. Ninguno se consulta desde aquí. */
export type DatosDocenteOceano = {
  /** Catálogo YA filtrado por el servidor según R-4. */
  materias: readonly MateriaConNombreVisible[];
  /** Identidad de presentación; la real la resuelve el servidor. */
  profesorClave: string;
  nombreProfesor: string;
  /**
   * ¿Puede resolver justificaciones? Lo decide el SERVIDOR con la misma
   * `puede()` de la matriz, y llega ya resuelto. El componente no pregunta por
   * el rol: si preguntara, habría dos sitios decidiendo permisos.
   *
   * Es una capacidad que solo tiene el directivo (`justificacion.resolver`), y
   * por eso el mismo hueco —Calendario/Asistencias › Asistencias— enseña el
   * buscador a los dos roles y añade el panel de aprobación solo a quien puede
   * aprobar.
   */
  puedeResolverJustificaciones: boolean;
  /** ¿Puede ENVIAR un justificante desde el calendario del alumno? Hoy solo el
   *  directivo de este frame (`justificacion.solicitar`); el profesor no. */
  puedeSolicitarJustificaciones: boolean;
  /** ¿Recibe las justificaciones del padre y justifica materias de ese día?
   *  (`justificacion.justificar_clase`, el profesor). */
  puedeJustificarClase: boolean;
  /** Nombre del ciclo en curso, para que el calendario abra donde toca. Puede
   *  venir vacío si no hay operativo: el panel cae entonces al primero de la
   *  lista, que es lo que ya hacía. */
  cicloOperativo: string;
};

function Aviso({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-2xl border border-[var(--oc-border)] bg-[var(--oc-surface)] px-4 py-3 text-xs font-semibold text-[var(--oc-muted)]">
      {children}
    </p>
  );
}

export function ContenidoDocenteOceano({
  pieza,
  modo,
  datos,
}: {
  pieza: PiezaDocente;
  modo: string | null;
  datos: DatosDocenteOceano;
}) {
  const [seleccionada, setSeleccionada] = useState("");
  const [vista, setVista] = useState<MateriaTablaVista | null>(null);
  const [cargando, setCargando] = useState(false);
  const { asistente, abrir, cerrar } = useMateriaMapeo();

  const refrescar = useCallback((idInterno: string) => {
    // Los `setState` van dentro de los callbacks de la promesa, nunca en la fase
    // síncrona del efecto: ahí fuerzan un render en cascada antes del dato
    // (regla `react-hooks/set-state-in-effect`). Mismo patrón que
    // `buscador-alumno-profesor.tsx` y `horario-escolar-panel.tsx`.
    if (!idInterno) return Promise.resolve().then(() => setVista(null));
    return Promise.resolve()
      .then(() => setCargando(true))
      // Misma action que usa /profesor. El maestro no pasa curp: el alcance por
      // fila solo aplica al alumno y al tutor.
      .then(() => actionObtenerVistaMateria(idInterno))
      .then((v) => {
        setVista(v);
        setCargando(false);
      });
  }, []);

  // Solo el hueco de calificaciones necesita la vista: los demás no disparan
  // ninguna consulta al montarse.
  useEffect(() => {
    if (pieza !== "materia-avance") return;
    void refrescar(seleccionada);
  }, [pieza, seleccionada, refrescar]);

  if (pieza === "asistencia-alumnos") {
    return (
      <div className="flex flex-col gap-6">
        <BuscadorAlumnoProfesor
          profesorClave={datos.profesorClave}
          permitirJustificacion={datos.puedeSolicitarJustificaciones}
        />
        {/* Solicitudes de justificación del padre. El directivo las acepta
            (día completo) o rechaza; el profesor justifica solo materias de
            ese día. Cada panel sale de su capacidad, no del rol. */}
        {datos.puedeResolverJustificaciones ? <JustificacionesAdmin /> : null}
        {datos.puedeJustificarClase ? <JustificacionesProfesor /> : null}
      </div>
    );
  }

  if (pieza === "materia-asistencia") {
    return <AsistenciasPanel nombreProfesor={datos.nombreProfesor} />;
  }

  // PROMPT AG (decisión 9): el profesor diseña la plantilla de calificaciones
  // de sus materias. Autocontenido: pide su lista al servidor y no usa el
  // selector de materia (el editor lleva su propia materia por fila).
  if (pieza === "materia-plantilla") {
    return <PlantillasMateriasPanel />;
  }

  if (pieza === "materia-recursos") {
    // Mismo panel que Contenido › Documentos; cambia el ámbito, no el permiso.
    return <DocumentosPanel materiaInterna={seleccionada || undefined} />;
  }

  if (pieza === "mensajes-internos") {
    return <MensajesInternosPanel />;
  }

  if (pieza === "calendario-escolar") {
    // Mismo panel que usa el técnico, en modo lectura: se ve el mes con sus
    // días marcados y se puede consultar cada uno, pero no se dibuja nada que
    // llame a una action de escritura.
    return (
      <CalendarioEscolarPanel cicloInicial={datos.cicloOperativo || undefined} soloLectura />
    );
  }

  // pieza === "materia-avance": catálogo a la izquierda, contenido a la derecha.
  const nombreVisible =
    datos.materias.find((m) => m.idInterno === seleccionada)?.nombreVisible ?? "";

  return (
    <div className="flex flex-col gap-4 lg:flex-row">
      <MateriaSelector
        materias={datos.materias}
        seleccionada={seleccionada}
        onSeleccionar={setSeleccionada}
        iniciarColapsado={datos.materias.length > 30}
        className="lg:w-80 lg:shrink-0"
      />

      <div className="flex min-h-[16rem] flex-1 flex-col gap-3 rounded-2xl border border-[var(--oc-border)] bg-[var(--oc-surface)] p-4">
        {!seleccionada ? (
          <Aviso>Elige una materia del catálogo para ver su avance.</Aviso>
        ) : esModoConfiguracion(modo) ? (
          asistente ? (
            <MateriaMapeoColumnas
              asistente={asistente}
              onCancelar={cerrar}
              onCompletado={() => {
                cerrar();
                void refrescar(seleccionada);
              }}
            />
          ) : (
            <>
              <Aviso>
                La configuración de columnas se abre con el archivo que vas a
                subir: elige el Excel y te preguntaré qué columna es cada cosa.
              </Aviso>
              {/* 2026-11-17 — la MISMA pieza que usa la subida de asistencia
                  (`ui/selector-archivo.tsx`). Antes el `input` iba `hidden`, que
                  lo dejaba fuera del tabulador: con teclado no se llegaba. */}
              <SelectorArchivo
                accept=".csv,.xlsx,.xls"
                etiqueta="Elegir archivo"
                etiquetaAccesible="Elegir el Excel de calificaciones a subir"
                ayuda="CSV o Excel · se te preguntará qué columna es cada cosa"
                onArchivo={(f) => void abrir(f, seleccionada)}
              />
            </>
          )
        ) : cargando ? (
          <Aviso>Cargando el avance de {nombreVisible}…</Aviso>
        ) : (
          <MateriaTablaVistaPanel
            vista={vista}
            materiaNombre={nombreVisible || seleccionada}
            mostrarDetalleColumnas
          />
        )}
      </div>
    </div>
  );
}
