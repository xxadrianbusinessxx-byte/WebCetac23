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
 * activación (`actionRegistroAlumno`).
 *
 * PROMPT AG (2026-12-11): cada hoja se dibuja con la plantilla que viaja en la
 * respuesta (`vista.plantilla`, decisión 14); si no hay, la predeterminada, que
 * reproduce lo que se veía aquí. El papel, los datos del alumno y las tablas
 * viven en `plantilla-vista/render-hoja.tsx` y `bloques-documento.tsx`.
 *
 * ── Solo pantalla ──────────────────────────────────────────────────────────
 * Es una vista previa informativa: no hay botón de imprimir y, si alguien imprime
 * la página, la hoja se oculta y queda un aviso. Se pide al servidor CADA VEZ que
 * se monta: lo que se ve es lo que hay ahora, no una copia guardada.
 */
import { useEffect, useState } from "react";
import { actionBoletaAlumno } from "@/app/actions/boletas";
import { actionRegistroAlumno } from "@/app/actions/registro-parciales";
import { VisorConZoom } from "@/app/components/ui/visor-con-zoom";
import { HojaConPlantilla } from "@/app/components/plantilla-vista/render-hoja";
import { BotonEditarPlantilla } from "@/app/components/plantilla-vista/boton-editar-plantilla";
import type { VistaBoleta } from "@/lib/escolar/administracion/boleta";
import type { BoletaArmada } from "@/lib/escolar/administracion/boleta-puro";
import type { VistaRegistro } from "@/lib/escolar/administracion/registro-parciales";
import type { RegistroArmado } from "@/lib/escolar/administracion/registro-parciales-puro";
import {
  plantillaPredeterminada,
  type PlantillaVista,
} from "@/lib/escolar/plantilla/plantilla-vista-puro";

const CLASE_AVISO =
  "rounded-2xl border border-[var(--oc-border)] bg-[var(--oc-surface)] px-4 py-3 text-xs font-semibold text-[var(--oc-muted)]";
const CLASE_ERROR =
  "rounded-2xl border border-[var(--oc-alert)]/40 bg-[var(--oc-alert)]/15 px-4 py-3 text-xs font-semibold text-[var(--oc-alert-text)]";
const CLASE_SELECT =
  "rounded-full border border-[var(--oc-border)] bg-[var(--oc-input)] px-4 py-2 text-[11px] font-extrabold uppercase tracking-wide text-[var(--oc-text)] outline-none focus:border-[var(--oc-border-active)]";

/** La hoja de la boleta: la plantilla de la respuesta, o la predeterminada. */
export function HojaBoleta({ b, plantilla }: { b: BoletaArmada; plantilla?: PlantillaVista }) {
  return <HojaConPlantilla plantilla={plantilla ?? plantillaPredeterminada("boleta")} datos={b} />;
}

/**
 * La hoja del registro por parcial (PROMPT AD). Las materias, tal cual el libro de
 * SISEMS; una columna por parcial que se ve; el promedio, calculado en vivo por el
 * puro. La socioemocional va aparte, con AC/NA, y no entra en ningún promedio.
 */
export function HojaRegistro({ r, plantilla }: { r: RegistroArmado; plantilla?: PlantillaVista }) {
  return <HojaConPlantilla plantilla={plantilla ?? plantillaPredeterminada("registro")} datos={r} />;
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
      {vista.puedeEditarPlantilla && (
        <BotonEditarPlantilla
          vista="registro"
          alcance="plantel"
          datos={vista.registro}
        />
      )}
      <div className="boleta-solo-pantalla">
        <VisorConZoom etiqueta="el registro de calificaciones">
          <div className="shadow-lg [container-type:inline-size]">
            <HojaRegistro r={vista.registro} plantilla={vista.plantilla} />
          </div>
        </VisorConZoom>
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
      {vista.puedeEditarPlantilla && (
        <BotonEditarPlantilla
          vista="boleta"
          alcance="plantel"
          datos={vista.boleta}
        />
      )}
      <div className="boleta-solo-pantalla">
        <VisorConZoom etiqueta="la boleta">
          <div className="shadow-lg [container-type:inline-size]">
            <HojaBoleta b={vista.boleta} plantilla={vista.plantilla} />
          </div>
        </VisorConZoom>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-5">
      {boleta}
      {/* PROMPT AD: el registro por parcial, con su propia activación. */}
      <RegistroParcialesAlumno curp={curp} />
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
