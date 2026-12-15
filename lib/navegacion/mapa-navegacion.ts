/**
 * mapa-navegacion.ts — MÓDULO PURO. El mapa de los tres niveles de navegación
 * del rediseño Océano, para los seis roles.
 *
 * La gramática del diseño tiene tres niveles, no dos:
 *   1. Barra superior  — pestañas globales. VARÍAN POR ROL.
 *   2. Sidebar         — apartados de la pestaña activa.
 *   3. Barra de modo   — sub-vistas del apartado, arriba a la derecha.
 *
 * Este módulo es DATO, no interfaz: el shell lo consume y pinta. Tenerlo escrito
 * a mano en el JSX significaría que cambiar un apartado obliga a tocar React, y
 * que nadie puede verificar el mapa sin arrancar la aplicación.
 *
 * ── Tres estados, y la diferencia importa ──────────────────────────────────
 *   activo   — responde.
 *   apagado  — se dibuja, no navega, con texto explícito. Existe para ese rol
 *              y le llegará.
 *   ausente  — NO está en este mapa. Lo denegado por capacidad no se dibuja.
 *
 * Enseñar a un técnico una pestaña «Boleta» apagada le promete algo que nunca
 * tendrá: el técnico no tiene ninguna capacidad de `calificacion.*`. Por eso
 * «denegado» no es un estado de este módulo — es una ausencia.
 *
 * ── Lo que este módulo NO hace ─────────────────────────────────────────────
 * No decide permisos. La autorización real vive en `lib/auth/permisos.ts` y se
 * exige en cada Server Action con `exigir()`. Este mapa dice qué se DIBUJA;
 * la action dice qué se PUEDE. Si divergen, manda la action y es un bug del
 * mapa (regla 4 del PROMPT-3: un botón visible que el servidor rechaza).
 */
import type { PortalRole } from "../auth/types.ts";

/**
 * TRES estados, no dos. La distinción entre los dos últimos es la que pidió el
 * responsable el 2026-09-11 y cambia qué ve el usuario:
 *
 *   activo   — responde de verdad: lee y escribe contra el servidor.
 *   maqueta  — SE NAVEGA y se ve la pantalla tal como está dibujada en Figma,
 *              pero NO opera: los botones no hacen nada y los modos cambian la
 *              vista sin tocar el backend. Es visualización, no simulación —
 *              no inventa datos ni finge que guardó.
 *   apagado  — solo se dibuja el rótulo del apartado, deshabilitado. Se usa
 *              cuando NO HAY NADA QUE ENSEÑAR: el diseño no dibujó esa
 *              pantalla, así que no hay maqueta posible.
 *
 * Por qué importa la diferencia entre `maqueta` y `apagado`: el criterio no es
 * «¿tiene backend?» sino «¿existe el frame en Figma?». Citas, Reportes,
 * Constancias, Buzón y Actividades están dibujados por completo y se pueden
 * enseñar; Recursos, Chat y Sesiones programadas aparecen como rótulo en el
 * sidebar y ningún frame muestra su contenido. Inventarles una pantalla sería
 * diseñar, no migrar.
 */
export type EstadoApartado = "activo" | "maqueta" | "apagado";

/** Por qué está apagado. Cambia el texto que ve el usuario, y no son
 *  intercambiables: uno explica una dependencia real, el otro una decisión. */
export type RazonApagado = "sin-datos" | "decision";

export const TEXTO_APAGADO: Record<RazonApagado, string> = {
  "sin-datos": "Disponible cuando se defina su estructura de datos.",
  decision: "Disponible próximamente.",
};

/** Aviso que acompaña a toda maqueta. No se oculta: quien la ve tiene que
 *  saber que lo que pulse no va a guardar nada. */
export const TEXTO_MAQUETA =
  "Vista previa del diseño. Los controles todavía no operan: falta estructurar sus datos.";

export type Apartado = {
  id: string;
  label: string;
  estado: EstadoApartado;
  /** Solo cuando `estado === "apagado"`. */
  razon?: RazonApagado;
  /** Nivel 3. Lista vacía = el apartado no tiene sub-vistas. */
  modos: string[];
};

export type Pestana = {
  id: string;
  label: string;
  apartados: Apartado[];
};

const act = (id: string, label: string, modos: string[] = []): Apartado => ({
  id,
  label,
  estado: "activo",
  modos,
});

const off = (
  id: string,
  label: string,
  razon: RazonApagado,
  modos: string[] = [],
): Apartado => ({ id, label, estado: "apagado", razon, modos });

/**
 * Maqueta: hay frame en Figma, así que se enseña. Navega y no opera.
 *
 * Hoy el mapa NO declara ninguna —las cinco que había pasaron a funcionar el
 * 2026-09-17— y por eso se EXPORTA: el mecanismo se conserva para el día que
 * vuelva a dibujarse una pantalla antes de tener su backend. Borrarlo obligaría
 * a reinventarlo y dejaría `TEXTO_MAQUETA` huérfano.
 */
export const maq = (id: string, label: string, modos: string[] = []): Apartado => ({
  id,
  label,
  estado: "maqueta",
  modos,
});

// ── Alumno y tutor comparten mapa ──────────────────────────────────────────
// El tutor añade un selector de alumno vinculado que fija el alcance de toda la
// navegación, pero los apartados son los mismos: ve lo de su hijo, no otra cosa.
//
// SALVO UNO. El tutor tiene un apartado que el alumno no:
// `actionListarMensajesDelTutor` devuelve los mensajes dirigidos AL TUTOR
// —`destinatario_tipo = "tutor"`, con marca de leído— de TODOS sus alumnos a la
// vez. Es una bandeja personal y CRUZA el alcance del selector: no habla del
// alumno elegido, habla del tutor.
//
// Por eso no es un modo de Notificaciones —mezclaría «lo de este hijo» con «lo
// mío» en el mismo sitio— sino un apartado propio, el último, y su rótulo dice
// de quién es. Decisión del responsable, 2026-09-11.
//
// Consecuencia: la pestaña Perfil ya NO es el mismo objeto para los dos roles.
// Las otras tres sí lo siguen siendo.
const PERFIL_ALUMNO: Pestana = {
  id: "perfil",
  label: "Perfil",
  apartados: [
    act("notificaciones", "Notificaciones", ["Comentarios", "Justificaciones", "Reportes", "Faltas"]),
    act("informacion-personal", "Información personal"),
    act("seguimiento-semestral", "Seguimiento semestral"),
    // PROMPT X (2026-10-24): era «Estatus académico» y enseñaba el registro legacy.
    // Ahora es la boleta generada, que el alumno y el tutor ven solo cuando el
    // directivo la activa. Mismo sitio en la lista.
    act("boleta", "Boleta"),
    act("seguimiento-medico", "Seguimiento médico"),
    // ENCENDIDO (2026-09-17): ya hay datos. Lee la MISMA tabla `citas` que
    // «Administración escolar › Citas» del directivo — una entidad, dos vistas.
    act("sesiones-programadas", "Sesiones programadas"),
    // 2026-09-25: el sistema de citas aplicado a la constancia de estudios —
    // asunto, motivo y día para recogerla—. Solo Administración escolar la acepta.
    act("constancias", "Constancias de estudios"),
    // PROMPT AE (2026-11-27): la credencial con QR que el profesor escanea al
    // pasar lista. Se descarga e imprime desde aquí.
    act("credencial", "Credencial"),
  ],
};

/** Perfil del TUTOR: lo mismo que el alumno más su bandeja. El rótulo dice «Mis»
 *  a propósito: es lo único de esta pestaña que no habla del alumno elegido. */
const PERFIL_TUTOR: Pestana = {
  id: "perfil",
  label: "Perfil",
  apartados: [...PERFIL_ALUMNO.apartados, act("mensajes-tutor", "Mis mensajes")],
};

const MATERIAS_ALUMNO: Pestana = {
  id: "materias",
  label: "Materias",
  apartados: [
    // MAQUETA: el diseño dibuja las dos pantallas —la lista con sus tarjetas
    // VENCIDA/ACTIVA y el detalle con descripción, dropzone y «Subir actividad»
    // más el peso (20 %)—. Se enseñan; subir no hace nada todavía.
    act("actividades", "Actividades y tareas", ["Lista", "Detalle"]),
    act("calificacion", "Calificación"),
    // Recursos aparece en el sidebar de los tres roles y NINGÚN frame dibuja su
    // contenido. No hay maqueta posible sin inventarla.
    // ENCENDIDO (2026-09-17). No hizo falta un sistema nuevo: «Recursos» es
    // literalmente Documentos con otro ámbito —archivos, en carpetas, con
    // permisos— así que se reusa con una columna `materia_interna` en CARPETAS
    // en vez de abrir un camino paralelo a esas mismas tablas (R6).
    act("recursos", "Recursos"),
  ],
};

const CALENDARIO_ALUMNO: Pestana = {
  id: "calendario",
  label: "Calendario",
  apartados: [
    act("calendario-escolar", "Calendario escolar"),
    act("horario-escolar", "Horario escolar"),
    // Fase 3.1 — este apartado NO tiene sub-vistas: muestra la TABLA de datos
    // crudos de asistencia. El calendario visual vive, único, en «Calendario
    // escolar». Tenerlo además aquí como modo era un error del mapa (dos
    // entradas a la misma vista), no del cableado.
    act("asistencia", "Asistencia"),
  ],
};

const CHAT: Pestana = {
  id: "chat",
  label: "Chat",
  apartados: [off("chat", "Chat", "sin-datos")],
};

// ── Profesor ───────────────────────────────────────────────────────────────
// La pestaña Materias abre en el catálogo con selector de ámbito y buscador;
// estos apartados aparecen al seleccionar una materia.
const MATERIAS_DOCENTE: Pestana = {
  id: "materias",
  label: "Materias",
  apartados: [
    act("calificaciones", "Calificaciones", ["Avance", "Configuración de columnas"]),
    act("asistencia", "Asistencia", ["Descargar plantilla", "Previsualizar cambios"]),
    // ENCENDIDO (2026-09-17). No hizo falta un sistema nuevo: «Recursos» es
    // literalmente Documentos con otro ámbito —archivos, en carpetas, con
    // permisos— así que se reusa con una columna `materia_interna` en CARPETAS
    // en vez de abrir un camino paralelo a esas mismas tablas (R6).
    act("recursos", "Recursos"),
    // PROMPT AH (2026-12-15): la plantilla Excel que ve el alumno. Se baja, se
    // cambia en Excel y se sube; el maestro, la de sus materias; el directivo,
    // además la de la escuela (`plantilla.editar`, lo decide el servidor).
    act("plantilla", "Plantilla del alumno"),
  ],
};

const CALENDARIO_DOCENTE: Pestana = {
  id: "calendario-asistencias",
  label: "Calendario/Asistencias",
  apartados: [
    act("asistencias", "Asistencias"),
    act("calendario-escolar", "Calendario escolar"),
  ],
};

// ── Directivo: lo del profesor + Grupos/Boleta + Administración escolar ────
const GRUPOS_BOLETA: Pestana = {
  id: "grupos-boleta",
  label: "Grupos/Boleta",
  apartados: [
    // PROMPT X (2026-10-24): la subida manual de boletas desapareció. El directivo
    // ACTIVA la boleta de un parcial y consulta la de cualquier alumno.
    // PROMPT AD (2026-11-26): y sube el registro por parcial (el libro de SISEMS).
    act("boleta", "Boleta", ["Activación", "Consultar boleta de alumno", "Registro de parciales"]),
    act("grupo", "Grupo"),
  ],
};

const ADMINISTRACION: Pestana = {
  id: "administracion",
  label: "Administración escolar",
  apartados: [
    // Los cuatro son MAQUETA: el archivo de Figma los dibuja por completo —once
    // frames de Administración escolar— con sus tarjetas, sus botones y sus
    // barras de modo. Se enseñan tal cual; Aceptar, Rechazar y Guardar no
    // hacen nada porque las cuatro entidades no existen en Supabase.
    act("citas", "Citas", ["Configurar citas", "Citas pendientes", "Citas programadas"]),
    act("reportes", "Reportes", ["Crea un reporte", "Reportes"]),
    // 2026-09-25: Dirección ya no acepta solicitudes de constancia (solo
    // Administración escolar). Aquí la genera DIRECTAMENTE, con la CURP.
    act("recursos-administrativos", "Recursos administrativos", ["Constancia de estudios"]),
    // PROMPT U (2026-10-01): el perfil de CUALQUIER alumno, elegido en el buscador
    // de Administración escolar (`llevaBuscadorAlumno`). Solo lo de perfil: nada de
    // asistencias ni calificaciones. Qué pieza monta cada modo lo decide
    // `vistaAlumnosTutores` (contenido-directivo.ts); la suite compara los rótulos.
    act("alumnos-tutores", "Alumnos / Tutores", ["Información personal", "Seguimiento médico", "Reportes", "Citas"]),
    // 2026-11-30 — la misma subida masiva que Administración escolar (Carga por
    // Excel). Sin buscador: la CURP de cada fila dice de quién es.
    act("seguimiento-medico-excel", "Seguimiento médico por Excel", ["Subir Excel", "Descargar plantilla"]),
    act("buzon", "Buzón", ["Buzón de quejas", "Buzón (comentarios)"]),
  ],
};

// ── Técnico: configura la estructura; no ve contenido académico ────────────
const CICLO_ESCOLAR: Pestana = {
  id: "ciclo-escolar",
  label: "Ciclo escolar",
  apartados: [
    act("configurador", "Configurador", [
      "1 · Datos",
      "2 · Académico",
      "3 · Alumnos",
      "4 · Evaluación",
      "5 · Calendario",
      "6 · Horario",
      "7 · Validación",
    ]),
    act("ciclos", "Ciclos", ["Activos", "Histórico", "Clonar"]),
    act("calendario-escolar", "Calendario escolar", ["Días", "Base del periodo"]),
    act("horario", "Horario", ["Descargar plantilla", "Importar"]),
    act("deshacer", "Deshacer", ["Por paso"]),
  ],
};

const CATALOGO: Pestana = {
  id: "catalogo",
  label: "Catálogo",
  apartados: [
    act("materias", "Materias", ["Catálogo", "Aliases en volumen", "Visibilidad", "Por grupo"]),
    act("asignaciones", "Asignaciones", ["Profesor → materia", "Desactivadas"]),
  ],
};

const PERSONAS: Pestana = {
  id: "personas",
  label: "Personas",
  apartados: [
    act("alumnos", "Alumnos", [
      "Roster",
      "Baja y restauración",
      "Etiquetas",
      "Estatus",
      "Inscripciones",
    ]),
    // 2026-10-25 — los tres últimos cierran la simetría con el roster de
    // alumnos, que el técnico ya administraba entero: hasta hoy el de tutores
    // solo se podía crecer. Administración escolar NO los ve: su pestaña de
    // tutores no declara modos.
    act("tutores", "Tutores", [
      "Lista",
      "Crear",
      "Generar automáticos",
      "Editar",
      "Quitar tutor",
      "Borrar roster",
    ]),
    act("profesores", "Profesores", ["Credenciales", "Forzar cambio de clave"]),
  ],
};

/** Mensajería privada entre personal. Pedido explícito del responsable
 *  (2026-09-17). NO es el chat global retirado: aquel era alumno↔profesor y
 *  quedó descartado; este alcance es solo directivo, técnico y profesor. */
const MENSAJES_PERSONAL: Pestana = {
  id: "mensajes",
  label: "Mensajes",
  apartados: [act("bandeja", "Bandeja")],
};

const CONTENIDO: Pestana = {
  id: "contenido",
  label: "Contenido",
  apartados: [
    // ENCENDIDO (2026-09-17). Estuvo apagado por decisión de interfaz mientras
    // el shell no lo montaba. El backend nunca se tocó: `CARPETAS`,
    // `DOCUMENTOS` y `PERMISOS CARPETAS` existen, `lib/escolar/documentos.ts`
    // funciona y desde el PROMPT B4 sus decisiones de permiso tienen suite.
    // Lo único que faltaba era la superficie: `/documentos` seguía viva pero
    // HUÉRFANA —desde `/oceano` no había ningún enlace— y solo se alcanzaba
    // escribiendo la URL.
    act("documentos", "Documentos"),
    // Aquí estuvo «Noticias», apagado por decisión: el sistema de slots de
    // Cloudinary (`lib/cloudinary/noticias.ts`) nunca tuvo superficie. Se retiró
    // el 2026-09-23 (PROMPT N) porque su función —publicar en la portada— pasó a
    // «Configuración → Video e imágenes», con la misma capacidad `noticia.publicar`.
    // Dejarlo aquí apagado serían dos entradas para una sola cosa.
  ],
};

/**
 * Configuración de la portada pública (PROMPT N, 2026-09-23). La comparten
 * directivo y técnico —los dos roles con `noticia.publicar`— como MISMA
 * referencia, igual que `MATERIAS_DOCENTE`: una sola definición, no dos copias.
 */
const CONFIGURACION: Pestana = {
  id: "configuracion",
  label: "Configuración",
  apartados: [act("video-imagenes", "Video e imágenes")],
};

// ── Administración escolar (2026-09-24) ────────────────────────────────────
// Administra PERSONAS y sus trámites, no contenido académico. Su centro es el
// EXPEDIENTE: se busca a un alumno y se navega todo lo que se ve de él con las
// MISMAS piezas que usan el alumno y el tutor (`contenido-administracion.ts`
// reenvía cada apartado a su pieza de `contenido-alumno.ts`). No hay una segunda
// versión de «datos personales» ni de «boleta»: es la misma pantalla con otro
// alcance, que decide el servidor (`resolverAccesoAlumno`).
const EXPEDIENTE: Pestana = {
  id: "expediente",
  label: "Alumnos",
  apartados: [
    act("datos-personales", "Datos personales"),
    // PROMPT X (2026-10-24): aquí estuvo «Estatus académico», el registro legacy
    // que veía el alumno. El alumno ya no lo tiene —pasó a ser su Boleta— y el
    // expediente enseña lo que ve el alumno, así que «Boleta» lo sustituye.
    act("boleta", "Boleta"),
    act("asistencia", "Asistencia"),
    act("calendario-asistencia", "Calendario de asistencia"),
    act("horario", "Horario"),
    act("seguimiento-semestral", "Seguimiento semestral"),
    act("seguimiento-medico", "Seguimiento médico"),
    act("notificaciones", "Notificaciones", ["Comentarios", "Justificaciones", "Reportes", "Faltas"]),
    // PROMPT AE (2026-11-27): la MISMA pieza que ve el alumno; aquí además se
    // regenera (`credencial.gestionar`), lo que revoca la anterior.
    act("credencial", "Credencial"),
    // Sin «Sesiones programadas»: su pieza lista las citas de la CURP de la
    // SESIÓN y ofrece «Solicitar cita», que este rol no tiene. Enseñarla aquí
    // sería una lista siempre vacía con un botón que el servidor rechaza.
  ],
};

/**
 * Carga por Excel (2026-11-30). Lo que se sube para MUCHOS alumnos a la vez.
 * No va en «Alumnos»: aquella pestaña son las piezas del alumno elegido en el
 * buscador, y aquí la CURP de cada fila dice de quién es. Por eso tampoco lleva
 * buscador (`PESTANAS_CON_ALUMNO`).
 */
const CARGA_EXCEL_ADMINISTRACION: Pestana = {
  id: "carga-excel",
  label: "Carga por Excel",
  apartados: [
    act("seguimiento-medico", "Seguimiento médico", ["Subir Excel", "Descargar plantilla"]),
    // PROMPT AH (2026-12-15): las plantillas Excel de calificaciones y asistencia
    // de toda la escuela. El mismo panel que Materias › Plantilla del alumno.
    act("plantillas", "Plantillas de calificaciones y asistencia"),
  ],
};

const TUTORES_ADMINISTRACION: Pestana = {
  id: "tutores",
  label: "Tutores",
  apartados: [act("tutores", "Tutores")],
};

/**
 * Notificaciones del rol (2026-10-25). NO es el apartado «Notificaciones» del
 * expediente: aquel son los comentarios, justificaciones y reportes DEL ALUMNO
 * que se eligió en el buscador. Este mira el roster entero y avisa de a quién
 * le falta información primordial para tramitarlo, que es trabajo de este rol
 * —es el que emite las constancias, y sin número de control no salen—.
 * Por eso no lleva buscador de alumno: no habla de uno, habla de todos.
 */
const NOTIFICACIONES_ADMINISTRACION: Pestana = {
  id: "notificaciones",
  label: "Notificaciones",
  apartados: [
    act("datos-incompletos", "Datos incompletos", [
      "Todos",
      "Número de control",
      "Grupo",
      "Nombre",
      "CURP",
    ]),
  ],
};

/**
 * Trámites escolares. Los dos trabajan SOBRE el alumno elegido en el buscador.
 * Constancias emite la constancia de estudios con el formato oficial del plantel
 * (desde el 2026-09-24; antes era una vista previa beta). Se imprime o se guarda
 * como PDF, y el director la firma y sella a mano.
 */
const TRAMITES: Pestana = {
  id: "tramites",
  label: "Trámites escolares",
  apartados: [
    act("constancias", "Constancias de estudios", ["Vista previa", "Solicitudes"]),
    act("reportes", "Reportes", ["Crea un reporte", "Reportes"]),
  ],
};

/** Documentos institucionales: la misma pieza que Contenido › Documentos. */
const DOCUMENTOS: Pestana = {
  id: "documentos",
  label: "Documentos",
  apartados: [act("documentos", "Documentos")],
};

// ── Servicio Escolar (2026-10-25) ──────────────────────────────────────────
// El alumno en servicio social. DOS pestañas y ninguna más, y están partidas
// por TAREA, no por tipo de dato: «Alumnos» es mirar el padrón —por grado,
// grupo y carrera, que es como se pide una lista en la escuela— y «Descargas»
// es llevarse los archivos. Nada de lo que hay aquí escribe.
const ALUMNOS_SERVICIO: Pestana = {
  id: "alumnos",
  label: "Alumnos",
  apartados: [act("padron", "Padrón del ciclo", ["Por grupo", "Lista completa"])],
};

/**
 * 2026-11-16 — el oficio del rol: capturar asistencia. Un solo apartado y sin
 * modos: el panel ya lleva dentro su propio recorrido (grupo → materia →
 * plantilla → subir), y partirlo en modos sería inventar una navegación que la
 * pantalla no tiene.
 */
const ASISTENCIAS_SERVICIO: Pestana = {
  id: "asistencias",
  label: "Asistencias",
  apartados: [act("capturar", "Capturar asistencia")],
};

const DESCARGAS_SERVICIO: Pestana = {
  id: "descargas",
  label: "Descargas",
  apartados: [
    act("archivos", "Archivos del alumnado", [
      "Roster",
      "Etiquetas",
      "Situación médica",
    ]),
  ],
};

/** Pestañas donde el buscador de alumno fija de quién son los datos. */
export const PESTANAS_CON_ALUMNO: readonly string[] = [EXPEDIENTE.id, TRAMITES.id];

/**
 * ¿Lleva este hueco el buscador de alumno en el sidebar? Administración escolar,
 * en sus pestañas de alumno; el directivo, solo en Administración escolar ›
 * Alumnos / Tutores (PROMPT U). Es el MISMO buscador: lo que cambia es dónde se
 * dibuja. Dibujarlo no da acceso a nada: buscar exige `alumno.ver_expediente` y
 * ver el perfil, `resolverAccesoAlumno`, en el servidor.
 */
export function llevaBuscadorAlumno(rol: PortalRole | null, idPestana: string, idApartado: string): boolean {
  if (rol === "administracion") return PESTANAS_CON_ALUMNO.includes(idPestana);
  if (rol === "directivo") return idPestana === ADMINISTRACION.id && idApartado === "alumnos-tutores";
  return false;
}

/**
 * Pestañas RETIRADAS DEL MAPA, no borradas (2026-11-12).
 *
 * Toda la mensajería del portal queda fuera «por ahora», por decisión del
 * responsable: el **Chat** de alumno y tutor (que ya se dibujaba apagado) y los
 * **Mensajes** del personal (que sí operaban: directivo, maestro, técnico y
 * administración escolar).
 *
 * Lo ÚNICO que se tocó es este mapa. `mensajes-internos-panel.tsx`, sus
 * Server Actions, `lib/escolar/mensajes-internos.ts`, la capacidad
 * `mensaje_interno.usar` y las tablas con lo ya escrito siguen intactos (R8):
 * los mensajes guardados no se han borrado ni se borran al apagar la pestaña.
 *
 * **Reactivar es devolver el nombre a la fila del rol en `MAPA`**, aquí abajo.
 * Nada más. Esta lista existe para que las dos pestañas sigan referenciadas y
 * para que la suite pueda comprobar que NINGÚN rol las ve mientras estén aquí.
 */
export const PESTANAS_APAGADAS: readonly Pestana[] = [
  CHAT,
  MENSAJES_PERSONAL,
  // 2026-11-16 — las dos de Servicio Escolar: el rol pasó a capturar
  // asistencia y «solo asistencias» quiere decir solo eso. El panel del padrón
  // y el de descargas siguen en pie, y sus capacidades se devuelven en
  // `permisos.ts` el día que vuelvan al mapa.
  ALUMNOS_SERVICIO,
  DESCARGAS_SERVICIO,
];

/** El mapa. Una pestaña ausente para un rol es una pestaña que ese rol NO ve. */
const MAPA: Record<PortalRole, Pestana[]> = {
  alumno: [PERFIL_ALUMNO, MATERIAS_ALUMNO, CALENDARIO_ALUMNO],
  tutor: [PERFIL_TUTOR, MATERIAS_ALUMNO, CALENDARIO_ALUMNO],
  // 2026-11-12: los cuatro roles del personal perdieron MENSAJES_PERSONAL, y
  // alumno y tutor su CHAT. Ver `PESTANAS_APAGADAS` arriba.
  maestro: [MATERIAS_DOCENTE, CALENDARIO_DOCENTE],
  directivo: [MATERIAS_DOCENTE, GRUPOS_BOLETA, CALENDARIO_DOCENTE, ADMINISTRACION, CONFIGURACION],
  tecnico: [CICLO_ESCOLAR, CATALOGO, PERSONAS, CONTENIDO, CONFIGURACION],
  administracion: [
    EXPEDIENTE,
    TUTORES_ADMINISTRACION,
    TRAMITES,
    NOTIFICACIONES_ADMINISTRACION,
    DOCUMENTOS,
    // 2026-11-30 — al final: no altera el orden que pidió el responsable.
    CARGA_EXCEL_ADMINISTRACION,
  ],
  // UNA pestaña (2026-11-16): el rol pasó de consultar el padrón a capturar
  // asistencia, y «solo asistencias» quiere decir solo eso. Nunca tuvo
  // Mensajes: es una cuenta temporal de servicio social, no personal del
  // plantel con buzón propio.
  servicio_escolar: [ASISTENCIAS_SERVICIO],
};

/** Pestañas visibles para un rol. Sin sesión, ninguna. */
export function pestanasDe(rol: PortalRole | null): Pestana[] {
  if (!rol) return [];
  return MAPA[rol] ?? [];
}

export function pestana(rol: PortalRole | null, idPestana: string): Pestana | null {
  return pestanasDe(rol).find((p) => p.id === idPestana) ?? null;
}

export function apartado(
  rol: PortalRole | null,
  idPestana: string,
  idApartado: string,
): Apartado | null {
  return pestana(rol, idPestana)?.apartados.find((a) => a.id === idApartado) ?? null;
}

/**
 * ¿Se puede entrar a este apartado? Activo y maqueta sí; apagado no.
 * Es la única pregunta que debe hacerse el shell para decidir si navega: si
 * compara contra `"activo"` a mano, las maquetas dejan de ser alcanzables.
 */
export function esNavegable(a: Apartado | null): boolean {
  return a?.estado === "activo" || a?.estado === "maqueta";
}

/**
 * Primer apartado navegable de una pestaña: a dónde entra el usuario al
 * pulsarla. Prefiere uno ACTIVO sobre una maqueta — entrar a lo que funciona
 * antes que a lo que solo se enseña—, y solo cae a la maqueta si no hay
 * ninguno activo. `null` = la pestaña no tiene ninguno navegable.
 */
export function apartadoInicial(rol: PortalRole | null, idPestana: string): Apartado | null {
  const aps = pestana(rol, idPestana)?.apartados ?? [];
  return aps.find((a) => a.estado === "activo") ?? aps.find((a) => a.estado === "maqueta") ?? null;
}

/**
 * Orden del sidebar con el apartado activo en primera posición.
 * Patrón confirmado en los once frames de Administración escolar: el sidebar no
 * tiene orden fijo, el ítem activo sube arriba.
 */
export function ordenSidebar(apartados: readonly Apartado[], idActivo: string): Apartado[] {
  const activo = apartados.find((a) => a.id === idActivo);
  if (!activo) return [...apartados];
  return [activo, ...apartados.filter((a) => a.id !== idActivo)];
}

/** Texto a mostrar en un apartado apagado. `null` si no lo está. */
export function textoApagado(a: Apartado): string | null {
  if (a.estado !== "apagado") return null;
  return TEXTO_APAGADO[a.razon ?? "sin-datos"];
}

/** Aviso de una maqueta. `null` si no lo es. Nunca se oculta: quien la usa
 *  tiene que saber que lo que pulse no guarda. */
export function textoMaqueta(a: Apartado): string | null {
  return a.estado === "maqueta" ? TEXTO_MAQUETA : null;
}

/** Apartados de un rol en un estado dado. Para el registro de lo pendiente. */
function apartadosEn(
  rol: PortalRole,
  estado: EstadoApartado,
): { pestana: string; apartado: Apartado }[] {
  const out: { pestana: string; apartado: Apartado }[] = [];
  for (const p of pestanasDe(rol)) {
    for (const a of p.apartados) if (a.estado === estado) out.push({ pestana: p.id, apartado: a });
  }
  return out;
}

export function apartadosApagados(rol: PortalRole) {
  return apartadosEn(rol, "apagado");
}

/** Lo que se enseña pero no opera. Es la lista de lo que falta estructurar. */
export function apartadosMaqueta(rol: PortalRole) {
  return apartadosEn(rol, "maqueta");
}
