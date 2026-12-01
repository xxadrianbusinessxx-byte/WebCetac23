"use client";

/**
 * contenido-directivo-oceano.tsx — monta las piezas de las dos pestañas que
 * son EXCLUSIVAS del directivo: Grupos/Boleta y Administración escolar.
 *
 * Las otras dos —Materias y Calendario/Asistencias— las sirve
 * `contenido-docente-oceano.tsx`, porque en el mapa son el MISMO objeto de
 * pestaña que las del maestro. Aquí no se duplican (R6).
 *
 * Grupos/Boleta › Boleta (PROMPT X, 2026-10-24) ya no sube nada: es el panel de
 * activación de la boleta generada (`BoletasActivacionPanel`). «Grupo» sigue
 * enseñando el registro de calificaciones del grupo.
 *
 * De Administración escolar, los cinco apartados operan. Alumnos / Tutores
 * (PROMPT U, 2026-10-01) es el perfil del alumno elegido en el buscador, con
 * las MISMAS piezas que el alumno y Administración escolar: no hay aquí una
 * segunda versión de ninguna pantalla.
 */
import { useCallback, useState } from "react";
import { actionObtenerVistaRegistro } from "@/app/actions/escolar";
import { MateriaTablaVistaPanel } from "@/app/components/materia-tabla-vista";
import {
  AdministracionPanel,
  type PantallaAdministracion,
} from "@/app/components/administracion-panel";
import { PortadaMediosPanel } from "@/app/components/portada-medios-panel";
import { ConstanciaPorCurpPanel } from "@/app/components/constancia-por-curp-panel";
import { SeguimientoMedicoExcelPanel } from "@/app/components/seguimiento-medico-excel-panel";
import { BoletasActivacionPanel } from "@/app/components/boletas-activacion-panel";
import { AvisoBuscarAlumno } from "./buscador-expediente-oceano";
import { ContenidoAlumnoOceano, type DatosAlumnoOceano } from "./contenido-alumno-oceano";
import {
  claveDeGrupo,
  etiquetaGrupo,
  facetasDisponibles,
  FILTRO_AMBITO_VACIO,
  grupoCoincideAmbito,
  gruposDelCatalogo,
  type FiltroAmbito,
} from "@/lib/escolar/materia/facetas-materia";
import type { MateriaConNombreVisible } from "@/lib/escolar/materia/nombres-visibles";
import { vistaAlumnosTutores, type PiezaDirectivo } from "@/lib/navegacion/contenido-directivo";
import type { MateriaTablaVista } from "@/lib/escolar/types";

export type DatosDirectivoOceano = {
  /** Mismo catálogo que el docente: de aquí salen grado, grupo y carrera. */
  materias: readonly MateriaConNombreVisible[];
  /**
   * PROMPT U — el expediente del alumno elegido en el buscador de Alumnos /
   * Tutores, resuelto por el servidor (`actionObtenerPerfilAlumno`). null =
   * ninguno abierto.
   */
  alumno: DatosAlumnoOceano | null;
};

function Aviso({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-2xl border border-[var(--oc-border)] bg-[var(--oc-surface)] px-4 py-3 text-xs font-semibold text-[var(--oc-muted)]">
      {children}
    </p>
  );
}

/** Selector de ámbito. Reutiliza `facetas-materia`: las tres listas salen del
 *  catálogo que el servidor ya devolvió, no de una consulta nueva. */
function SelectorAmbito({
  materias,
  filtro,
  onFiltro,
}: {
  materias: readonly MateriaConNombreVisible[];
  filtro: FiltroAmbito;
  onFiltro: (f: FiltroAmbito) => void;
}) {
  const facetas = facetasDisponibles(materias);
  const campos: [keyof FiltroAmbito, string, string[]][] = [
    ["grado", "Grado", facetas.grados],
    ["grupo", "Grupo", facetas.grupos],
    ["carrera", "Carrera", facetas.carreras],
  ];
  return (
    <div className="mb-4 flex flex-wrap gap-3">
      {campos.map(([clave, rotulo, valores]) => (
        <select
          key={clave}
          value={filtro[clave] ?? ""}
          onChange={(e) => onFiltro({ ...filtro, [clave]: e.target.value || null })}
          className="rounded-lg border border-[var(--oc-border)] bg-[var(--oc-input)] px-4 py-2 text-sm text-[var(--oc-text)] outline-none focus:border-[var(--oc-border-active)]"
        >
          <option value="">{rotulo}</option>
          {valores.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      ))}
    </div>
  );
}

export function ContenidoDirectivoOceano({
  pieza,
  modo = null,
  datos,
}: {
  pieza: PiezaDirectivo;
  /** Modo activo de la barra de modo. Las pantallas de Administración lo usan
   *  para elegir sub-vista (crear vs listar, pendientes vs programadas). */
  modo?: string | null;
  datos: DatosDirectivoOceano;
}) {
  const [filtro, setFiltro] = useState<FiltroAmbito>(FILTRO_AMBITO_VACIO);
  const [registro, setRegistro] = useState("");
  /** Lo que el usuario eligió («1RO A · MECATRONICA»), no el nombre técnico de
   *  la tabla. El rótulo tiene que hablar del grupo, que es lo que se pidió. */
  const [rotulo, setRotulo] = useState("");
  const [vista, setVista] = useState<MateriaTablaVista | null>(null);
  const [cargando, setCargando] = useState(false);

  const abrir = useCallback(async (nombre: string, comoSeLlama = "") => {
    setRegistro(nombre);
    setRotulo(comoSeLlama);
    if (!nombre) return setVista(null);
    setCargando(true);
    // Fase 4.1 cerró el alcance de esta action: alumno y tutor quedan negados,
    // maestro y directivo la reciben igual que antes. Ya se puede poner en
    // pantalla sin arrastrar la fuga.
    const v = await actionObtenerVistaRegistro(nombre);
    setVista(v);
    setCargando(false);
  }, []);

  // El apartado activo manda: cuando `pieza` cambia, la selección se reinicia
  // DURANTE el render (patrón «ajustar estado al cambiar una prop» de React), sin
  // efecto que lo sincronice. El filtro se conserva a propósito entre apartados.
  const [piezaDeSeleccion, setPiezaDeSeleccion] = useState(pieza);
  if (piezaDeSeleccion !== pieza) {
    setPiezaDeSeleccion(pieza);
    setRegistro("");
    setRotulo("");
    setVista(null);
  }

  // Las cuatro pantallas de Administración escolar. Cada una trae su propio
  // estado y sus propias actions: este archivo solo elige cuál montar.
  const ADMIN: Partial<Record<typeof pieza, PantallaAdministracion>> = {
    "admin-reportes": "reportes",
    "admin-citas": "citas",
    "admin-buzon": "buzon",
  };
  const pantallaAdmin = ADMIN[pieza];
  if (pantallaAdmin) {
    return <AdministracionPanel pantalla={pantallaAdmin} modo={modo} />;
  }

  // Recursos administrativos: la constancia de estudios, directa por CURP.
  if (pieza === "constancia-directa") {
    return <ConstanciaPorCurpPanel />;
  }

  // 2026-11-30 — el seguimiento médico por Excel: el mismo panel que
  // Administración escolar. Cada action exige `alumno.importar_seguimiento_medico`.
  if (pieza === "seguimiento-medico-excel") {
    return <SeguimientoMedicoExcelPanel modo={modo} />;
  }

  // Configuración → Video e imágenes: la portada pública (PROMPT N), la misma
  // pieza que monta el técnico. Cada acción exige `noticia.publicar` en el servidor.
  if (pieza === "portada-medios") {
    return <PortadaMediosPanel />;
  }

  // Alumnos / Tutores (PROMPT U): el perfil del alumno elegido en el buscador.
  // Qué se monta en cada modo lo decide `vistaAlumnosTutores`; nada de
  // asistencias ni calificaciones. Cada pieza pide sus datos a su action, que
  // vuelve a decidir SOBRE QUIÉN con `resolverAccesoAlumno`.
  if (pieza === "alumnos-tutores") {
    const alumno = datos.alumno;
    if (!alumno) return <AvisoBuscarAlumno />;
    const vista = vistaAlumnosTutores(modo);
    const elegido = { curp: alumno.curp, nombre: alumno.nombre };
    if (vista.tipo === "reportes") {
      return <AdministracionPanel pantalla="reportes" modo="Reportes" alumno={elegido} />;
    }
    if (vista.tipo === "citas") {
      return <AdministracionPanel pantalla="citas" modo={null} alumno={elegido} />;
    }
    // Sin justificar desde aquí: este apartado consulta, no envía justificantes.
    // `key` por CURP: al cambiar de alumno, lo que se estaba editando del
    // anterior no se queda en pantalla bajo el nombre del nuevo.
    return (
      <ContenidoAlumnoOceano
        key={alumno.curp}
        pieza={vista.pieza}
        modo={null}
        permitirJustificacion={false}
        datos={alumno}
      />
    );
  }

  // Grupos/Boleta › Boleta (PROMPT X): activar la boleta de un parcial y
  // consultar la de un alumno. Qué vista va en cada modo lo decide `vistaBoletas`.
  if (pieza === "boletas-directivo") {
    return <BoletasActivacionPanel modo={modo} />;
  }

  // Grupos/Boleta › Grupo filtra por GRUPO, no por materia: aquí se abre el
  // registro de «1RO A MECATRONICA», no el de una asignatura suelta. Esa es toda
  // la diferencia con la pestaña Materias. La boleta ya no se sube aquí: la arma
  // el sistema (PROMPT X).
  const grupos = gruposDelCatalogo(datos.materias).filter((g) =>
    grupoCoincideAmbito(g, filtro),
  );

  return (
    <div className="flex flex-col gap-4">
      <SelectorAmbito materias={datos.materias} filtro={filtro} onFiltro={setFiltro} />

      {!registro ? (
        <>
          {grupos.length === 0 ? (
            <Aviso>No hay grupos para ese ámbito.</Aviso>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {grupos.map((g) => (
                <button
                  key={g.clave}
                  type="button"
                  // El registro de un grupo es el de su primera materia: es la
                  // tabla física donde vive la hoja de ese grupo, y se dice en
                  // el aviso en vez de fingir otra cosa.
                  onClick={() => {
                    const primera = datos.materias.find(
                      (m) => claveDeGrupo(m) === g.clave,
                    );
                    if (primera) void abrir(primera.idInterno, etiquetaGrupo(g));
                  }}
                  className="rounded-lg border border-[var(--oc-border)] bg-[var(--oc-input)] p-4 text-left transition hover:brightness-110"
                >
                  <p className="text-base font-bold text-[var(--oc-text)]">{etiquetaGrupo(g)}</p>
                  <p className="mt-1 text-xs text-[var(--oc-muted)]">
                    {g.materias} {g.materias === 1 ? "materia" : "materias"} · ver su registro
                  </p>
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="flex flex-col gap-3 rounded-2xl border border-[var(--oc-border)] bg-[var(--oc-surface)] p-4">
          <button
            type="button"
            onClick={() => void abrir("")}
            className="w-fit rounded-full border border-[var(--oc-border)] bg-[var(--oc-input)] px-4 py-1.5 text-[11px] font-bold uppercase tracking-wide text-[var(--oc-text)] transition hover:brightness-110"
          >
            ← Volver a los grupos
          </button>
          {cargando ? (
            <Aviso>Cargando el registro…</Aviso>
          ) : (
            <>
              {/* El registro que se abre es el de una materia del grupo: es la
                  tabla física que hoy existe. Se dice cuál. */}
              <Aviso>
                Grupo {rotulo}. Se está leyendo el registro «{registro}».
              </Aviso>
              <MateriaTablaVistaPanel
                vista={vista}
                materiaNombre={rotulo || registro}
                mostrarDetalleColumnas
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}
