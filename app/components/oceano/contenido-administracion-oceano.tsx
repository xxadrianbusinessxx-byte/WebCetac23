"use client";

/**
 * contenido-administracion-oceano.tsx — monta las piezas de Administración escolar
 * (2026-09-24). Qué pieza va en cada hueco lo decide
 * `lib/navegacion/contenido-administracion.ts`; aquí solo se monta.
 *
 * No hay pantallas nuevas salvo la vista previa de la constancia. El expediente
 * son las piezas del alumno (`ContenidoAlumnoOceano`) con los datos del alumno
 * que se eligió en el buscador. Tutores, documentos y mensajes son los paneles
 * del técnico, y reportes y solicitudes de constancia, los del directivo. Cada
 * uno exige su capacidad en el servidor.
 */
import { AdministracionPanel } from "@/app/components/administracion-panel";
import { DatosIncompletosPanel } from "@/app/components/datos-incompletos-panel";
import { ConstanciaEstudiosVistaPrevia } from "@/app/components/constancia-estudios-vista-previa";
import { DocumentosPanel } from "@/app/components/documentos-panel";
import { MensajesInternosPanel } from "@/app/components/mensajes-internos-panel";
import { SeguimientoMedicoExcelPanel } from "@/app/components/seguimiento-medico-excel-panel";
import { PlantillasExcelPanel } from "@/app/components/plantillas-excel-panel";
import { TutoresPanel } from "@/app/components/tutores-panel";
import { necesitaAlumno, type PiezaAdministracion } from "@/lib/navegacion/contenido-administracion";
import { AvisoBuscarAlumno } from "./buscador-expediente-oceano";
import { ContenidoAlumnoOceano, type DatosAlumnoOceano } from "./contenido-alumno-oceano";
import { NumeroControlAlumno } from "./numero-control-alumno";
import { CredencialQrPanel } from "@/app/components/credencial-qr-panel";

export type DatosAdministracionOceano = {
  /** Expediente del alumno elegido, resuelto por el servidor. null = ninguno abierto. */
  alumno: DatosAlumnoOceano | null;
  /** Nombre del ciclo operativo. */
  cicloOperativo: string;
  /** Fechas del ciclo operativo («YYYY-MM-DD»): el «Semestre del … al …» de la constancia. */
  cicloInicio: string | null;
  cicloFin: string | null;
};

export function ContenidoAdministracionOceano({
  pieza,
  modo,
  datos,
}: {
  pieza: PiezaAdministracion;
  modo: string | null;
  datos: DatosAdministracionOceano;
}) {
  const alumno = datos.alumno;
  if (necesitaAlumno(pieza, modo) && !alumno) return <AvisoBuscarAlumno />;

  switch (pieza.tipo) {
    case "alumno":
      // PROMPT AE: la credencial es la MISMA pieza que ve la familia, en modo
      // gestión: lee con `credencial.gestionar` y ofrece «Regenerar».
      if (pieza.pieza === "perfil-credencial") {
        return <CredencialQrPanel key={alumno!.curp} curp={alumno!.curp} gestion />;
      }
      // Las MISMAS piezas que ven el alumno y su tutor. Sin justificar desde el
      // calendario: este rol consulta las justificaciones, no las solicita.
      return <ContenidoAlumnoOceano pieza={pieza.pieza} modo={modo} permitirJustificacion={false} datos={alumno!} />;

    case "constancias":
      if ((modo ?? "").startsWith("Solicitudes")) {
        return <AdministracionPanel pantalla="constancias" modo={modo} />;
      }
      // El número de control se captura aquí mismo: sin él la constancia no se
      // emite, y mandar a otra pantalla a buscarlo sería un rodeo.
      return (
        <div className="flex flex-col gap-4">
          <div className="rounded-2xl border border-[var(--oc-border)] bg-[var(--oc-surface)] px-4 py-3">
            <NumeroControlAlumno
              key={alumno!.curp}
              curp={alumno!.curp}
              valor={alumno!.numeroControl}
              puedeEditar={alumno!.puedeEditarNumeroControl}
            />
          </div>
          <ConstanciaEstudiosVistaPrevia
          datos={{
            nombre: alumno!.nombre,
            curp: alumno!.curp,
            numeroControl: alumno!.numeroControl,
            grado: alumno!.registro.grado,
            carrera: alumno!.registro.carrera,
            inicioSemestre: datos.cicloInicio,
            finSemestre: datos.cicloFin,
          }}
          />
        </div>
      );

    case "reportes":
      return (
        <AdministracionPanel
          pantalla="reportes"
          modo={modo}
          alumno={alumno ? { curp: alumno.curp, nombre: alumno.nombre } : null}
        />
      );

    case "tutores":
      return <TutoresPanel />;

    // 2026-10-25 — Notificaciones: a qué alumnos del ciclo les falta CURP,
    // nombre completo o número de control. El modo filtra por dato.
    case "datos-incompletos":
      return <DatosIncompletosPanel modo={modo} />;

    // 2026-11-30 — el seguimiento médico de muchos alumnos por Excel. No usa
    // el alumno del buscador: la CURP de cada fila dice de quién es.
    case "seguimiento-medico-excel":
      return <SeguimientoMedicoExcelPanel modo={modo} />;

    // PROMPT AH: las plantillas Excel de calificaciones y asistencia.
    case "plantillas-excel":
      return <PlantillasExcelPanel />;

    case "documentos":
      return <DocumentosPanel />;

    case "mensajes-internos":
      return <MensajesInternosPanel />;
  }
}
