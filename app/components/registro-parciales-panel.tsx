"use client";

/**
 * registro-parciales-panel.tsx — Grupos/Boleta › Boleta › Registro de parciales
 * del directivo (PROMPT AD, 2026-11-26).
 *
 * Dirección sube el libro REGISTRO_DE_CALIFICACIONES_<ciclo>.xlsx, una hoja por
 * grupo. El navegador LEE el archivo con SheetJS y manda solo la cuadrícula de
 * valores: el libro pesa 1,3 MB por el logo, y una Server Action admite 1 MB.
 * Leer no es decidir: el análisis lo hace el servidor (`registro-parciales-puro`),
 * tanto al previsualizar como otra vez al cargar cada hoja.
 *
 *   1. Elegir el archivo → previsualización por hoja (✓ / ⚠ / ✗). Esto NO escribe.
 *   2. «Cargar esta hoja» → confirmar → escribe esa hoja y nada más.
 *   3. Abajo, el recibo: la última carga de cada grupo.
 */
import { useEffect, useState } from "react";
import {
  actionCargarHojaRegistro,
  actionPublicarLibroExcel,
  actionPrevisualizarRegistro,
  actionUltimasCargasRegistro,
} from "@/app/actions/registro-parciales";
import { actionAbrirExcelLibro, actionBajarExcelLibro, actionGuardarExcelLibro } from "@/app/actions/editor-excel";
import EditorExcel from "@/app/components/editor-excel";
import { SelectorArchivo } from "@/app/components/ui/selector-archivo";
import type { HojaPrevia, Previsualizacion, UltimasCargas } from "@/lib/escolar/administracion/registro-parciales";
import type { CeldaLibro, HojaLibro } from "@/lib/escolar/administracion/registro-parciales-puro";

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

const SEMAFORO: Record<HojaPrevia["estado"], { icono: string; texto: string; clase: string }> = {
  ok: { icono: "✓", texto: "Lista", clase: "text-[var(--oc-ok)]" },
  aviso: { icono: "⚠", texto: "Con avisos", clase: "text-[var(--oc-text)]" },
  error: { icono: "✗", texto: "Con errores", clase: "text-[var(--oc-alert-text)]" },
};

/**
 * La hoja como cuadrícula de valores, recortada hasta la última fila con algo en
 * la columna C (la CURP) y la última columna con algo. Las hojas del libro traen
 * formato hasta la fila ~1000; sin recortar no cabrían en la cota del servidor.
 */
function recortarHoja(nombre: string, filas: unknown[][]): HojaLibro {
  const celda = (v: unknown): CeldaLibro =>
    v === null || v === undefined ? null : typeof v === "number" || typeof v === "boolean" ? v : String(v);
  let ultimaFila = Math.min(filas.length, 6);
  filas.forEach((f, i) => {
    const c = f?.[2];
    if (c !== null && c !== undefined && String(c).trim() !== "") ultimaFila = Math.max(ultimaFila, i + 1);
  });
  const recortadas = filas.slice(0, ultimaFila).map((f) => (f ?? []).map(celda));
  let ancho = 0;
  for (const f of recortadas) {
    for (let j = f.length - 1; j >= 0; j--) {
      const v = f[j];
      if (v !== null && !(typeof v === "string" && v.trim() === "")) {
        ancho = Math.max(ancho, j + 1);
        break;
      }
    }
  }
  return { nombre, celdas: recortadas.map((f) => f.slice(0, ancho)) };
}

async function leerLibro(archivo: File): Promise<HojaLibro[]> {
  const XLSX = await import("xlsx");
  const libro = XLSX.read(await archivo.arrayBuffer(), { type: "array" });
  return libro.SheetNames.map((nombre) => {
    const filas = XLSX.utils.sheet_to_json<unknown[]>(libro.Sheets[nombre], { header: 1, raw: true, defval: null, blankrows: true });
    return recortarHoja(nombre, filas);
  });
}

export function RegistroParcialesPanel() {
  const [archivo, setArchivo] = useState<string | null>(null);
  // PROMPT AH: el archivo mismo, para publicarlo cuando todas las hojas estén cargadas.
  const [libro, setLibro] = useState<File | null>(null);
  const [publicacion, setPublicacion] = useState<{ ok: boolean; texto: string } | null>(null);
  const [publicando, setPublicando] = useState(false);
  const [hojas, setHojas] = useState<HojaLibro[]>([]);
  const [previa, setPrevia] = useState<Previsualizacion | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [errorLectura, setErrorLectura] = useState<string | null>(null);
  const [cargas, setCargas] = useState<UltimasCargas | null>(null);
  const [versionCargas, setVersionCargas] = useState(0);
  const [confirmando, setConfirmando] = useState<number | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [resultados, setResultados] = useState<Record<number, { ok: boolean; texto: string }>>({});

  useEffect(() => {
    let vivo = true;
    actionUltimasCargasRegistro().then((r) => {
      if (vivo) setCargas(r);
    });
    return () => {
      vivo = false;
    };
  }, [versionCargas]);

  async function elegir(f: File) {
    setArchivo(f.name);
    setLibro(f);
    setPublicacion(null);
    setPrevia(null);
    setHojas([]);
    setResultados({});
    setConfirmando(null);
    setErrorLectura(null);
    setLeyendo(true);
    try {
      const leidas = await leerLibro(f);
      setHojas(leidas);
      setPrevia(await actionPrevisualizarRegistro({ archivo: f.name, hojas: leidas }));
    } catch (err) {
      console.error("[registro-parciales] leer el libro", err);
      setErrorLectura("No se pudo leer el archivo. ¿Es un Excel (.xlsx)?");
    } finally {
      setLeyendo(false);
    }
  }

  async function cargar(i: number) {
    setEnviando(true);
    const r = await actionCargarHojaRegistro({ archivo: archivo ?? "", hoja: hojas[i] });
    setEnviando(false);
    setConfirmando(null);
    setResultados((x) => ({ ...x, [i]: r.ok ? { ok: true, texto: r.mensaje } : { ok: false, texto: r.error } }));
    if (r.ok) setVersionCargas((v) => v + 1);
  }

  // PROMPT AH: el libro se publica tal cual solo cuando TODAS las hojas
  // cargables ya se cargaron: lo que ve el alumno nunca adelanta a los datos.
  const cargables = previa?.ok ? previa.hojas.map((h, i) => (h.cargable ? i : -1)).filter((i) => i >= 0) : [];
  const todasCargadas = cargables.length > 0 && cargables.every((i) => resultados[i]?.ok);

  async function publicarLibro() {
    if (!libro) return;
    setPublicando(true);
    const fd = new FormData();
    fd.set("archivo", libro);
    const r = await actionPublicarLibroExcel(fd);
    setPublicando(false);
    setPublicacion(r.ok ? { ok: true, texto: r.avisos.join(" ") || "Libro publicado." } : { ok: false, texto: r.error });
  }

  return (
    <div className="flex flex-col gap-4">
      <section className={CLASE_CAJA}>
        <p className={CLASE_TITULO}>Subir el registro de calificaciones</p>
        <SelectorArchivo
          accept=".xlsx"
          onArchivo={(f) => void elegir(f)}
          disabled={leyendo || enviando}
          etiqueta="Elegir el libro"
          nombreArchivo={archivo}
          ayuda="REGISTRO_DE_CALIFICACIONES_… .xlsx · una hoja por grupo"
        />
        <ul className={`mt-3 list-disc space-y-1 pl-5 ${CLASE_TEXTO}`}>
          <li>Cada hoja es un grupo: se reconoce por su semestre, su carrera y su letra (celdas C2, C3 y C4).</li>
          <li>Las materias se muestran al alumno con el nombre del libro, tal cual.</li>
          <li>Las materias normales llevan solo números del 5 al 10. Socioemocional lleva AC o NA y no promedia.</li>
          <li>Una celda vacía no borra nada: la calificación anterior se queda.</li>
          <li>Revisar no guarda nada. Cada hoja se carga aparte, con su botón.</li>
        </ul>
      </section>

      {/* PROMPT AI: el libro en una hoja de cálculo dentro de la web. Guardar
          solo guarda la copia de trabajo; cargarla o publicarla sigue siendo
          subirla arriba. */}
      <section className={CLASE_CAJA}>
        <p className={CLASE_TITULO}>Editar el libro en la web</p>
        <p className={`mb-3 ${CLASE_TEXTO}`}>
          Abre el libro del ciclo (tu copia guardada o, si aún no hay, el libro publicado) como en Excel. «Guardar» solo
          guarda la copia: para cargar sus calificaciones o publicarlo, bájala y súbela arriba.
        </p>
        <EditorExcel
          etiqueta="Editar el libro en la web"
          titulo="Registro de calificaciones (libro de SISEMS)"
          className={CLASE_BOTON_PRINCIPAL}
          abrir={actionAbrirExcelLibro}
          guardar={actionGuardarExcelLibro}
          bajarGuardado={actionBajarExcelLibro}
        />
      </section>

      {leyendo && <p className={CLASE_TEXTO}>Leyendo y revisando el libro…</p>}
      {errorLectura && <p className={CLASE_ERROR}>{errorLectura}</p>}
      {previa && !previa.ok && <p className={CLASE_ERROR}>{previa.error}</p>}

      {todasCargadas && libro && (
        <section className={CLASE_CAJA}>
          <p className={CLASE_TITULO}>Publicar el libro tal cual</p>
          <p className={CLASE_TEXTO}>
            Todas las hojas ya se cargaron. Si lo publicas, cada alumno verá su boleta como este Excel: el encabezado de la
            hoja de su grupo y solo su fila. Sin publicarlo, se sigue viendo la boleta de siempre.
          </p>
          {publicacion ? (
            <p className={publicacion.ok ? CLASE_TEXTO : CLASE_ERROR}>{publicacion.texto}</p>
          ) : (
            <button type="button" className={`mt-2 ${CLASE_BOTON_PRINCIPAL}`} disabled={publicando} onClick={() => void publicarLibro()}>
              {publicando ? "Publicando…" : "Publicar el libro"}
            </button>
          )}
        </section>
      )}

      {previa?.ok && (
        <section className={CLASE_CAJA}>
          <p className={CLASE_TITULO}>
            Revisión del libro · ciclo {previa.periodo} · {previa.hojas.length} {previa.hojas.length === 1 ? "hoja" : "hojas"}
          </p>
          <ul className="flex flex-col gap-2">
            {previa.hojas.map((h, i) => {
              const s = SEMAFORO[h.estado];
              const resultado = resultados[i];
              return (
                <li key={`${i}-${h.hoja}`} className="rounded-xl border border-[var(--oc-border)] bg-[var(--oc-input)] px-3 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--oc-text)]">
                      <span className={`font-extrabold ${s.clase}`} aria-label={s.texto}>
                        {s.icono}
                      </span>{" "}
                      <span className="font-extrabold">{h.grupo?.etiqueta ?? h.hoja}</span>
                      <span className="text-[var(--oc-muted)]">
                        {" "}
                        · hoja «{h.hoja}» · {h.alumnos} alumnos · {h.materias.length} materias ·{" "}
                        {h.parciales.map((p) => `${p.nombre}: ${p.notas}`).join(" · ") || "sin parciales"}
                      </span>
                    </span>
                    {resultado?.ok ? null : confirmando === i ? (
                      <span className="flex gap-2">
                        <button type="button" className={CLASE_BOTON_PRINCIPAL} disabled={enviando} onClick={() => void cargar(i)}>
                          {enviando ? "Cargando…" : `Sí, cargar ${h.notas} notas`}
                        </button>
                        <button type="button" className={CLASE_BOTON} disabled={enviando} onClick={() => setConfirmando(null)}>
                          Cancelar
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        className={CLASE_BOTON}
                        disabled={!h.cargable || enviando}
                        title={h.cargable ? undefined : h.estado === "error" ? "Corrige los errores y vuelve a subir el libro." : "La hoja no trae calificaciones."}
                        onClick={() => setConfirmando(i)}
                      >
                        Cargar esta hoja
                      </button>
                    )}
                  </div>
                  {h.materias.length > 0 && (
                    <p className="mt-1 text-[11px] font-semibold text-[var(--oc-muted)]">
                      {h.materias.map((m) => (m.socioemocional ? `${m.nombre} (AC/NA)` : m.nombre)).join(" · ")}
                    </p>
                  )}
                  {(h.errores.length > 0 || h.avisos.length > 0) && (
                    <details className="mt-1" open={h.estado === "error"}>
                      <summary className="cursor-pointer text-[11px] font-extrabold uppercase tracking-wide text-[var(--oc-muted)]">
                        {h.errores.length > 0 ? `${h.errores.length} errores` : ""}
                        {h.errores.length > 0 && h.avisos.length > 0 ? " · " : ""}
                        {h.avisos.length > 0 ? `${h.avisos.length} avisos` : ""}
                      </summary>
                      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[11px] font-semibold">
                        {h.errores.map((e, j) => (
                          <li key={`e${j}`} className="text-[var(--oc-alert-text)]">
                            {e}
                          </li>
                        ))}
                        {h.avisos.map((a, j) => (
                          <li key={`a${j}`} className="text-[var(--oc-text)]">
                            {a}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                  {resultado && <p className={`mt-2 ${resultado.ok ? CLASE_OK : CLASE_ERROR}`}>{resultado.texto}</p>}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className={CLASE_CAJA}>
        <p className={CLASE_TITULO}>Última carga de cada grupo</p>
        {!cargas ? (
          <p className={CLASE_TEXTO}>Cargando…</p>
        ) : !cargas.ok ? (
          <p className={CLASE_ERROR}>{cargas.error}</p>
        ) : !cargas.esquema ? (
          <p className={CLASE_ERROR}>
            Falta aplicar <code>supabase/crear-registro-parciales.sql</code> en Supabase. Hasta entonces se puede revisar el
            libro, pero no cargarlo.
          </p>
        ) : cargas.cargas.length === 0 ? (
          <p className={CLASE_TEXTO}>Todavía no se ha cargado ninguna hoja en este ciclo.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {cargas.cargas.map((c) => (
              <li key={c.grupoId} className="text-xs font-semibold text-[var(--oc-text)]">
                <span className="font-extrabold">{c.grupo}</span>
                <span className="text-[var(--oc-muted)]">
                  {" "}
                  · cargado el {c.fecha} por {c.por} · {c.resumen}
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className={`mt-3 ${CLASE_TEXTO}`}>
          Para reemplazar, vuelve a subir el libro y carga la hoja otra vez. Los alumnos lo ven cuando actives el registro
          en «Activación».
        </p>
      </section>
    </div>
  );
}
