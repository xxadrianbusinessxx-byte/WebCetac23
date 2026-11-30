"use client";

/**
 * seguimiento-medico-excel-panel.tsx — Administración escolar › Carga por
 * Excel › Seguimiento médico (2026-11-30).
 *
 *   «Descargar plantilla»  los alumnos del ciclo con CURP y nombre y una columna
 *                          por etiqueta, en uno de tres formatos.
 *   «Subir Excel»          1. elegir el archivo → el navegador lo lee con SheetJS
 *                             y manda solo la cuadrícula; el servidor lo revisa
 *                             (`seguimiento-medico-importar-puro`). NO escribe.
 *                          2. «Aplicar» → confirmar → el servidor lo vuelve a
 *                             revisar y escribe, con historial.
 *
 * Leer no es decidir: qué es cada columna y cada celda lo decide el servidor.
 */
import { useState } from "react";
import {
  actionAplicarSeguimientoMedico,
  actionDescargarPlantillaSeguimientoMedico,
  actionPrevisualizarSeguimientoMedico,
} from "@/app/actions/seguimiento-medico";
import { SelectorArchivo } from "@/app/components/ui/selector-archivo";
import type { ResultadoImportacionMedica } from "@/lib/escolar/alumno/seguimiento-medico-importar";
import {
  FORMATOS_PLANTILLA_MEDICA,
  PALABRA_BORRAR,
  ROTULO_FORMATO_PLANTILLA,
  type CeldaLibro,
  type FormatoPlantillaMedica,
  type HojaLibro,
  type PrevisualizacionMedica,
} from "@/lib/escolar/alumno/seguimiento-medico-importar-puro";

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

/** Cada hoja como cuadrícula de valores, sin las filas y columnas vacías del final. */
async function leerHojasMedicas(archivo: File): Promise<HojaLibro[]> {
  const XLSX = await import("xlsx");
  const libro = XLSX.read(await archivo.arrayBuffer(), { type: "array" });
  return libro.SheetNames.map((nombre) => {
    const crudas = XLSX.utils.sheet_to_json<unknown[]>(libro.Sheets[nombre], { header: 1, raw: true, defval: null, blankrows: true });
    const celda = (v: unknown): CeldaLibro =>
      v === null || v === undefined ? null : typeof v === "number" || typeof v === "boolean" ? v : String(v);
    const filas = crudas.map((f) => (f ?? []).map(celda));
    let alto = 0;
    let ancho = 0;
    filas.forEach((f, i) => {
      const ultima = f.findLastIndex((c) => c !== null && String(c).trim() !== "");
      if (ultima >= 0) {
        alto = i + 1;
        ancho = Math.max(ancho, ultima + 1);
      }
    });
    return { nombre, celdas: filas.slice(0, alto).map((f) => f.slice(0, ancho)) };
  });
}

function bajarXlsx(base64: string, nombre: string) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(url);
}

export function SeguimientoMedicoExcelPanel({ modo }: { modo: string | null }) {
  return (modo ?? "").startsWith("Descargar") ? <PlantillaMedicaDescarga /> : <SubidaMedicaExcel />;
}

function PlantillaMedicaDescarga() {
  const [formato, setFormato] = useState<FormatoPlantillaMedica>("por-grupo");
  const [bajando, setBajando] = useState(false);
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);

  async function bajar() {
    setBajando(true);
    setMensaje(null);
    const r = await actionDescargarPlantillaSeguimientoMedico({ formato });
    setBajando(false);
    if (!r.ok) return setMensaje({ ok: false, texto: r.error });
    bajarXlsx(r.base64, r.nombreArchivo);
    setMensaje({
      ok: true,
      texto: `Plantilla descargada: ${r.alumnos} alumnos en ${r.hojas} ${r.hojas === 1 ? "hoja" : "hojas"}.`,
    });
  }

  return (
    <section className={CLASE_CAJA}>
      <p className={CLASE_TITULO}>Descargar la plantilla del seguimiento médico</p>
      <fieldset className="flex flex-col gap-2">
        <legend className={`mb-2 ${CLASE_TEXTO}`}>¿Cómo la quieres dividir?</legend>
        {FORMATOS_PLANTILLA_MEDICA.map((f) => (
          <label key={f} className="flex items-center gap-2 text-xs font-semibold text-[var(--oc-text)]">
            <input type="radio" name="formato-plantilla-medica" checked={formato === f} onChange={() => setFormato(f)} />
            {ROTULO_FORMATO_PLANTILLA[f]}
          </label>
        ))}
      </fieldset>
      <ul className={`mt-3 list-disc space-y-1 pl-5 ${CLASE_TEXTO}`}>
        <li>Trae a los alumnos inscritos en el ciclo, con su CURP y su nombre ya escritos.</li>
        <li>Lleva una columna por cada etiqueta del seguimiento médico. Puedes añadir columnas: cada encabezado nuevo será una etiqueta nueva.</li>
        <li>Las celdas médicas van vacías: al subirla, una celda vacía no cambia nada.</li>
      </ul>
      <div className="mt-4">
        <button type="button" className={CLASE_BOTON_PRINCIPAL} disabled={bajando} onClick={() => void bajar()}>
          {bajando ? "Generando…" : "Descargar plantilla"}
        </button>
      </div>
      {mensaje && <p className={`mt-3 ${mensaje.ok ? CLASE_OK : CLASE_ERROR}`}>{mensaje.texto}</p>}
    </section>
  );
}

function SubidaMedicaExcel() {
  const [archivo, setArchivo] = useState<string | null>(null);
  const [hojas, setHojas] = useState<HojaLibro[]>([]);
  const [previa, setPrevia] = useState<PrevisualizacionMedica | { ok: false; error: string } | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<ResultadoImportacionMedica | null>(null);

  async function elegir(f: File) {
    setArchivo(f.name);
    setPrevia(null);
    setResultado(null);
    setConfirmando(false);
    setLeyendo(true);
    try {
      const leidas = await leerHojasMedicas(f);
      setHojas(leidas);
      setPrevia(await actionPrevisualizarSeguimientoMedico({ hojas: leidas }));
    } catch (err) {
      console.error("[seguimiento-medico-excel] leer el archivo", err);
      setPrevia({ ok: false, error: "No se pudo leer el archivo. ¿Es un Excel (.xlsx)?" });
    } finally {
      setLeyendo(false);
    }
  }

  async function aplicar() {
    setEnviando(true);
    const r = await actionAplicarSeguimientoMedico({ hojas });
    setEnviando(false);
    setConfirmando(false);
    setResultado(r);
  }

  return (
    <div className="flex flex-col gap-4">
      <section className={CLASE_CAJA}>
        <p className={CLASE_TITULO}>Subir el seguimiento médico por Excel</p>
        <SelectorArchivo
          accept=".xlsx,.xls"
          onArchivo={(f) => void elegir(f)}
          disabled={leyendo || enviando}
          etiqueta="Elegir el Excel"
          nombreArchivo={archivo}
          ayuda="Una hoja por grupo, toda la escuela en una hoja o una lista sin dividir"
        />
        <ul className={`mt-3 list-disc space-y-1 pl-5 ${CLASE_TEXTO}`}>
          <li>Cada fila es un alumno y lo identifica su CURP. El nombre solo se usa para avisarte si no coincide.</li>
          <li>Cada columna es una etiqueta. Si un encabezado no existe todavía, se dará de alta como etiqueta nueva.</li>
          <li>
            Una celda vacía no cambia nada. Escribe «X» o «Sí» si la etiqueta aplica, o el valor (por ejemplo «O+» o
            «Penicilina»). Para quitar un dato, escribe «{PALABRA_BORRAR}».
          </li>
          <li>Revisar no guarda nada. Cada cambio queda en el historial del alumno, a tu nombre.</li>
        </ul>
      </section>

      {leyendo && <p className={CLASE_TEXTO}>Leyendo y revisando el archivo…</p>}
      {previa && !previa.ok && <p className={CLASE_ERROR}>{previa.error}</p>}
      {previa?.ok && (
        <RevisionMedicaExcel
          previa={previa}
          confirmando={confirmando}
          enviando={enviando}
          aplicado={resultado?.ok === true && resultado.error === null}
          onAplicar={() => setConfirmando(true)}
          onConfirmar={() => void aplicar()}
          onCancelar={() => setConfirmando(false)}
        />
      )}
      {resultado && !resultado.ok && <p className={CLASE_ERROR}>{resultado.error}</p>}
      {resultado?.ok && (
        <p className={resultado.error ? CLASE_ERROR : CLASE_OK}>
          {resultado.alumnosConCambios} alumnos actualizados
          {resultado.etiquetasCreadas > 0 ? ` · ${resultado.etiquetasCreadas} etiquetas nuevas` : ""}
          {resultado.error ? ` · se aplicaron ${resultado.lotesAplicados} de ${resultado.lotesTotales} partes. ${resultado.error}` : "."}
        </p>
      )}
    </div>
  );
}

function RevisionMedicaExcel({
  previa,
  confirmando,
  enviando,
  aplicado,
  onAplicar,
  onConfirmar,
  onCancelar,
}: {
  previa: PrevisualizacionMedica;
  confirmando: boolean;
  enviando: boolean;
  aplicado: boolean;
  onAplicar: () => void;
  onConfirmar: () => void;
  onCancelar: () => void;
}) {
  const t = previa.totales;
  return (
    <section className={CLASE_CAJA}>
      <p className={CLASE_TITULO}>Revisión del archivo</p>

      <ul className="mb-3 grid gap-1 text-xs font-semibold text-[var(--oc-text)] sm:grid-cols-2">
        <li>Alumnos encontrados: <b>{previa.encontrados}</b></li>
        <li>Alumnos con cambios: <b>{previa.alumnosConCambios}</b> ({previa.celdasQueCambian} datos)</li>
        <li>No encontrados: <b>{t.noEncontrados}</b></li>
        <li>CURP inválidas o vacías: <b>{t.curpsInvalidas}</b></li>
        <li>CURP repetidas (no se aplican): <b>{t.curpsDuplicadas}</b></li>
        <li>Celdas que no se entienden: <b>{t.celdasNoEntendidas}</b></li>
        {previa.celdasQueSeVacian > 0 && <li>Datos que se borran: <b>{previa.celdasQueSeVacian}</b></li>}
      </ul>

      <p className={CLASE_TEXTO}>
        Hojas: {previa.hojas.map((h) => (h.motivoIgnorada ? `«${h.nombre}» (ignorada: ${h.motivoIgnorada})` : `«${h.nombre}» (${h.alumnos})`)).join(" · ")}
      </p>
      <p className={`mt-1 ${CLASE_TEXTO}`}>
        Columnas: {previa.columnas.map((c) => (c.tipo === "nueva" ? `${c.etiqueta} (nueva)` : c.etiqueta)).join(" · ") || "ninguna"}
      </p>

      {previa.etiquetasNuevas.length > 0 && (
        <p className="mt-3 text-xs font-semibold text-[var(--oc-text)]">
          Se darán de alta {previa.etiquetasNuevas.length} etiquetas nuevas en el seguimiento médico:{" "}
          <b>{previa.etiquetasNuevas.join(", ")}</b>
        </p>
      )}

      <AvisosMedicosExcel titulo="No encontrados en el sistema" total={t.noEncontrados}>
        {previa.noEncontrados.map((x) => `${x.hoja}, fila ${x.fila}: ${x.curp}${x.nombre ? ` (${x.nombre})` : ""}`)}
      </AvisosMedicosExcel>
      <AvisosMedicosExcel titulo="CURP inválidas o vacías" total={t.curpsInvalidas}>
        {previa.curpsInvalidas.map((x) => `${x.hoja}, fila ${x.fila}: «${x.valor || "vacía"}»`)}
      </AvisosMedicosExcel>
      <AvisosMedicosExcel titulo="CURP repetidas en el archivo" total={t.curpsDuplicadas}>
        {previa.curpsDuplicadas.map((x) => `${x.curp}: ${x.lugares.join(" · ")}`)}
      </AvisosMedicosExcel>
      <AvisosMedicosExcel titulo="Celdas que no se entienden (no se aplican)" total={t.celdasNoEntendidas}>
        {previa.celdasNoEntendidas.map((x) => `${x.hoja}, fila ${x.fila}, «${x.columna}»: «${x.valor}» — ${x.motivo}`)}
      </AvisosMedicosExcel>
      <AvisosMedicosExcel titulo="El nombre no coincide (se aplica por CURP)" total={t.nombresDistintos}>
        {previa.nombresDistintos.map((x) => `${x.hoja}, fila ${x.fila}: «${x.enArchivo}» en el archivo, «${x.enSistema}» en el sistema`)}
      </AvisosMedicosExcel>
      <AvisosMedicosExcel titulo="Columnas que no se suben" total={t.encabezadosIgnorados}>
        {previa.encabezadosIgnorados.map((x) => `${x.hoja}, «${x.encabezado}»: ${x.motivo}`)}
      </AvisosMedicosExcel>

      {previa.bloqueo && <p className={`mt-3 ${CLASE_ERROR}`}>{previa.bloqueo}</p>}
      {!previa.bloqueo && !previa.puedeAplicar && (
        <p className={`mt-3 ${CLASE_TEXTO}`}>El archivo no cambia nada de lo que ya está guardado.</p>
      )}

      {previa.puedeAplicar && !aplicado && (
        <div className="mt-4 flex flex-wrap gap-2">
          {confirmando ? (
            <>
              <button type="button" className={CLASE_BOTON_PRINCIPAL} disabled={enviando} onClick={onConfirmar}>
                {enviando ? "Guardando…" : `Sí, aplicar a ${previa.alumnosConCambios} alumnos`}
              </button>
              <button type="button" className={CLASE_BOTON} disabled={enviando} onClick={onCancelar}>
                Cancelar
              </button>
            </>
          ) : (
            <button type="button" className={CLASE_BOTON_PRINCIPAL} onClick={onAplicar}>
              Aplicar
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function AvisosMedicosExcel({ titulo, total, children }: { titulo: string; total: number; children: string[] }) {
  if (total === 0) return null;
  return (
    <details className="mt-2">
      <summary className="cursor-pointer text-[11px] font-extrabold uppercase tracking-wide text-[var(--oc-muted)]">
        {titulo} · {total}
      </summary>
      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[11px] font-semibold text-[var(--oc-text)]">
        {children.map((linea, i) => (
          <li key={i}>{linea}</li>
        ))}
        {total > children.length && <li>…y {total - children.length} más.</li>}
      </ul>
    </details>
  );
}
