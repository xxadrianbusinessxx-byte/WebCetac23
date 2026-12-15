"use client";

/**
 * plantillas-excel-panel.tsx — PROMPT AH (2026-12-15). La plantilla es un Excel
 * literal: se BAJA, se cambia en Excel y se SUBE. No hay editor en la web.
 *
 *   1. Elegir cuál: calificaciones o asistencia; de la escuela (`plantilla.editar`)
 *      o de una materia propia (el maestro, solo las que tiene como dueño activo).
 *   2. Subir → queda como BORRADOR: nadie la ve todavía.
 *   3. Vista previa → cómo la vería un alumno de ejemplo (nunca uno real).
 *   4. Publicar → desde entonces se baja rellenada con el roster y el alumno ve su
 *      fila del Excel que suba el profesor.
 *   5. Restablecer → se borra la de ese nivel y vuelve a regir la de arriba
 *      (materia → escuela → la generada de siempre).
 *
 * Todo lo decide el servidor: este componente no pregunta por el rol.
 */
import { useEffect, useState } from "react";
import {
  actionBajarPlantilla,
  actionEstadoPlantillas,
  actionPlantillasDeMisMaterias,
  actionPublicarPlantilla,
  actionRestablecerPlantilla,
  actionSubirPlantilla,
  actionVistaPreviaPlantilla,
} from "@/app/actions/plantillas-excel";
import type {
  EstadoPlantillas,
  MateriaConPlantilla,
  RecorteAlumno,
} from "@/lib/escolar/excel-vista/hoja-excel-puro";
import { actionAbrirExcelPlantilla, actionGuardarExcelPlantilla } from "@/app/actions/editor-excel";
import EditorExcel from "@/app/components/editor-excel";
import { HojaExcel } from "@/app/components/hoja-excel";
import { SelectorArchivo } from "@/app/components/ui/selector-archivo";

const CLASE_CAJA = "rounded-2xl border border-[var(--oc-border)] bg-[var(--oc-surface)] p-4 sm:p-5";
const CLASE_TITULO = "mb-3 text-[11px] font-extrabold uppercase tracking-wide text-[var(--oc-text)]";
const CLASE_TEXTO = "text-xs font-semibold text-[var(--oc-muted)]";
const CLASE_BOTON =
  "rounded-full border border-[var(--oc-border)] bg-[var(--oc-input)] px-4 py-2 text-[11px] font-extrabold uppercase tracking-wide text-[var(--oc-text)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50";
const CLASE_BOTON_PRINCIPAL =
  "rounded-full bg-[var(--oc-mint)] px-4 py-2 text-[11px] font-extrabold uppercase tracking-wide text-[var(--oc-mint-ink)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50";
const CLASE_ERROR =
  "rounded-xl border border-[var(--oc-alert)]/40 bg-[var(--oc-alert)]/15 px-3 py-2 text-xs font-semibold text-[var(--oc-alert-text)]";
const CLASE_OK = "rounded-xl border border-[var(--oc-ok)]/50 bg-[var(--oc-ok)]/15 px-3 py-2 text-xs font-semibold text-[var(--oc-ok)]";
const CLASE_SELECT =
  "rounded-full border border-[var(--oc-border)] bg-[var(--oc-input)] px-3 py-1.5 text-xs font-semibold text-[var(--oc-text)]";

type Vista = "calificaciones" | "asistencia";
type Clave = { vista: Vista; alcance: "plantel" | "materia"; grupoMateriaId: string };
type Mensaje = { ok: boolean; texto: string } | null;

const ESCUELA = "";

function bajarXlsx(base64: string, nombre: string) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function PlantillasExcelPanel() {
  const [vista, setVista] = useState<Vista>("calificaciones");
  // "" = la de la escuela; si no, el grupo_materia_id de la materia.
  const [nivel, setNivel] = useState<string | null>(null);
  const [materias, setMaterias] = useState<MateriaConPlantilla[] | null>(null);
  const [errorMaterias, setErrorMaterias] = useState<string | null>(null);
  const [respuesta, setRespuesta] = useState<{
    clave: string;
    estado: EstadoPlantillas | null;
    puedeEscuela: boolean;
    error: string | null;
  } | null>(null);
  const [version, setVersion] = useState(0);
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState<Mensaje>(null);
  const [previa, setPrevia] = useState<{ recorte: RecorteAlumno; estado: string } | null>(null);
  const [archivo, setArchivo] = useState<File | null>(null);

  useEffect(() => {
    let vivo = true;
    actionPlantillasDeMisMaterias().then((r) => {
      if (!vivo) return;
      if (r.ok) setMaterias(r.materias);
      else {
        setMaterias([]);
        setErrorMaterias(r.error);
      }
    });
    return () => {
      vivo = false;
    };
  }, []);

  // Sin nivel elegido: la escuela si se puede, si no la primera materia. Se
  // sabe si se puede después de la primera consulta; hasta entonces se pide la
  // de la escuela, que el servidor rechaza a quien no tiene `plantilla.editar`.
  const nivelEfectivo = nivel ?? (respuesta?.puedeEscuela === false && materias?.[0] ? materias[0].grupoMateriaId : ESCUELA);
  const clave: Clave = {
    vista,
    alcance: nivelEfectivo === ESCUELA ? "plantel" : "materia",
    grupoMateriaId: nivelEfectivo,
  };
  const claveTexto = `${clave.vista}|${clave.grupoMateriaId}|${version}`;

  useEffect(() => {
    let vivo = true;
    const pedida = `${vista}|${nivelEfectivo}|${version}`;
    actionEstadoPlantillas({
      vista,
      alcance: nivelEfectivo === ESCUELA ? "plantel" : "materia",
      grupoMateriaId: nivelEfectivo,
    }).then((r) => {
      if (!vivo) return;
      setRespuesta(
        r.ok
          ? { clave: pedida, estado: r.estado, puedeEscuela: r.puedeEscuela, error: null }
          : { clave: pedida, estado: null, puedeEscuela: false, error: r.error },
      );
    });
    return () => {
      vivo = false;
    };
  }, [vista, nivelEfectivo, version]);

  const actual = respuesta?.clave === claveTexto ? respuesta : null;
  const estado = actual?.estado ?? null;
  const delNivel = estado ? (clave.alcance === "plantel" ? estado.escuela : estado.materia) : null;
  const puedeEscuela = respuesta?.puedeEscuela ?? true;

  function cambiar(fn: () => void) {
    fn();
    setMensaje(null);
    setPrevia(null);
    setArchivo(null);
  }

  async function bajar(estadoArchivo: "borrador" | "publicada") {
    setOcupado(true);
    const r = await actionBajarPlantilla({ ...clave, estado: estadoArchivo });
    setOcupado(false);
    if (!r.ok) return setMensaje({ ok: false, texto: r.error });
    bajarXlsx(r.base64, r.nombreArchivo);
  }

  async function subir() {
    if (!archivo) return;
    setOcupado(true);
    const fd = new FormData();
    fd.set("vista", clave.vista);
    fd.set("alcance", clave.alcance);
    fd.set("grupoMateriaId", clave.grupoMateriaId);
    fd.set("archivo", archivo);
    const r = await actionSubirPlantilla(fd);
    setOcupado(false);
    setArchivo(null);
    setPrevia(null);
    setMensaje(
      r.ok
        ? { ok: true, texto: ["Subida como borrador: nadie la ve hasta que la publiques.", ...r.avisos].join(" ") }
        : { ok: false, texto: r.error },
    );
    if (r.ok) setVersion((v) => v + 1);
  }

  async function verPrevia(estadoArchivo: "borrador" | "publicada") {
    setOcupado(true);
    const r = await actionVistaPreviaPlantilla({ ...clave, estado: estadoArchivo });
    setOcupado(false);
    if (!r.ok) return setMensaje({ ok: false, texto: r.error });
    setPrevia({ recorte: r.recorte, estado: estadoArchivo });
    setMensaje(r.avisos.length ? { ok: true, texto: r.avisos.join(" ") } : null);
  }

  async function publicar() {
    setOcupado(true);
    const r = await actionPublicarPlantilla(clave);
    setOcupado(false);
    setPrevia(null);
    setMensaje(r.ok ? { ok: true, texto: "Publicada. Desde ahora es la plantilla que se baja." } : { ok: false, texto: r.error });
    if (r.ok) setVersion((v) => v + 1);
  }

  async function restablecer() {
    setOcupado(true);
    const r = await actionRestablecerPlantilla(clave);
    setOcupado(false);
    setPrevia(null);
    setMensaje(
      r.ok
        ? {
            ok: true,
            texto:
              clave.alcance === "materia"
                ? "Restablecida: vuelve a regir la de la escuela (o la generada, si no hay)."
                : "Restablecida: vuelve a bajarse la plantilla generada de siempre.",
          }
        : { ok: false, texto: r.error },
    );
    if (r.ok) setVersion((v) => v + 1);
  }

  const rige =
    clave.alcance === "materia"
      ? estado?.materia?.publicada
        ? "La de esta materia."
        : estado?.escuela.publicada
          ? "La de la escuela (esta materia no tiene una propia)."
          : "La generada de siempre (CURP · NOMBRE)."
      : estado?.escuela.publicada
        ? "La de la escuela."
        : "La generada de siempre (CURP · NOMBRE).";

  return (
    <div className="flex flex-col gap-4">
      <section className={CLASE_CAJA}>
        <p className={CLASE_TITULO}>Plantilla del alumno</p>
        <ul className={`mb-3 list-disc space-y-1 pl-5 ${CLASE_TEXTO}`}>
          <li>La plantilla es un Excel: se baja, se cambia en Excel (colores, columnas, fórmulas) y se vuelve a subir.</li>
          <li>Necesita una columna con el encabezado CURP: con ella cada alumno ve solo su fila.</li>
          <li>Al subirla queda en borrador. Revisa la vista previa y publícala.</li>
        </ul>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-wide text-[var(--oc-muted)]">
            Plantilla
            <select className={CLASE_SELECT} value={vista} onChange={(e) => cambiar(() => setVista(e.target.value as Vista))}>
              <option value="calificaciones">Calificaciones</option>
              <option value="asistencia">Asistencia</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-wide text-[var(--oc-muted)]">
            De
            <select className={CLASE_SELECT} value={nivelEfectivo} onChange={(e) => cambiar(() => setNivel(e.target.value))}>
              {puedeEscuela && <option value={ESCUELA}>Toda la escuela</option>}
              {(materias ?? []).map((m) => (
                <option key={m.grupoMateriaId} value={m.grupoMateriaId}>
                  {m.materia} · {m.grupo}
                </option>
              ))}
            </select>
          </label>
        </div>
        {errorMaterias && !puedeEscuela && <p className={`mt-3 ${CLASE_ERROR}`}>{errorMaterias}</p>}
        {materias && materias.length === 0 && !puedeEscuela && !errorMaterias && (
          <p className={`mt-3 ${CLASE_TEXTO}`}>
            No tienes materias asignadas como dueño en este ciclo. Pídele al técnico que te las asigne.
          </p>
        )}
      </section>

      {actual?.error && <p className={CLASE_ERROR}>{actual.error}</p>}
      {!actual && <p className={CLASE_TEXTO}>Consultando la plantilla…</p>}
      {estado?.sinTabla && <p className={CLASE_ERROR}>Las plantillas aún no están instaladas en la base de datos.</p>}

      {estado && !estado.sinTabla && (
        <section className={CLASE_CAJA}>
          <p className={CLASE_TITULO}>Estado</p>
          <p className={CLASE_TEXTO}>Hoy se baja: {rige}</p>
          <ul className={`mt-2 space-y-1 ${CLASE_TEXTO}`}>
            <li>
              Publicada: {delNivel?.publicada ? delNivel.publicada.nombre : "ninguna"}
              {delNivel?.publicada && (
                <span className="ml-2 inline-flex gap-2">
                  <button type="button" className={CLASE_BOTON} disabled={ocupado} onClick={() => void bajar("publicada")}>
                    Bajar
                  </button>
                  <button type="button" className={CLASE_BOTON} disabled={ocupado} onClick={() => void verPrevia("publicada")}>
                    Vista previa
                  </button>
                </span>
              )}
            </li>
            <li>
              Borrador: {delNivel?.borrador ? delNivel.borrador.nombre : "ninguno"}
              {delNivel?.borrador && (
                <span className="ml-2 inline-flex gap-2">
                  <button type="button" className={CLASE_BOTON} disabled={ocupado} onClick={() => void verPrevia("borrador")}>
                    Vista previa
                  </button>
                  <button type="button" className={CLASE_BOTON_PRINCIPAL} disabled={ocupado} onClick={() => void publicar()}>
                    Publicar
                  </button>
                </span>
              )}
            </li>
          </ul>
          {!delNivel?.publicada && !delNivel?.borrador && (
            <p className={`mt-2 ${CLASE_TEXTO}`}>
              Para empezar, edítala aquí en la web (abre con CURP y NOMBRE) o baja la plantilla de siempre desde{" "}
              {vista === "asistencia" ? "Materias › Asistencia" : "Materias › Asistencia (plantilla de materia)"}, cámbiala en
              Excel y súbela aquí.
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <EditorExcel
              titulo={`Plantilla de ${vista} · ${clave.alcance === "plantel" ? "toda la escuela" : "materia"} · al guardar queda como borrador`}
              etiqueta="Editar en la web"
              className={CLASE_BOTON_PRINCIPAL}
              deshabilitado={ocupado}
              abrir={() => actionAbrirExcelPlantilla(clave)}
              guardar={actionGuardarExcelPlantilla}
              campos={{ vista: clave.vista, alcance: clave.alcance, grupoMateriaId: clave.grupoMateriaId }}
              alGuardar={() => setVersion((n) => n + 1)}
            />
            <SelectorArchivo
              accept=".xlsx"
              onArchivo={(f) => setArchivo(f)}
              disabled={ocupado}
              etiqueta="Elegir el Excel"
              nombreArchivo={archivo?.name ?? null}
              ayuda=".xlsx · hasta 2 MB"
            />
            <button type="button" className={CLASE_BOTON_PRINCIPAL} disabled={!archivo || ocupado} onClick={() => void subir()}>
              {ocupado ? "Trabajando…" : "Subir como borrador"}
            </button>
            {(delNivel?.publicada || delNivel?.borrador) && (
              <button type="button" className={CLASE_BOTON} disabled={ocupado} onClick={() => void restablecer()}>
                Restablecer
              </button>
            )}
          </div>
        </section>
      )}

      {mensaje && <p className={mensaje.ok ? CLASE_OK : CLASE_ERROR}>{mensaje.texto}</p>}

      {previa && (
        <section className={CLASE_CAJA}>
          <p className={CLASE_TITULO}>
            Vista previa ({previa.estado}) · así la vería un alumno de ejemplo
          </p>
          <HojaExcel recorte={previa.recorte} etiqueta="la vista previa de la plantilla" />
        </section>
      )}
    </div>
  );
}
