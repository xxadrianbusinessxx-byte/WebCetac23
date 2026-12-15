"use client";

/**
 * boleta-vista.tsx — la boleta de calificaciones de UN alumno, armada en el
 * navegador (PROMPT X, 2026-10-24). La ven el alumno y su tutor en Perfil ›
 * Boleta, Administración escolar en Alumnos › Boleta y el directivo en Grupos/
 * Boleta › Consultar boleta de alumno: es la MISMA pieza, y qué ve cada uno lo
 * decide el servidor (`actionBoletaAlumno`).
 *
 * PROMPT AD (2026-11-26): debajo va el REGISTRO de calificaciones por parcial, el
 * que sube dirección del libro de SISEMS. Es otro documento con su propia
 * activación (`actionRegistroAlumno`), y comparte con la boleta el encabezado y
 * los datos del alumno: `EncabezadoDocumento` y `DatosAlumnoDocumento`.
 *
 * ── Solo pantalla ──────────────────────────────────────────────────────────
 * Es una vista previa informativa: no hay botón de imprimir y, si alguien imprime
 * la página, la hoja se oculta y queda un aviso. Se pide al servidor CADA VEZ que
 * se monta: lo que se ve es lo que hay ahora, no una copia guardada.
 *
 * El texto lo arma `boleta-puro.ts`; aquí no se decide nada, se dibuja. Mismo
 * molde que la constancia: medidas en `cqw` para que la hoja sea la misma a
 * cualquier tamaño, `<img>` y no next/image, colores de papel y no del tema.
 */
import { useEffect, useState } from "react";
import { actionBoletaAlumno } from "@/app/actions/boletas";
import { actionRegistroAlumno } from "@/app/actions/registro-parciales";
import { VisorConZoom } from "@/app/components/ui/visor-con-zoom";
import { HojaExcel } from "@/app/components/hoja-excel";
import { CARPETA_DECORACIONES_PUBLIC } from "@/lib/decoraciones/config";
import type { VistaBoleta } from "@/lib/escolar/administracion/boleta";
import type { BoletaArmada } from "@/lib/escolar/administracion/boleta-puro";
import type { VistaRegistro } from "@/lib/escolar/administracion/registro-parciales";
import type { RegistroArmado } from "@/lib/escolar/administracion/registro-parciales-puro";

/** Logo de la SEP: 364×160 y 10.6 KB, el mismo archivo que ya descarga la portada. */
const LOGO_SEP = `${CARPETA_DECORACIONES_PUBLIC}/SEPLogo.png`;

const CLASE_AVISO =
  "rounded-2xl border border-[var(--oc-border)] bg-[var(--oc-surface)] px-4 py-3 text-xs font-semibold text-[var(--oc-muted)]";
const CLASE_ERROR =
  "rounded-2xl border border-[var(--oc-alert)]/40 bg-[var(--oc-alert)]/15 px-4 py-3 text-xs font-semibold text-[var(--oc-alert-text)]";
const CLASE_SELECT =
  "rounded-full border border-[var(--oc-border)] bg-[var(--oc-input)] px-4 py-2 text-[11px] font-extrabold uppercase tracking-wide text-[var(--oc-text)] outline-none focus:border-[var(--oc-border-active)]";

const BORDE = "0.12cqw solid #444";
const CELDA: React.CSSProperties = { border: BORDE, padding: "0.55cqw 1cqw" };

/** El papel: carta horizontal, en blanco y negro, como un documento. */
const HOJA: React.CSSProperties = {
  position: "relative",
  aspectRatio: "11 / 8.5",
  background: "#fff",
  color: "#111",
  fontFamily: "Arial, Helvetica, sans-serif",
  padding: "3.2cqw 4.5cqw 3cqw",
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  gap: "1.8cqw",
};

/** Logo SEP arriba a la izquierda; el título, el plantel y la línea del documento al centro. */
function EncabezadoDocumento({ titulo, institucion, cct, linea }: { titulo: string; institucion: string; cct: string; linea: React.ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "2cqw" }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- como la constancia: una imagen diferida sale en blanco */}
      <img src={LOGO_SEP} alt="Secretaría de Educación Pública" loading="eager" decoding="sync" style={{ width: "17cqw", height: "auto" }} />
      <div style={{ flex: 1, textAlign: "center", paddingRight: "17cqw" }}>
        <div style={{ fontSize: "2.3cqw", fontWeight: 800, letterSpacing: "0.12em" }}>{titulo}</div>
        <div style={{ fontSize: "1.35cqw", fontWeight: 700, marginTop: "0.6cqw" }}>{institucion}</div>
        <div style={{ fontSize: "1.15cqw", marginTop: "0.3cqw" }}>C.C.T. {cct}</div>
        <div style={{ fontSize: "1.4cqw", fontWeight: 700, marginTop: "0.8cqw" }}>{linea}</div>
      </div>
    </div>
  );
}

/** Los mismos datos del alumno en los dos documentos. */
function DatosAlumnoDocumento({ d }: { d: { nombre: string; numeroControl: string; curp: string; gradoGrupo: string; carrera: string } }) {
  const dato = (rotulo: string, valor: string) => (
    <div style={{ display: "flex", gap: "0.8cqw", alignItems: "baseline" }}>
      <span style={{ fontWeight: 700, whiteSpace: "nowrap" }}>{rotulo}:</span>
      <span>{valor}</span>
    </div>
  );
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "1.4fr 1fr",
        gap: "0.7cqw 3cqw",
        fontSize: "1.3cqw",
        borderTop: BORDE,
        borderBottom: BORDE,
        padding: "1.2cqw 0",
      }}
    >
      {dato("Nombre", d.nombre)}
      {dato("No. de control", d.numeroControl)}
      {dato("CURP", d.curp)}
      {dato("Grado y grupo", d.gradoGrupo)}
      <div style={{ gridColumn: "1 / -1" }}>{dato("Carrera", d.carrera)}</div>
    </div>
  );
}

/** La hoja de la boleta. */
export function HojaBoleta({ b }: { b: BoletaArmada }) {
  const celda = CELDA;
  return (
    <div style={HOJA}>
      <EncabezadoDocumento
        titulo={b.titulo}
        institucion={b.institucion}
        cct={b.cct}
        linea={
          <>
            {b.parcial}
            {b.duracion ? <span style={{ fontWeight: 400 }}> · {b.duracion}</span> : null}
          </>
        }
      />
      <DatosAlumnoDocumento d={b} />

      {/* Materias y su calificación. */}
      <table style={{ width: "72%", margin: "0 auto", borderCollapse: "collapse", fontSize: "1.3cqw" }}>
        <thead>
          <tr style={{ background: "#e6e6e6" }}>
            <th style={{ ...celda, textAlign: "left" }}>Materia</th>
            <th style={{ ...celda, width: "26%", textAlign: "center" }}>Calificación</th>
          </tr>
        </thead>
        <tbody>
          {b.filas.length === 0 ? (
            <tr>
              <td style={{ ...celda, textAlign: "center", fontStyle: "italic" }} colSpan={2}>
                El grupo no tiene materias activas.
              </td>
            </tr>
          ) : (
            // El índice entra en la clave: dos materias del grupo pueden llamarse igual.
            b.filas.map((f, i) => (
              <tr key={`${i}-${f.materia}`}>
                <td style={celda}>{f.materia}</td>
                <td style={{ ...celda, textAlign: "center", fontStyle: f.estado === "calificada" ? "normal" : "italic" }}>
                  {f.calificacion}
                </td>
              </tr>
            ))
          )}
        </tbody>
        <tfoot>
          <tr style={{ background: "#f2f2f2", fontWeight: 700 }}>
            <td style={celda}>Promedio general</td>
            <td style={{ ...celda, textAlign: "center" }}>{b.promedioGeneral}</td>
          </tr>
          <tr style={{ background: "#f2f2f2", fontWeight: 700 }}>
            <td style={celda}>Asistencia del parcial</td>
            <td style={{ ...celda, textAlign: "center" }}>{b.asistencia}</td>
          </tr>
        </tfoot>
      </table>

      <p style={{ textAlign: "center", fontSize: "1.15cqw", fontStyle: "italic", marginTop: "-0.6cqw" }}>{b.leyenda}</p>
    </div>
  );
}

/**
 * La hoja del registro por parcial (PROMPT AD). Las materias, tal cual el libro de
 * SISEMS; una columna por parcial que se ve; el promedio, calculado en vivo por el
 * puro. La socioemocional va aparte, con AC/NA, y no entra en ningún promedio.
 */
export function HojaRegistro({ r }: { r: RegistroArmado }) {
  const celda = CELDA;
  const centro: React.CSSProperties = { ...celda, textAlign: "center" };
  const span = r.columnas.length + 2;
  return (
    <div style={HOJA}>
      <EncabezadoDocumento titulo={r.titulo} institucion={r.institucion} cct={r.cct} linea={r.linea} />
      <DatosAlumnoDocumento d={r} />

      <table style={{ width: "86%", margin: "0 auto", borderCollapse: "collapse", fontSize: "1.25cqw" }}>
        <thead>
          <tr style={{ background: "#e6e6e6" }}>
            <th style={{ ...celda, textAlign: "left" }}>Materia</th>
            {r.columnas.map((c) => (
              <th key={c} style={{ ...centro, width: "11%" }}>
                {c}
              </th>
            ))}
            <th style={{ ...centro, width: "12%" }}>Promedio</th>
          </tr>
        </thead>
        <tbody>
          {r.filas.length === 0 ? (
            <tr>
              <td style={{ ...centro, fontStyle: "italic" }} colSpan={span}>
                Todavía no hay calificaciones cargadas.
              </td>
            </tr>
          ) : (
            r.filas.map((f, i) => (
              <tr key={`${i}-${f.materia}`}>
                <td style={celda}>{f.materia}</td>
                {f.celdas.map((v, j) => (
                  <td key={j} style={centro}>
                    {v}
                  </td>
                ))}
                <td style={{ ...centro, fontWeight: 700 }}>{f.promedio}</td>
              </tr>
            ))
          )}
        </tbody>
        <tfoot>
          <tr style={{ background: "#f2f2f2", fontWeight: 700 }}>
            <td style={celda} colSpan={span - 1}>
              Promedio general
            </td>
            <td style={centro}>{r.promedioGeneral}</td>
          </tr>
        </tfoot>
      </table>

      {r.socioemocional.length > 0 && (
        <table style={{ width: "86%", margin: "-0.6cqw auto 0", borderCollapse: "collapse", fontSize: "1.2cqw" }}>
          <tbody>
            {r.socioemocional.map((m, i) => (
              <tr key={`${i}-${m.materia}`}>
                <td style={celda}>
                  {m.materia} <span style={{ fontStyle: "italic" }}>(no promedia)</span>
                </td>
                {m.celdas.map((v, j) => (
                  <td key={j} style={{ ...centro, width: "11%" }}>
                    <span style={{ fontSize: "0.9cqw", color: "#555" }}>{r.columnas[j]} </span>
                    {v}
                  </td>
                ))}
                <td style={{ ...celda, width: "12%" }} />
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <p style={{ textAlign: "center", fontSize: "1.15cqw", fontStyle: "italic", marginTop: "-0.6cqw" }}>{r.leyenda}</p>
    </div>
  );
}

/**
 * El registro de un alumno, pedido al servidor cada vez que se monta. La familia
 * lo ve solo si dirección lo activó, y hasta su parcial; el personal, completo y
 * con la marca de si la familia ya lo ve.
 */
export function RegistroParcialesAlumno({ curp }: { curp: string }) {
  const [respuesta, setRespuesta] = useState<{ curp: string; vista: VistaRegistro } | null>(null);

  useEffect(() => {
    let vivo = true;
    actionRegistroAlumno({ curp }).then((vista) => {
      if (vivo) setRespuesta({ curp, vista });
    });
    return () => {
      vivo = false;
    };
  }, [curp]);

  const vista = respuesta?.curp === curp ? respuesta.vista : null;
  if (!vista) return <p className={CLASE_AVISO}>Armando el registro de calificaciones…</p>;
  if (!vista.ok) return <p className={CLASE_ERROR}>{vista.error}</p>;
  if (!vista.disponible) return <p className={CLASE_AVISO}>{vista.mensaje}</p>;
  return (
    <div className="flex flex-col gap-3">
      {vista.personal && (
        <p className="rounded-2xl border border-[var(--oc-border)] bg-[var(--oc-surface)] px-4 py-3 text-xs font-semibold text-[var(--oc-text)]">
          Registro de calificaciones ·{" "}
          {vista.activado
            ? `Activado para este alumno, hasta ${vista.hastaActivado}.`
            : "No está activado para este alumno: ni el alumno ni su tutor lo ven todavía."}
        </p>
      )}
      <div className="boleta-solo-pantalla">
        {vista.excel ? (
          // PROMPT AH: con el libro de SISEMS publicado, se ve el libro tal cual.
          <HojaExcel recorte={vista.excel} etiqueta="el registro de calificaciones" />
        ) : (
          <VisorConZoom etiqueta="el registro de calificaciones">
            <div className="shadow-lg [container-type:inline-size]">
              <HojaRegistro r={vista.registro} />
            </div>
          </VisorConZoom>
        )}
      </div>
    </div>
  );
}

/**
 * La boleta de un alumno, pedida al servidor al montar y cada vez que el personal
 * cambia de parcial. La familia no ve selector: su parcial lo pone la activación.
 * Debajo, el registro por parcial (PROMPT AD), con su propia activación.
 */
export function BoletaAlumnoPanel({ curp }: { curp: string }) {
  const [pedido, setPedido] = useState("");
  const [respuesta, setRespuesta] = useState<{ clave: string; vista: VistaBoleta } | null>(null);
  const clave = `${curp}|${pedido}`;

  useEffect(() => {
    let vivo = true;
    actionBoletaAlumno({ curp, evaluacionId: pedido }).then((vista) => {
      if (vivo) setRespuesta({ clave: `${curp}|${pedido}`, vista });
    });
    return () => {
      vivo = false;
    };
  }, [curp, pedido]);

  // Al cambiar de parcial se sigue enseñando la boleta anterior hasta que llega la
  // nueva: sin esto el selector desaparecería a mitad del cambio.
  const vista = respuesta?.vista ?? null;
  const actualizando = Boolean(respuesta) && respuesta?.clave !== clave;

  const boleta = !vista ? (
    <p className={CLASE_AVISO}>Armando la boleta…</p>
  ) : !vista.ok ? (
    <p className={CLASE_ERROR}>{vista.error}</p>
  ) : !vista.disponible ? (
    <p className={CLASE_AVISO}>{vista.mensaje}</p>
  ) : (
    <div className="flex flex-col gap-3">
      {vista.puedeElegirParcial && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--oc-border)] bg-[var(--oc-surface)] px-4 py-3">
          <label className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-wide text-[var(--oc-muted)]">
            Parcial
            <select className={CLASE_SELECT} value={vista.evaluacionId} onChange={(e) => setPedido(e.target.value)}>
              {vista.parciales.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>
          </label>
          <span className="text-xs font-semibold text-[var(--oc-text)]">
            {actualizando ? "Actualizando… " : ""}
            {vista.activada
              ? `Activada para este alumno${vista.parcialActivado ? ` (en ${vista.parcialActivado})` : ""}.`
              : "No está activada para este alumno: ni el alumno ni su tutor la ven todavía."}
          </span>
        </div>
      )}
      <div className="boleta-solo-pantalla">
        {vista.excel ? (
          // PROMPT AH: con el libro de SISEMS publicado, la boleta es el libro tal cual.
          <HojaExcel recorte={vista.excel} etiqueta="la boleta" />
        ) : (
          <VisorConZoom etiqueta="la boleta">
            <div className="shadow-lg [container-type:inline-size]">
              <HojaBoleta b={vista.boleta} />
            </div>
          </VisorConZoom>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-5">
      {boleta}
      {/* PROMPT AD: el registro por parcial, con su propia activación. Con la
          boleta ya en el libro de SISEMS (PROMPT AH), el registro sería la MISMA
          hoja otra vez: no se repite. */}
      {!(vista?.ok && vista.disponible && vista.excel) && <RegistroParcialesAlumno curp={curp} />}
      <p className="boleta-aviso-impresion">La boleta y el registro solo se consultan en pantalla.</p>
      <style>{`
        .boleta-aviso-impresion { display: none; }
        @media print {
          .boleta-solo-pantalla { display: none !important; }
          .boleta-aviso-impresion { display: block !important; }
        }
      `}</style>
    </div>
  );
}
