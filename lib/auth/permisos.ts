/**
 * permisos.ts — MATRIZ pura rol → capacidades (PROMPT-2/T1).
 *
 * Módulo SIN I/O ni Supabase: solo decide «¿este rol puede esta capacidad?».
 * La matriz que contiene es la de HOY (2026-09-06), deducida de la columna
 * «Guardia hoy» de `docs/sistema/MATRIZ-PERMISOS.md` §5 + la resolución T2
 * del PROMPT-2 (las 13 capacidades con guardias mezcladas). No es la matriz
 * de DESTINO de la §4 (esa se aplica en el prompt 3 con el rol técnico).
 *
 * Regla de oro del PROMPT-2: este prompt NO cambia ni un solo permiso. Si una
 * fila de esta matriz permitiera a un rol hacer algo que hoy no puede, es un
 * bug. La suite `scripts/test-permisos.mjs` lo verifica contra la §5.
 *
 * - Los roles que aquí no figuran para una capacidad la tienen DENEGADA.
 * - `portada.ver` es pública: no requiere sesión (exigir() lo permite).
 * - `accesoAlumno` y `nivelAccesoProfesor` NO viven aquí: son ortogonales
 *   (la capacidad dice QUÉ; ellos dicen SOBRE QUIÉN) y se conservan en las
 *   actions después de exigir().
 */

import { ROLES_PORTAL, type PortalRole } from "./types.ts";
import type { Capacidad } from "./capacidades.ts";

/** Capacidades que no requieren sesión (hoy solo la portada pública). */
export const CAPACIDADES_PUBLICAS: ReadonlySet<Capacidad> = new Set(["portada.ver"]);

/** Matriz HOY: rol → capacidades que puede ejecutar. */
const MATRIZ_HOY: Record<PortalRole, ReadonlySet<Capacidad>> = {
  alumno: new Set<Capacidad>([
    "alumno.ver_perfil",
    "asistencia.ver_alumno",
    "calendario.ver",
    "calificacion.ver",
    "ciclo.ver",
    "horario.ver_alumno",
    // 2026-10-01 (decisión del directivo): el alumno ya NO envía justificantes;
    // los envía su padre o tutor. Sigue viendo los suyos.
    "justificacion.ver_propias",
    "portada.ver",
    // UIs pendientes (2026-09-17): el alumno ve sus actividades y las
    // entrega; pide citas y constancias; escribe al buzón. No gestiona nada.
    "actividad.ver",
    "actividad.entregar",
    "cita.ver_propias",
    "cita.solicitar",
    "constancia.solicitar",
    "constancia.ver_propias",
    "buzon.enviar",
    // 2026-10-01: sus reportes disciplinarios llegan a Notificaciones.
    "reporte.ver_propios",
    // 2026-11-27 (PROMPT AE): su credencial con QR, para descargarla e imprimirla.
    "credencial.ver_propia",
  ]),

  tecnico: new Set<Capacidad>([
    // 2026-11-27 (PROMPT AE): regenerar la credencial QR (revoca la anterior).
    "credencial.gestionar",
    "alumno.borrar_roster", // PROMPT-4/T3
    "alumno.cargar_roster",
    // 2026-10-25: las dos de lectura que estrena Servicio Escolar. El técnico
    // ya carga el roster y las etiquetas, así que poder BAJARLAS no le añade
    // poder: solo le da la vía que antes no existía.
    "alumno.ver_roster",
    "alumno.descargar_etiquetas",
    "alumno.editar_datos_personales",
    "alumno.editar_etiquetas",
    "alumno.editar_estatus",
    "alumno.importar_estatus",
    "alumno.ver_perfil",
    "asignacion.ver",
    "asignacion.editar",
    "calendario.ver",
    "calendario.editar",
    "carga_academica.aplicar",
    "ciclo.ver",
    "ciclo.ver_contexto",
    "ciclo.ver_operativo",
    "ciclo.crear",
    "ciclo.editar",
    "ciclo.activar",
    "ciclo.eliminar",
    "ciclo.clonar_contexto",
    "ciclo.reparar_tabla_legacy",
    "ciclo.borrar_datos", // PROMPT-4/T4
    "documento.ver",
    "documento.subir",
    "documento.eliminar",
    "documento.gestionar_carpetas",
    "documento.asignar_permisos",
    "evaluacion.ver",
    "evaluacion.editar",
    "horario.descargar_plantilla",
    "horario.importar",
    "inscripcion.ver",
    "inscripcion.editar",
    "materia.ver_catalogo",
    "materia.editar_alias",
    "materia.activar_desactivar",
    "noticia.publicar",
    "portada.ver",
    "profesor.cambiar_clave_propia",
    "profesor.ver_credenciales_acceso",
    "profesor.forzar_cambio_clave",
    "semestre.ver",
    "semestre.activar",
    "tutor.ver_lista",
    "tutor.crear",
    "tutor.generar_automaticos",
    "tutor.cambiar_credenciales_propias",
    // 2026-10-25 — el técnico ya administra el roster de ALUMNOS (cargarlo,
    // darlos de baja, borrar el paso entero); el de TUTORES solo lo podía
    // crecer. Estas tres cierran la simetría. Administración escolar NO las
    // recibe: consulta y crea tutores, no administra el roster.
    "tutor.editar",
    "tutor.borrar",
    "tutor.borrar_roster",
    // UIs pendientes (2026-09-17): el técnico NO toca contenido académico
    // (regla del PROMPT-3). Solo entra en la mensajería interna.
    "mensaje_interno.usar",
  ]),

  tutor: new Set<Capacidad>([
    // 2026-11-17 — el «Comentario personal» del alumno VINCULADO. El vínculo
    // activo lo comprueba `resolverAccesoAlumno`, no esta matriz.
    "alumno.editar_comentario_personal",
    "alumno.editar_datos_personales",
    "alumno.editar_etiquetas",
    "alumno.ver_perfil",
    "asistencia.ver_alumno",
    "calendario.ver",
    "calificacion.ver",
    "ciclo.ver",
    "horario.ver_alumno",
    "justificacion.solicitar",
    "justificacion.ver_propias",
    "portada.ver",
    "tutor.cambiar_credenciales_propias",
    "tutor.ver_propio",
    // UIs pendientes (2026-09-17): el tutor ve lo de su vinculado y puede
    // pedir cita y escribir al buzón. NO entrega actividades: eso lo hace el
    // alumno, y el alcance por CURP lo resuelve la action.
    "actividad.ver",
    "cita.ver_propias",
    "cita.solicitar",
    "constancia.solicitar",
    "constancia.ver_propias",
    "buzon.enviar",
    // 2026-10-01: los reportes de su hijo, en el mismo perfil que ve el alumno.
    "reporte.ver_propios",
    // 2026-11-27 (PROMPT AE): la credencial con QR de su alumno vinculado.
    "credencial.ver_propia",
  ]),

  maestro: new Set<Capacidad>([
    "alumno.comentar",
    "alumno.ver_perfil",
    "asistencia.anular",
    "asistencia.subir",
    "asistencia.ver_alumno",
    "asistencia.ver_grupo",
    "calendario.ver",
    "calificacion.ver",
    "calificacion.subir",
    "calificacion.eliminar",
    "ciclo.ver",
    "ciclo.ver_operativo",
    "documento.ver",
    "documento.subir",
    "documento.eliminar",
    "horario.ver_grupo",
    "horario.ver_alumno",
    "horario.descargar_plantilla",
    // 2026-10-01 (decisión del directivo): el profesor ya NO envía justificantes
    // por el alumno; RECIBE los del padre y justifica solo materias de ese día.
    // Cuáles —las suyas, o las que no tienen a quién atribuirse— lo decide
    // `materiasJustificablesPorProfesor`, no la matriz.
    "justificacion.justificar_clase",
    "justificacion.ver_propias",
    "materia.ver_catalogo",
    "materia.mapear_columnas",
    "materia.descargar_plantilla",
    "portada.ver",
    "profesor.cambiar_clave_propia",
    // UIs pendientes (2026-09-17): crea y califica actividades de sus materias,
    // y usa la mensajería interna. No toca reportes ni constancias.
    "actividad.ver",
    "actividad.editar",
    "mensaje_interno.usar",
    // 2026-11-27 (PROMPT AE): la app de pase de lista con QR es SOLO del
    // profesor. Toma materias sin dueño o suelta las suyas (quitársela a otro
    // es del técnico) y marca a un alumno como fuera de escuela al pasar lista.
    "asistencia.pase_qr",
    "materia.tomar_propia",
    "alumno.marcar_fuera_escuela",
    // 2026-12-11 (PROMPT AG): diseña cómo ve el alumno las calificaciones de SUS
    // materias. Que sea el dueño activo lo comprueba `autorizarEdicionPlantilla`
    // en cada action, no la matriz. No tiene `plantilla.editar` (la del plantel).
    "plantilla.editar_materia",
  ]),

  directivo: new Set<Capacidad>([
    // T5 (PROMPT-3): directivo queda en LECTURA del catálogo y del ciclo
    // operativo; pierde la configuración. La §4 del documento es la fuente.
    "alumno.comentar",
    // 2026-11-17 — escribe el «Comentario personal» del expediente.
    "alumno.editar_comentario_personal",
    "alumno.editar_datos_personales",
    "alumno.editar_etiquetas",
    "alumno.editar_estatus",
    // 2026-11-30 — el seguimiento médico por Excel, como Administración escolar
    // (decisión del responsable). Firma con su `PROFESORES.ID`.
    "alumno.importar_seguimiento_medico",
    "alumno.ver_perfil",
    // PROMPT U (2026-10-01): buscar a cualquier alumno en Administración escolar ›
    // Alumnos / Tutores. SOBRE QUIÉN ya lo decidía `resolverAccesoAlumno` (a todos);
    // esto solo abre el buscador, el mismo de Administración escolar.
    "alumno.ver_expediente",
    "asistencia.anular",
    // Fase 0 (rediseño Océano, 2026-09-10): AMPLIACIÓN decidida por el
    // responsable, no reparación de un descuido — antes la §4 decía X aquí.
    // El directivo sube asistencia sin depender de asignaciones (R-4).
    "asistencia.subir",
    "asistencia.ver_alumno",
    "asistencia.ver_grupo",
    "calendario.ver",
    "calificacion.ver",
    "calificacion.subir",
    "calificacion.eliminar",
    // PROMPT X (2026-10-24): la boleta deja de subirse; el directivo la ACTIVA
    // por parcial y el sistema la arma en el navegador. Solo él.
    "boleta.activar",
    // PROMPT AD (2026-11-26): el registro por parcial lo sube dirección. Solo él.
    "registro_parciales.cargar",
    // PROMPT AG (2026-12-11): el diseño de las cuatro vistas, para toda la escuela
    // o para cualquier materia. Lo mismo que Administración escolar.
    "plantilla.editar",
    "plantilla.editar_materia",
    // Fase 0 (Océano): lectura de ciclos. Sin ella
    // actionListarCiclosEscolares rechazaba al directivo.
    "ciclo.ver",
    // ciclo.ver_operativo NO se mueve (T5.3): de ella depende toda la subida
    // de asistencia (actionObtenerCicloActual).
    "ciclo.ver_operativo",
    "documento.ver",
    "documento.subir",
    "documento.eliminar",
    "documento.gestionar_carpetas",
    "documento.asignar_permisos",
    "horario.descargar_plantilla",
    "horario.ver_alumno",
    "horario.ver_grupo",
    "justificacion.resolver",
    // Fase 0 (Océano): con solicitar + resolver, directivo puede pedir y
    // aprobar la misma justificación (supervisión global; intencionado).
    "justificacion.solicitar",
    "justificacion.ver_propias",
    "justificacion.ver_todas",
    "materia.descargar_plantilla",
    "materia.mapear_columnas",
    "materia.ver_catalogo",
    "noticia.publicar",
    "portada.ver",
    "profesor.cambiar_clave_propia",
    "semestre.ver",
    "tutor.cambiar_credenciales_propias",
    "tutor.ver_propio",
    // UIs pendientes (2026-09-17): es quien resuelve. Reportes, citas,
    // constancias y buzón son suyos; también crea actividades (R-4: opera sin
    // depender de asignaciones).
    "actividad.ver",
    "actividad.editar",
    "reporte.ver",
    "reporte.crear",
    "reporte.anular",
    "cita.gestionar",
    // 2026-09-25: las SOLICITUDES de constancia las acepta solo Administración
    // escolar (decisión del responsable). Dirección la genera directamente, por
    // la CURP del alumno, sin pasar por una solicitud.
    "constancia.emitir",
    "buzon.ver",
    "mensaje_interno.usar",
    // 2026-11-27 (PROMPT AE): marca y levanta «fuera de escuela».
    "alumno.marcar_fuera_escuela",
    "alumno.quitar_fuera_escuela",
  ]),

  // 2026-09-24 — Administración escolar. Administra a las PERSONAS y sus
  // trámites: expediente completo del alumno (lectura de todo lo que se ve de él
  // y edición de sus datos), tutores, reportes, constancias, documentos y
  // mensajes. Como el técnico, no toca contenido académico: no califica, no pasa
  // lista, no configura el ciclo ni el catálogo. Sobre QUÉ alumno puede actuar
  // lo decide `resolverAccesoAlumno` (a todos, como el directivo).
  administracion: new Set<Capacidad>([
    // Expediente: buscar a cualquier alumno y ver todo lo que se ve de él.
    "alumno.ver_expediente",
    "alumno.ver_perfil",
    "asistencia.ver_alumno",
    "calendario.ver",
    "calificacion.ver",
    "ciclo.ver",
    "horario.ver_alumno",
    "justificacion.ver_propias",
    // …y modificar sus datos.
    // 2026-11-17 — escribe el «Comentario personal» del expediente.
    "alumno.editar_comentario_personal",
    "alumno.editar_datos_personales",
    "alumno.editar_etiquetas",
    "alumno.editar_estatus",
    // El número de control es institucional: lo captura la escuela, no el tutor
    // (que sí edita datos personales). Por eso es una capacidad aparte.
    "alumno.editar_numero_control",
    // 2026-11-30 — el seguimiento médico de muchos alumnos por Excel, con su
    // plantilla. Firma la edición con su `PROFESORES.ID`, como al editar uno.
    "alumno.importar_seguimiento_medico",
    // Tutores.
    "tutor.ver_lista",
    "tutor.crear",
    "tutor.generar_automaticos",
    // Trámites escolares.
    "reporte.ver",
    "reporte.crear",
    "reporte.anular",
    // El Expediente monta la MISMA pieza de Notificaciones que el alumno.
    "reporte.ver_propios",
    "constancia.gestionar",
    "constancia.emitir",
    // Documentos: las cinco, como directivo y técnico. Con solo ver/subir no
    // vería nada hasta que alguien le asignara carpeta por carpeta.
    "documento.ver",
    "documento.subir",
    "documento.eliminar",
    "documento.gestionar_carpetas",
    "documento.asignar_permisos",
    "mensaje_interno.usar",
    "portada.ver",
    // Es una fila de PROFESORES: cambia su clave como cualquier personal.
    "profesor.cambiar_clave_propia",
    // 2026-11-27 (PROMPT AE): levanta «fuera de escuela» y regenera la
    // credencial con QR del alumno (revoca la anterior).
    "alumno.marcar_fuera_escuela",
    "alumno.quitar_fuera_escuela",
    "credencial.gestionar",
    // 2026-12-11 (PROMPT AG, decisión del responsable): edita el DISEÑO de la
    // boleta, el registro, las calificaciones y la asistencia, como el directivo.
    // No es contenido académico: la plantilla no toca una sola nota.
    "plantilla.editar",
    "plantilla.editar_materia",
  ]),

  /**
   * Servicio Escolar (2026-10-25) — el alumno que hace su servicio social.
   *
   * Es el rol más pequeño del portal, y la lista corta NO es un recorte
   * pendiente de crecer: es la función. Consulta el padrón y se lleva los
   * archivos; lo que esté mal se lo enseña en persona a quien sí puede
   * corregirlo. Ninguna de estas cinco escribe en ninguna tabla.
   *
   * En particular NO tiene: `alumno.cargar_roster` ni `alumno.editar_*` (son
   * escrituras), `alumno.ver_expediente` (abriría el expediente completo de
   * cualquiera, con boleta y asistencia), ni mensajería, documentos o trámites.
   */
  servicio_escolar: new Set<Capacidad>([
    // 2026-11-16 — el rol cambia de oficio: deja de consultar el padrón y pasa
    // a CAPTURAR ASISTENCIA, que es el trabajo que se le quiere encomendar.
    // `alumno.ver_roster` y `alumno.descargar_etiquetas` se retiraron con sus
    // dos pestañas (ver `PESTANAS_APAGADAS` en el mapa): nada se borró, y
    // devolverlas es volver a escribirlas aquí.
    //
    // Sube en CUALQUIER materia, tenga profesor o no. Desde 2026-11-17 subir
    // asistencia es CAPTURAR: no da la propiedad de la materia (esa la asigna
    // el técnico en `asignaciones_profesor`), así que no le quita la materia a
    // nadie. La guarda de alcance del 2026-11-16 se retiró con el traspaso.
    "asistencia.subir",
    "asistencia.anular", // puede deshacer su propio error sin depender de nadie
    "asistencia.ver_grupo", // listar los grupos a los que subir
    "horario.ver_grupo", // las materias del grupo salen del horario, no de asignaciones
    // Necesita saber en qué ciclo y parcial está capturando.
    "ciclo.ver_operativo",
    "ciclo.ver",
    // Es una fila de PROFESORES: cambia su clave como cualquier personal.
    "profesor.cambiar_clave_propia",
  ]),
};

/** ¿Puede `rol` ejecutar `capacidad`? rol null = sin sesión (solo públicas). */
export function puede(rol: PortalRole | null, capacidad: Capacidad): boolean {
  if (CAPACIDADES_PUBLICAS.has(capacidad)) return true;
  if (!rol) return false;
  return MATRIZ_HOY[rol]?.has(capacidad) ?? false;
}

/** Roles que pueden ejecutar una capacidad (para la UI y el informe). */
export function rolesDe(capacidad: Capacidad): PortalRole[] {
  if (CAPACIDADES_PUBLICAS.has(capacidad)) {
    return [...ROLES_PORTAL];
  }
  return (Object.keys(MATRIZ_HOY) as PortalRole[]).filter((r) => MATRIZ_HOY[r]?.has(capacidad));
}

/** Acceso directo a la matriz (para la suite y el generador de informe). */
export function matrizHoy(): Record<PortalRole, Capacidad[]> {
  return (Object.keys(MATRIZ_HOY) as PortalRole[]).reduce(
    (acc, r) => {
      acc[r] = [...MATRIZ_HOY[r]!].sort();
      return acc;
    },
    {} as Record<PortalRole, Capacidad[]>,
  );
}


/** Comparaciones de rol permitidas FUERA de permisos.ts se hacen vía estos
 *  helpers: así el único sitio con `rol ===/!==` es este módulo (criterio de
 *  terminado §9.1 del PROMPT-2). Para el alcance de un registro (sobre quién)
 *  se conservan accesoAlumno / nivelAccesoProfesor tal cual.
 */
export function esRol(rol: PortalRole | null | undefined, esperado: PortalRole): boolean {
  return rol === esperado;
}

