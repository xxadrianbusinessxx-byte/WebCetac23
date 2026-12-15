/** Nombres exactos de tablas en Supabase (como en Name_of_archives_excels_CSVs). */
export const TABLA_ALUMNOS = "ALUMNOS";
export const TABLA_PROFESORES = "PROFESORES";
export const TABLA_COMENTARIOS = "COMENTARIOS";
export const TABLA_COMENTARIOS_PROFESORES = "COMENTARIOS PROFESORES";
export const TABLA_ETIQUETAS_STATUS = "ETIQUETAS (STATUS)";
export const TABLA_ETIQUETAS_PERSONALES = "ETIQUETAS PERSONALES";
export const TABLA_CARPETAS = "CARPETAS";
export const TABLA_DOCUMENTOS = "DOCUMENTOS";
export const TABLA_PERMISOS_CARPETAS = "PERMISOS CARPETAS";
export const TABLA_CALENDARIO_ESCOLAR = "calendario_escolar";
export const TABLA_CLASES_IMPARTIDAS = "clases_impartidas";
export const TABLA_ASISTENCIA_ALUMNOS = "asistencia_alumnos";
export const TABLA_CONFIGURACION_CLASES_PROFESOR = "configuracion_clases_profesor";
/**
 * HORARIO SEMANAL OFICIAL (ciclo escolar).
 * Fuente única de verdad de «qué clases están programadas para un grupo en un
 * día de la semana». NO es asistencia: ver supabase/crear-horario-semanal.sql.
 */
export const TABLA_HORARIO_SEMANAL = "horario_semanal";
export const TABLA_TUTORES = "tutores";
export const TABLA_TUTOR_ALUMNOS = "tutor_alumnos";
export const TABLA_TUTOR_CREDENCIALES_INICIALES = "tutor_credenciales_iniciales";
export const TABLA_JUSTIFICACIONES_ASISTENCIA = "justificaciones_asistencia";
/** C4.25 — Mensajes administrativos directivo → tutor asociados a una justificación. */
export const TABLA_MENSAJES_JUSTIFICACION = "mensajes_justificacion";

/** Catálogo académico (FASE C1). Tablas nuevas; ver supabase/crear-tablas-catalogo-academico.sql. */
export const TABLA_PERIODOS = "periodos";
/** FASE CICLO — periodos de evaluación (parciales) dentro de un ciclo escolar.
 *  Ver supabase/crear-periodos-evaluacion.sql y lib/escolar/evaluaciones.ts. */
export const TABLA_PERIODOS_EVALUACION = "periodos_evaluacion";
export const TABLA_CARRERAS = "carreras";
/** Portada pública: carrusel e imágenes por carrera (PROMPT L). Los archivos viven en Cloudinary. */
export const TABLA_PORTADA_MEDIOS = "portada_medios";
/** Portada pública: enlaces y datos de contacto configurables (PROMPT L). */
export const TABLA_PORTADA_AJUSTES = "portada_ajustes";
/** Portada pública: el video (enlace de YouTube o TikTok) y el texto de cada carrera (PROMPT U). */
export const TABLA_PORTADA_CARRERAS = "portada_carreras";

/** Calificaciones normalizadas (migración Opción B, 2026-09-30). Sustituye a
 *  las tablas físicas por materia: una fila = una nota de un alumno. */
export const TABLA_CALIFICACIONES = "calificaciones";
/** Boleta generada (PROMPT X, 2026-10-24): qué parcial tiene la boleta ACTIVADA y
 *  para quién (plantel, grado o grupo). La boleta en sí no se guarda: se arma al
 *  leer. Ver supabase/crear-boletas-activacion.sql. */
export const TABLA_BOLETAS_ACTIVACION = "boletas_activacion";
/** Registro por parcial (PROMPT AD, 2026-11-26): la nota que sube dirección del
 *  libro de SISEMS, con la materia tal cual el libro. Aparte de `calificaciones`.
 *  Ver supabase/crear-registro-parciales.sql. */
export const TABLA_REGISTRO_PARCIALES = "registro_parciales";
/** Una fila por hoja confirmada del registro: el recibo de la carga. */
export const TABLA_REGISTRO_PARCIALES_CARGAS = "registro_parciales_cargas";
/** Pase de lista con QR (PROMPT AE, 2026-11-27). Ver supabase/crear-pase-lista-qr.sql.
 *  La clave opaca del QR de la credencial: una activa por CURP. */
export const TABLA_ALUMNO_CREDENCIALES = "alumno_credenciales";
/** Detalle por bloque del pase de lista; el resumen sigue en asistencia_alumnos. */
export const TABLA_ASISTENCIA_BLOQUES = "asistencia_bloques";
/** Alumno inscrito del que no se sabe si regresará: no se le escribe asistencia. */
export const TABLA_ALUMNO_FUERA_DE_ESCUELA = "alumno_fuera_de_escuela";
/** Plantillas Excel (PROMPT AH, 2026-12-15): la plantilla .xlsx de calificaciones
 *  y asistencia, de la escuela o de una materia (borrador y publicada). Ver
 *  supabase/crear-plantillas-excel.sql. */
export const TABLA_PLANTILLAS_VISTA = "plantillas_vista";
/** Excel publicados (PROMPT AH): el último .xlsx con datos de cada clave; es
 *  PRESENTACIÓN, los datos siguen en sus tablas. */
export const TABLA_EXCELS_VISTA = "excels_vista";
/** El profesor pide al técnico corregir el dueño de una materia. */
export const TABLA_ASIGNACION_SOLICITUDES = "asignacion_solicitudes";
export const TABLA_MATERIAS = "materias";
export const TABLA_GRUPOS = "grupos";
export const TABLA_GRUPO_MATERIAS = "grupo_materias";
export const TABLA_INSCRIPCIONES_ALUMNO = "inscripciones_alumno";
export const TABLA_ASIGNACIONES_PROFESOR = "asignaciones_profesor";
/** C4.14 — Estado activo/inactivo de la oferta por semestre (grado) y periodo. */
export const TABLA_SEMESTRES = "academico_semestres";

/** FASE 2 — Módulo etiquetas dinámicas (alumno_etiquetas). */
export const TABLA_ALUMNO_ETIQUETAS = "alumno_etiquetas";




/** Tipos de día del calendario escolar (columna `tipo`). */
export const TIPOS_DIA_CALENDARIO = [
  "clase",
  "festivo",
  "mantenimiento",
  "descanso",
] as const;
export type TipoDiaCalendario = (typeof TIPOS_DIA_CALENDARIO)[number];


/** Bucket de Storage para documentos institucionales. */

export const BUCKET_DOCUMENTOS = "documentos-institucionales";

/** Niveles de permiso sobre una carpeta (heredados a subcarpetas). */
export const NIVELES_PERMISO = ["ver", "subir", "eliminar"] as const;
export type NivelPermiso = (typeof NIVELES_PERMISO)[number];

/** Tamaño máximo por archivo (20MB). */
export const DOCUMENTO_MAX_BYTES = 20 * 1024 * 1024;


export const COMENTARIO_MAX_LENGTH = 200;

/** Títulos de etiquetas personales (ETIQUETAS PERSONALES, EMPTY1–3). */
export const ETIQUETAS_ESTATUS_KEYS = ["EMPTY1", "EMPTY2", "EMPTY3"] as const;

/** Valores de etiquetas personales (ETIQUETAS PERSONALES, EMPTY4–6). */
export const ETIQUETAS_PERSONALES_KEYS = ["EMPTY4", "EMPTY5", "EMPTY6"] as const;

export const CLOUDINARY_FOLDER = "cetac23";

/**
 * UIs pendientes (2026-09-17) y ciclo. Antes cada módulo declaraba su nombre y
 * este registro no las conocía; por eso se colaban como materias
 * (`materia/tablas-sistema.ts`). Los módulos de dominio las importan de aquí.
 */
export const TABLA_ACTIVIDADES = "actividades";
export const TABLA_ACTIVIDAD_ENTREGAS = "actividad_entregas";
export const TABLA_REPORTES_ALUMNO = "reportes_alumno";
export const TABLA_CITAS = "citas";
/** Agenda de la dirección (supabase/crear-agenda-citas.sql, 2026-10-01). */
export const TABLA_CITAS_FRANJAS = "citas_franjas";
export const TABLA_CITAS_DIAS_BLOQUEADOS = "citas_dias_bloqueados";
export const TABLA_SOLICITUDES_CONSTANCIA = "solicitudes_constancia";
export const TABLA_BUZON_MENSAJES = "buzon_mensajes";
export const TABLA_MENSAJES_INTERNOS = "mensajes_internos";
export const TABLA_CICLO_TRANSICIONES = "ciclo_transiciones";
/** Traspasos de asistencia entre materias (supabase/crear-rpc-traspasar-materia.sql). */
export const TABLA_ASISTENCIA_TRASPASOS_HISTORICO = "asistencia_traspasos_historico";
/** Quién editó el seguimiento médico del alumno y cuándo; solo se añade
 *  (supabase/crear-historial-seguimiento-medico.sql, 2026-10-01). */
export const TABLA_SEGUIMIENTO_MEDICO_HISTORIAL = "seguimiento_medico_historial";
/** Etiquetas del seguimiento médico que no son columna de ETIQUETAS PERSONALES:
 *  las da de alta la subida por Excel (supabase/crear-seguimiento-medico-etiquetas.sql,
 *  2026-11-30). Su valor por alumno vive en `seguimiento_medico_valores`. */
export const TABLA_SEGUIMIENTO_MEDICO_ETIQUETAS = "seguimiento_medico_etiquetas";
export const TABLA_SEGUIMIENTO_MEDICO_VALORES = "seguimiento_medico_valores";
