/**
 * capacidades.ts — LISTA CERRADA de capacidades del sistema (PROMPT-2/T1).
 *
 * Una capacidad dice QUÉ puede hacer un rol. El rol nunca se pregunta en
 * app/actions: cada action declara la capacidad que exige con `exigir()` y la
 * matriz `rol → capacidades` vive en `lib/auth/permisos.ts` (módulo puro).
 *
 * La lista sale de la §5 de `docs/sistema/MATRIZ-PERMISOS.md` (inventario
 * generado, 2026-09-06) + las capacidades nuevas que resultaron de la
 * resolución T2 del PROMPT-2 (divisiones documentadas en §4 del documento):
 *   - `ciclo.ver_contexto`        (ver contexto académico y detalle admin del
 *     ciclo; hoy solo directivo);
 *   - `ciclo.ver_operativo`       (leer el nombre del ciclo operativo; hoy
 *     directivo/maestro);
 *   - `horario.descargar_plantilla` (descargar la plantilla de horario; hoy
 *     directivo/maestro — separada de `horario.importar` que es solo directivo).
 *
 * Que TypeScript rechace una capacidad inventada es medio trabajo hecho: si una
 * action exige una capacidad que no está aquí, no compila.
 */

export const CAPACIDADES = [
  // Alumno
  "alumno.ver_perfil",
  "alumno.editar_datos_personales",
  "alumno.editar_etiquetas",
  // 2026-11-17: escribir el «Comentario personal» del expediente. Separada de
  // `alumno.editar_datos_personales` A PROPÓSITO: esa la tiene también el técnico
  // (carga el padrón) y esta nota es solo del directivo, de administración y del
  // tutor vinculado. La regla: lib/escolar/alumno/comentario-personal-puro.ts.
  "alumno.editar_comentario_personal",
  "alumno.editar_estatus",
  "alumno.comentar",
  "alumno.importar_estatus",
  "alumno.cargar_roster",
  "alumno.borrar_roster", // PROMPT-4/T3: sacar del roster (previsualizar→confirmar)
  "alumno.ver_expediente", // 2026-09-24: buscar a CUALQUIER alumno y abrir su expediente
  "alumno.editar_numero_control", // 2026-09-24: capturar el número de control (va en la constancia)
  // 2026-10-25 — las dos de SOLO LECTURA del rol Servicio Escolar. Existen
  // separadas de `alumno.cargar_roster` justamente porque aquella escribe:
  // quien solo consulta no puede heredar la que sincroniza el padrón.
  "alumno.ver_roster", // listar el roster del ciclo por grado/grupo/carrera y descargarlo
  "alumno.descargar_etiquetas", // descargar etiquetas y situación médica (no editarlas)
  // 2026-11-30 — subir por Excel el seguimiento médico de muchos alumnos a la
  // vez y bajar su plantilla. Aparte de `alumno.editar_datos_personales` A
  // PROPÓSITO: esa la tienen el tutor y el técnico para UN alumno; esta escribe
  // sobre toda la escuela y da de alta etiquetas nuevas. Administración escolar
  // y Dirección (esta, por decisión del responsable el mismo 2026-11-30).
  "alumno.importar_seguimiento_medico",
  // Asignaciones profesor → materia
  "asignacion.ver",
  "asignacion.editar",
  // Asistencia
  "asistencia.subir",
  "asistencia.anular",
  "asistencia.ver_grupo",
  "asistencia.ver_alumno",
  // 2026-11-27 (PROMPT AE): pasar lista con la app instalable escaneando el QR
  // de la credencial. Aparte de `asistencia.subir` A PROPÓSITO: Servicio Escolar
  // y el directivo suben por Excel, pero la app es solo del profesor.
  "asistencia.pase_qr",
  // Alumno fuera de escuela: inscrito del que no se sabe si regresará. Lo marca
  // quien pasa lista; levantar la marca es de Administración y del Directivo.
  "alumno.marcar_fuera_escuela",
  "alumno.quitar_fuera_escuela",
  // Credencial con QR: verla y descargarla (alumno y tutor, la suya) y
  // regenerarla, que revoca la anterior (Administración y Técnico).
  "credencial.ver_propia",
  "credencial.gestionar",
  // Calendario
  "calendario.ver",
  "calendario.editar",
  // Calificaciones
  "calificacion.ver",
  "calificacion.subir",
  "calificacion.eliminar",
  // 2026-10-24 (PROMPT X): activar y desactivar la boleta de un parcial para el
  // plantel, un grado o un grupo. VERLA no es esta capacidad: es `calificacion.ver`
  // con su alcance, y el alumno solo la ve si hay una activación que lo cubra.
  "boleta.activar",
  // 2026-11-26 (PROMPT AD): subir el libro del registro por parcial (el de SISEMS),
  // una hoja por grupo. ACTIVARLO para la familia es `boleta.activar`, con
  // documento «registro_parciales»; VERLO, `calificacion.ver` con su alcance.
  "registro_parciales.cargar",
  // 2026-12-11 (PROMPT AG): el DISEÑO de cuatro vistas —boleta, registro por
  // parcial, calificaciones de una materia y calendario de asistencia—, no sus
  // datos. Son dos porque el alcance cambia quién puede:
  //   · `plantilla.editar`: la del plantel (toda la escuela) de las cuatro vistas
  //     y la de CUALQUIER materia. Directivo y Administración escolar.
  //   · `plantilla.editar_materia`: la puerta de las actions de alcance materia
  //     (solo la vista de calificaciones). La tiene también el maestro, pero a él
  //     se le exige además ser el dueño activo de esa materia, y eso no lo dice la
  //     matriz: lo decide `autorizarEdicionPlantilla` (plantilla-vista-puro.ts).
  "plantilla.editar",
  "plantilla.editar_materia",
  // Carga académica
  "carga_academica.aplicar",
  // Ciclo
  "ciclo.ver",
  "ciclo.ver_contexto",
  "ciclo.ver_operativo",
  "ciclo.crear",
  "ciclo.editar",
  "ciclo.activar",
  "ciclo.eliminar",
  "ciclo.clonar_contexto",
  "ciclo.reparar_tabla_legacy",
  "ciclo.borrar_datos", // PROMPT-4/T4: deshacer los datos de un paso del configurador
  // Documentos
  "documento.ver",
  "documento.subir",
  "documento.eliminar",
  "documento.gestionar_carpetas",
  "documento.asignar_permisos",
  // Evaluaciones (parciales)
  "evaluacion.ver",
  "evaluacion.editar",
  // Horario
  "horario.importar",
  "horario.descargar_plantilla",
  "horario.ver_grupo",
  "horario.ver_alumno",
  // Inscripciones
  "inscripcion.ver",
  "inscripcion.editar",
  // Justificaciones
  "justificacion.solicitar",
  "justificacion.ver_propias",
  "justificacion.ver_todas",
  "justificacion.resolver",
  // 2026-10-01: el profesor justifica MATERIAS de un día a partir de la
  // solicitud del padre (no el día completo, que es `resolver`, del directivo).
  "justificacion.justificar_clase",
  // Materias
  "materia.ver_catalogo",
  "materia.editar_alias",
  "materia.activar_desactivar",
  "materia.mapear_columnas",
  "materia.descargar_plantilla",
  // 2026-11-27 (PROMPT AE): el profesor toma una materia SIN dueño o suelta una
  // suya. Quitarle la materia a otro sigue siendo `asignacion.editar` (técnico).
  "materia.tomar_propia",
  // Noticias / portada
  // ── UIs pendientes (2026-09-17) ──────────────────────────────────────────
  // Capacidades de las pantallas que el diseño dibujaba y el sistema no
  // soportaba. Se añaden juntas porque son un solo cambio de alcance.
  //
  // Actividades — tareas por materia, con entrega del alumno.
  "actividad.ver",
  "actividad.editar",
  "actividad.entregar",
  // Reportes disciplinarios. `anular` va aparte de `crear` porque anular toca
  // el historial de un alumno y no es lo mismo que levantar un reporte.
  "reporte.ver",
  "reporte.crear",
  "reporte.anular",
  // 2026-10-01: los reportes de UN alumno, dentro del alcance de la sesión
  // (Perfil › Notificaciones). No es `reporte.ver`, que lista todos los del ciclo.
  "reporte.ver_propios",
  // Citas. Una entidad, dos lados: quien la pide y quien la resuelve.
  "cita.ver_propias",
  "cita.solicitar",
  "cita.gestionar",
  // Constancias (Recursos administrativos).
  "constancia.solicitar",
  "constancia.gestionar",
  "constancia.ver_propias", // 2026-09-25: ver el estado de las constancias pedidas (alumno y tutor)
  "constancia.emitir", // 2026-09-25: generar la constancia de un alumno directamente, por su CURP
  // Buzón: alumnos y tutores escriben, la dirección lee.
  "buzon.enviar",
  "buzon.ver",
  // Mensajes internos entre personal. NO es el chat global retirado.
  "mensaje_interno.usar",
  "noticia.publicar",
  "portada.ver",
  // Profesores
  "profesor.cambiar_clave_propia",
  "profesor.ver_credenciales_acceso",
  "profesor.forzar_cambio_clave",
  // Semestres
  "semestre.ver",
  "semestre.activar",
  // Tutores
  "tutor.ver_lista",
  "tutor.crear",
  "tutor.generar_automaticos",
  "tutor.ver_propio",
  "tutor.cambiar_credenciales_propias",
  // 2026-10-25: los 460 tutores activos se generaron automáticamente y no
  // tienen teléfono, correo ni CURP (458 tampoco nombre). Capturar y corregir
  // ese contacto es trabajo de persona, y hasta hoy no había por dónde.
  "tutor.editar", // corregir los datos del tutor de un alumno
  "tutor.borrar", // quitarle el tutor a un alumno (desactiva, no borra filas)
  "tutor.borrar_roster", // desactivar el roster de tutores completo
] as const;

export type Capacidad = (typeof CAPACIDADES)[number];
