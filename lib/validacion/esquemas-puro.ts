/**
 * esquemas-puro.ts — qué puede llegar por la frontera de una Server Action.
 *
 * QUÉ ES: los esquemas de entrada del portal, declarados UNA vez. `exigir()` responde
 * «este rol puede hacer esto»; esto responde «esto que ha llegado es lo que dice ser».
 * Sin lo segundo, un `formData.get("curp")` con algo inesperado va directo a una consulta
 * —y en este repo las policies de RLS son `USING (true)`, así que no hay segunda red—.
 *
 * QUÉ NO ES: no hace I/O, no habla con Supabase y no conoce ninguna action. Es un módulo
 * `-puro` de los que exige C5, y por eso tiene suite (`scripts/test-validacion.mjs`) y
 * por eso solo importa `valibot`: así Node lo carga directo, sin compilarlo (PROMPT H).
 *
 * ── Los mensajes son los de ANTES ──────────────────────────────────────────
 * Cada mensaje de aquí está copiado del texto en castellano que la action devolvía al
 * usuario. El prompt lo pedía: no degradar «Selecciona una imagen» a un volcado del
 * validador. El usuario no tiene que leer el nombre del campo que falló, y por eso el
 * helper `leerFormData` devuelve el mensaje del PRIMER fallo, tal cual está escrito.
 *
 * ── Los límites son los de HOY, no los que me gustarían ────────────────────
 * Regla del prompt: «una entrada que hoy se acepta tiene que seguir aceptándose». Por eso
 * aquí no hay una comprobación de 18 caracteres para la CURP ni un patrón de fecha donde
 * el código no lo tenía: eso rechazaría entradas que hoy pasan. Lo que sí hay son las
 * reglas que YA existían (archivo no vacío, imagen, tamaño máximo de documentos) y cotas
 * de cordura que ninguna entrada real alcanza (200 caracteres para un identificador).
 */
import * as v from "valibot";

/** Los mensajes, en un solo sitio, con el texto exacto que ya devolvía cada action. */
export const MSJ = {
  archivo: "Selecciona un archivo válido.",
  archivoExcel: "Selecciona un archivo Excel válido.",
  imagen: "Selecciona una imagen.",
  login: "Indica identificador y clave.",
} as const;

/** Cota de cordura para textos de identificador/clave. Nada legítimo la alcanza. */
const MAX_TEXTO = 200;

/**
 * Texto obligatorio, recortado — exactamente `String(formData.get(x) ?? "").trim()`
 * seguido del `if (!valor)` que hacía cada action. El recorte va ANTES de exigir contenido:
 * un campo con solo espacios es un campo vacío, y era así como se comportaba.
 */
export const texto = (mensaje: string, max = MAX_TEXTO) =>
  v.pipe(
    v.custom<unknown>((x) => typeof x === "string", mensaje),
    v.transform((x) => (x as string).trim()),
    v.nonEmpty(mensaje),
    v.maxLength(max, mensaje),
  );

/** Texto obligatorio SIN recortar: `clave` es el caso — una clave puede acabar en espacio. */
export const textoSinRecortar = (mensaje: string, max = MAX_TEXTO) =>
  v.pipe(
    v.custom<unknown>((x) => typeof x === "string", mensaje),
    v.transform((x) => x as string),
    v.nonEmpty(mensaje),
    v.maxLength(max, mensaje),
  );

/** Texto obligatorio, recortado (como hacía `String(...).trim()`), y en mayúsculas. */
export const textoMayusculas = (mensaje: string, max = MAX_TEXTO) =>
  v.pipe(texto(mensaje, max), v.transform((s) => s.toUpperCase()));

/** Texto opcional: ausente se queda en `""`, que es lo que hacía `?? ""`. */
export const textoOpcional = (mensaje: string, max = MAX_TEXTO) =>
  v.pipe(
    v.optional(v.custom<unknown>((x) => x === undefined || x === null || typeof x === "string", mensaje), ""),
    v.transform((x) => (typeof x === "string" ? x : "")),
    v.maxLength(max, mensaje),
  );

/**
 * Archivo obligatorio y no vacío: exactamente `!(x instanceof File) || x.size === 0`.
 * Donde YA había un tope de tamaño existe `archivoConTope`, para no añadir uno nuevo:
 * «una entrada que hoy se acepta tiene que seguir aceptándose».
 */
export const archivo = (mensaje: string = MSJ.archivo) =>
  v.pipe(
    v.custom<unknown>((x) => x instanceof File && x.size > 0, mensaje),
    v.transform((x) => x as File),
  );

/**
 * Archivo con tope, con su PROPIO mensaje para «demasiado grande»: la action ya distinguía
 * los dos casos y los dos textos son distintos. El tope se INYECTA en la llamada para que
 * siga habiendo una sola fuente del número (`DOCUMENTO_MAX_BYTES`, `JUSTIFICACION_MAX_BYTES`).
 */
export const archivoConTope = (mensaje: string, maxBytes: number, mensajeGrande: string) =>
  v.pipe(
    archivo(mensaje),
    v.check((f: File) => f.size <= maxBytes, mensajeGrande),
  );

/** Solo «es un File»: `materias.ts` no comprobaba el tamaño, y no se le añade uno. */
export const archivoPresente = (mensaje: string) =>
  v.pipe(
    v.custom<unknown>((x) => x instanceof File, mensaje),
    v.transform((x) => x as File),
  );

/**
 * Imagen: archivo no vacío + `type` empieza por `image/`. Dos mensajes porque las dos
 * ramas decían cosas distintas: «Selecciona una imagen.» y «Solo se permiten imágenes.».
 */
export const imagen = (mensaje: string = MSJ.imagen, mensajeTipo: string = "Solo se permiten imágenes.") =>
  v.pipe(
    archivo(mensaje),
    v.check((f: File) => f.type.startsWith("image/"), mensajeTipo),
  );

/**
 * Login: la puerta de entrada del portal, y el único sitio al que se llega SIN sesión
 * —por tanto antes de que `exigir()` pueda decir nada—. Dos campos, los dos obligatorios.
 * `clave` NO se recorta: hoy no se recortaba, y una clave puede terminar en espacio.
 *
 * El mensaje va TAMBIÉN en el `v.object`: cuando el POST no trae la clave, valibot no
 * llega a ejecutar el esquema del campo y emitiría su propio texto en inglés («Invalid
 * key: Expected "clave"…»). El mensaje del objeto cubre ese caso.
 */
export const esquemaLogin = v.object(
  {
    identificador: texto(MSJ.login),
    clave: textoSinRecortar(MSJ.login),
    // PROMPT AE — a dónde volver tras entrar. Solo cuenta un valor de la lista
    // blanca (`destinoTrasLogin`); cualquier otro se ignora.
    volver: textoOpcional("", 40),
  },
  MSJ.login,
);

// ── Los esquemas de cada action, con el texto EXACTO que devolvía ──────────
// Uno por punto de entrada, en el mismo orden que `app/actions/`. El mensaje del
// `v.object` no es decorativo: cuando el POST no trae la clave, valibot no llega a
// ejecutar el esquema del campo y sin él saldría su texto en inglés.

/** `noticias.ts` · actionPublicarNoticiaInicio */
export const esquemaNoticia = v.object(
  { archivo: imagen(MSJ.imagen, "Solo se permiten imágenes.") },
  MSJ.imagen,
);

/** `materias.ts` · actionPrevisualizarAliasArchivo (solo comprobaba `instanceof File`) */
export const esquemaAliasArchivo = v.object({ archivo: archivoPresente("Selecciona un archivo.") }, "Selecciona un archivo.");

/** `documentos.ts` · actionSubirDocumento — el tope de 20 MB lo pone la action, con su número. */
export const esquemaSubirDocumento = (maxBytes: number) =>
  v.object({ archivo: archivoConTope(MSJ.archivo, maxBytes, "El archivo supera el límite de 20MB.") }, MSJ.archivo);

/** `asistencias.ts` · analizar y confirmar: el mismo campo, el mismo mensaje. */
export const esquemaArchivoAsistencias = v.object({ archivo: archivo(MSJ.archivo) }, MSJ.archivo);

/** `calificaciones.ts` · materiaId ANTES que archivo: hoy se comprobaba en ese orden. */
export const esquemaSubirCalificaciones = v.object(
  {
    materiaId: texto("Faltan datos de sesión o materia."),
    archivo: archivo(MSJ.archivo),
  },
  "Faltan datos de sesión o materia.",
);

/** `escolar.ts` · subir/actualizar materia o registro: mismo campo y mensaje en los 6 usos. */
export const esquemaArchivoMateria = v.object({ archivo: archivo(MSJ.archivo) }, MSJ.archivo);

/** `escolar.ts` · actionSubirFotoPerfil: los dos mensajes, igual que antes. */
export const esquemaFotoPerfil = v.object(
  { archivo: imagen(MSJ.imagen, "Solo se permiten imágenes.") },
  MSJ.imagen,
);

/** `escolar.ts` · sincronizar/`previsualizar` roster: archivo + el `mapeo` que traía el POST. */
export const esquemaRoster = v.object(
  {
    archivo: archivo(MSJ.archivo),
    mapeo: textoOpcional("El mapeo de columnas enviado no es válido."),
  },
  MSJ.archivo,
);

/** `etiquetas-dinamicas.ts` · individual y global. */
export const esquemaArchivoEtiquetas = v.object(
  { archivo: archivo("Selecciona un archivo Excel válido.") },
  "Selecciona un archivo Excel válido.",
);

/** `horario.ts` · preview y aplicar. */
export const esquemaArchivoHorario = v.object(
  { archivo: archivo("Selecciona un archivo Excel válido.") },
  "Selecciona un archivo Excel válido.",
);

/**
 * `justificaciones.ts` · actionSolicitarJustificacionConArchivo.
 * El tope de 5 MB entra por parámetro (`JUSTIFICACION_MAX_BYTES`) y el límite de longitud
 * del motivo NO se declara aquí: la action ya lo comprueba con un mensaje que dice cuál es
 * el límite, y ese texto es mejor que cualquiera genérico. La cota de aquí solo evita que
 * llegue un texto absurdo a la comprobación.
 */
export const esquemaSolicitarJustificacion = (maxBytes: number) =>
  v.object(
    {
      curp: textoMayusculas("Indica CURP, fecha y motivo."),
      fecha: texto("Indica CURP, fecha y motivo."),
      motivo: texto("Indica CURP, fecha y motivo.", 2000),
      materia_clave: textoOpcional("Indica CURP, fecha y motivo."),
      archivo: archivoConTope(
        "Adjunta un archivo (PDF, PNG o JPG) obligatorio.",
        maxBytes,
        "El archivo supera el tamaño máximo (5 MB).",
      ),
    },
    "Indica CURP, fecha y motivo.",
  );

/**
 * `carga-academica.ts` · contexto y mapeo, los dos OPCIONALES (ausentes → `""`), como hoy.
 * El contenido del `mapeo` lo sigue validando `mapeoRosterValido` en la capa de dominio:
 * replicarlo aquí sería una segunda fuente de la misma regla.
 */
export const esquemaCargaAcademica = v.object(
  {
    archivo: archivo(MSJ.archivo),
    mapeo: textoOpcional("El mapeo de columnas enviado no es válido.", 20000),
    periodoId: textoOpcional("Datos del periodo no válidos."),
    periodoNombre: textoOpcional("Datos del periodo no válidos."),
    grado: textoOpcional("Datos del grupo no válidos."),
    grupo: textoOpcional("Datos del grupo no válidos."),
    carrera: textoOpcional("Datos del grupo no válidos."),
  },
  MSJ.archivo,
);

/* ── Portada administrable (PROMPT M, 2026-09-23) ─────────────────────────── */
//
// Estas acciones reciben OBJETOS, no `FormData`: el archivo va directo del
// navegador a Cloudinary (lib/cloudinary/firma.ts) y a la action solo le llegan
// datos. Se leen con `leerEntrada`.
//
// Aquí solo va la FORMA de cada campo. Las reglas entre campos («una imagen
// necesita posición; un video, carrera») y los límites (5 imágenes, 7:3…) viven
// en `lib/escolar/portada/portada-puro.ts`: este módulo solo importa valibot, y
// una comprobación a nivel de objeto aquí se saltaría, porque `leerEntrada` valida
// campo a campo. El único número que hace falta, el máximo del carrusel, se
// INYECTA, como `DOCUMENTO_MAX_BYTES`, para que siga habiendo una sola fuente.

const MSJ_PORTADA = "Los datos de la portada no son válidos.";

/** Un uuid de Postgres: los ids de `portada_medios` y de `carreras`. */
const uuid = (mensaje: string) =>
  v.pipe(v.string(mensaje), v.trim(), v.uuid(mensaje));

/** Opcional y anulable: ausente, `null` o el valor. */
const opcional = <T extends v.GenericSchema>(esquema: T) => v.optional(v.nullable(esquema), null);

const tipoMedio = v.picklist(["imagen", "video"], "Tipo de archivo no válido.");
const variante = v.picklist(["escritorio", "movil"], "Falta indicar si la imagen es para escritorio o para teléfono.");
const orden = (maxOrden: number) =>
  v.pipe(
    v.number("La posición del carrusel no es válida."),
    v.integer("La posición del carrusel no es válida."),
    v.minValue(1, "La posición del carrusel no es válida."),
    v.maxValue(maxOrden, `La posición del carrusel tiene que estar entre 1 y ${maxOrden}.`),
  );

/** `portada.ts` · actionFirmarSubidaPortada — a dónde va lo que se va a subir. */
export const esquemaFirmarPortada = (maxOrden: number) =>
  v.object(
    {
      tipo: tipoMedio,
      variante: opcional(variante),
      orden: opcional(orden(maxOrden)),
      carreraId: opcional(uuid("La carrera indicada no es válida.")),
    },
    MSJ_PORTADA,
  );

/** `portada.ts` · actionRegistrarMedioPortada — lo que el navegador dice haber subido. */
export const esquemaRegistrarPortada = (maxOrden: number) =>
  v.object(
    {
      tipo: tipoMedio,
      variante: opcional(variante),
      orden: opcional(orden(maxOrden)),
      carreraId: opcional(uuid("La carrera indicada no es válida.")),
      public_id: v.pipe(v.string(MSJ_PORTADA), v.trim(), v.nonEmpty(MSJ_PORTADA), v.maxLength(200, MSJ_PORTADA)),
      textoAlt: opcional(v.pipe(v.string("La descripción no es válida."), v.trim(), v.maxLength(300, "La descripción es demasiado larga (máximo 300 caracteres)."))),
    },
    MSJ_PORTADA,
  );

/** `portada.ts` · actionEliminarMedioPortada — `variante: "movil"` quita solo la versión de teléfono. */
export const esquemaEliminarPortada = v.object(
  {
    id: uuid(MSJ_PORTADA),
    variante: opcional(v.picklist(["movil"], MSJ_PORTADA)),
  },
  MSJ_PORTADA,
);

/** `portada.ts` · actionReordenarPortada — los ids de TODAS las imágenes, en el orden nuevo. */
export const esquemaReordenarPortada = (maxOrden: number) =>
  v.object(
    {
      ids: v.pipe(
        v.array(uuid(MSJ_PORTADA), MSJ_PORTADA),
        v.minLength(1, MSJ_PORTADA),
        v.maxLength(maxOrden, MSJ_PORTADA),
      ),
    },
    MSJ_PORTADA,
  );

/**
 * `portada.ts` · actionGuardarAjustesPortada — clave → valor. Las claves válidas se
 * INYECTAN desde `portada-puro.ts` (`CLAVES_AJUSTE`), que es también lo que admite el
 * CHECK de la base: una sola lista. El formato de cada valor lo valida `validarAjuste`.
 */
export const esquemaAjustesPortada = (claves: readonly string[]) =>
  v.object(
    {
      ajustes: v.record(
        v.picklist(claves as string[], "Uno de los ajustes no existe."),
        v.pipe(v.string("Un ajuste no es texto."), v.maxLength(300, "Un ajuste es demasiado largo (máximo 300 caracteres).")),
        MSJ_PORTADA,
      ),
    },
    MSJ_PORTADA,
  );

/**
 * `portada.ts` · actionGuardarCarreraPortada (PROMPT U) — el video (enlace) y el
 * texto de una carrera. Vacío es válido en los dos: quita ese dato. Los topes se
 * INYECTAN desde `portada-puro.ts`, que son también los del CHECK de la base. Qué
 * enlace vale lo decide `analizarEnlaceVideo`, no este esquema.
 */
export const esquemaCarreraPortada = (maxEnlace: number, maxDescripcion: number) =>
  v.object(
    {
      carreraId: uuid("La carrera indicada no es válida."),
      enlace: v.pipe(
        v.string("El enlace no es válido."),
        v.trim(),
        v.maxLength(maxEnlace, `El enlace es demasiado largo (máximo ${maxEnlace} caracteres).`),
      ),
      formato: opcional(v.picklist(["horizontal", "vertical"], "El formato de la banda no es válido.")),
      descripcion: v.pipe(
        v.string("La descripción no es válida."),
        v.trim(),
        v.maxLength(maxDescripcion, `La descripción es demasiado larga (máximo ${maxDescripcion} caracteres).`),
      ),
    },
    MSJ_PORTADA,
  );

/**
 * `administracion.ts` · actionGuardarNumeroControl (2026-09-24). El número llega
 * crudo: el FORMATO lo decide `validarNumeroControl` (numero-control-puro), que es
 * la misma regla que el CHECK de la base. Aquí solo se exige forma y tamaño.
 */
export const esquemaNumeroControl = v.object(
  {
    curp: textoMayusculas("Falta el alumno.", 25),
    // Opcional: vacío es «quitar el número», y lo decide `validarNumeroControl`.
    numeroControl: textoOpcional("El número de control no es válido.", 40),
  },
  "El número de control no es válido.",
);

/**
 * `administracion.ts` · actionSolicitarConstancia (2026-09-25). Alumno o tutor la
 * piden desde su perfil: asunto, motivo y día para recogerla. El día lo valida
 * `validarFechaRecogida` (flujos-puro): a partir de mañana, entre semana.
 */
export const esquemaSolicitudConstancia = v.object(
  {
    curp: textoMayusculas("Falta el alumno.", 25),
    asunto: texto("Indica el asunto de la constancia.", 120),
    motivo: texto("Indica el motivo.", 500),
    fechaRecogida: texto("Indica el día en que pasarás a recogerla.", 10),
  },
  "Faltan datos de la solicitud.",
);

/* ── Agenda de citas (2026-10-01) ──────────────────────────────────────────
 * Aquí solo la FORMA de lo que llega. Si el horario o el hueco valen lo decide
 * `agenda-citas-puro` (validarFranja, validarDiaBloqueado, validarSolicitudCita),
 * que tiene su suite: repetir esas reglas aquí sería una segunda copia. */

/** Duración de cada cita: llega como número (o como texto, desde un `<select>`). */
const minutos = (mensaje: string) =>
  v.pipe(
    v.custom<unknown>(
      (x) => (typeof x === "number" && Number.isInteger(x)) || (typeof x === "string" && /^\d{1,3}$/.test(x.trim())),
      mensaje,
    ),
    v.transform((x) => Number(typeof x === "string" ? x.trim() : x)),
  );

/** `administracion.ts` · actionGuardarFranja — el directivo añade un horario de atención. */
export const esquemaFranjaCita = v.object(
  {
    diaSemana: texto("Elige el día de la semana.", 12),
    horaInicio: texto("Indica la hora de inicio y la de fin.", 8),
    horaFin: texto("Indica la hora de inicio y la de fin.", 8),
    duracionMin: minutos("Elige la duración de cada cita."),
  },
  "Faltan datos del horario.",
);

/** `administracion.ts` · actionBorrarFranja. */
export const esquemaIdFranjaCita = v.object(
  { id: texto("Falta el horario a quitar.", 64) },
  "Falta el horario a quitar.",
);

/** `administracion.ts` · actionBloquearDia y actionDesbloquearDia. */
export const esquemaDiaBloqueadoCita = v.object(
  {
    fecha: texto("Elige una fecha válida.", 10),
    motivo: textoOpcional("El motivo es demasiado largo.", 200),
  },
  "Elige una fecha válida.",
);

/**
 * `administracion.ts` · actionSolicitarCita. Ya no llega un instante libre
 * (`propuestaAt`) sino un HUECO de la agenda: día y hora del plantel. El motivo
 * conserva su tope de siempre (`LARGO_MAX_TEXTO` de flujos-puro, 2000).
 */
export const esquemaSolicitudCita = v.object(
  {
    curp: textoMayusculas("Falta el alumno.", 25),
    motivo: textoOpcional("El motivo es demasiado largo.", 2000),
    fecha: texto("Elige el día y la hora de la cita.", 10),
    hora: texto("Elige el día y la hora de la cita.", 5),
  },
  "Faltan datos de la cita.",
);

/** `administracion.ts` · actionDatosConstanciaPorCurp — Dirección la emite con la CURP. */
export const esquemaCurpConstancia = v.object(
  { curp: textoMayusculas("Escribe la CURP del alumno.", 25) },
  "Escribe la CURP del alumno.",
);

/**
 * `alta-alumno.ts` · actionDarDeAltaAlumnoManual (PROMPT W, 2026-10-24). Aquí solo
 * se exige FORMA y tamaño de cordura: qué es una CURP, un número de control o un
 * nombre válidos —y sus mensajes— lo decide `validarAltaManualAlumno`
 * (alta-manual-alumno-puro), igual que `esquemaNumeroControl` deja el formato a
 * `validarNumeroControl`. Por eso los textos son opcionales: vacío llega al módulo
 * puro, que dice «Escribe la CURP del alumno.» en vez de un mensaje genérico.
 */
export const esquemaAltaManualAlumno = v.object(
  {
    curp: textoOpcional("La CURP no es válida.", 40),
    numeroControl: textoOpcional("El número de control no es válido.", 40),
    nombre: textoOpcional("El nombre es demasiado largo.", 120),
    pApellido: textoOpcional("El apellido paterno es demasiado largo.", 120),
    sApellido: textoOpcional("El apellido materno es demasiado largo.", 120),
    grupoId: textoOpcional("El grupo no es válido.", 64),
    crearTutor: v.optional(v.boolean("La opción de tutor no es válida."), false),
  },
  "Faltan datos del alumno.",
);

/**
 * `boletas.ts` (PROMPT X, 2026-10-24) — la boleta generada. Como en el alta manual,
 * aquí solo hay FORMA y tamaño de cordura: qué parcial, grado o grupo son válidos
 * lo decide `validarActivacion` (boleta-puro) contra el ciclo operativo, y sobre
 * QUÉ alumno se puede leer, `resolverAccesoAlumno`.
 */
export const esquemaBoletaAlumno = v.object(
  {
    curp: textoOpcional("La CURP no es válida.", 40),
    evaluacionId: textoOpcional("El parcial no es válido.", 64),
  },
  "Faltan datos de la boleta.",
);

export const esquemaActivarBoleta = v.object(
  {
    // PROMPT AD: «boleta» o «registro_parciales»; vacío = boleta. Lo valida `validarActivacion`.
    documento: textoOpcional("El documento no es válido.", 40),
    evaluacionId: textoOpcional("El parcial no es válido.", 64),
    alcance: textoOpcional("Elige para quién se activa.", 20),
    grado: textoOpcional("El grado no es válido.", 20),
    grupoId: textoOpcional("El grupo no es válido.", 64),
  },
  "Faltan datos de la activación.",
);

export const esquemaDesactivarBoleta = v.object(
  { id: textoOpcional("La activación no es válida.", 64) },
  "Falta la activación que se quiere desactivar.",
);

export const esquemaGrupoBoleta = v.object(
  { grupoId: textoOpcional("El grupo no es válido.", 64) },
  "Elige el grupo.",
);

/**
 * `registro-parciales.ts` (PROMPT AD, 2026-11-26) — el libro del registro por
 * parcial. El navegador lo lee con SheetJS y manda SOLO la cuadrícula de valores
 * (el archivo pesa 1,3 MB por el logo y una Server Action admite 1 MB). Aquí van la
 * FORMA y las cotas de cordura; qué vale cada celda lo decide
 * `registro-parciales-puro.ts`. Los números son los de `LIMITES_LIBRO`, pero no se
 * importan: este módulo solo importa valibot.
 */
const MSJ_LIBRO = "El archivo no tiene la forma del registro de calificaciones.";
const celdaLibro = v.union(
  [v.pipe(v.string(MSJ_LIBRO), v.maxLength(500, "Una celda del libro trae demasiado texto.")), v.number(MSJ_LIBRO), v.boolean(MSJ_LIBRO), v.null()],
  MSJ_LIBRO,
);
const hojaLibro = v.object(
  {
    nombre: v.pipe(v.string(MSJ_LIBRO), v.maxLength(100, "El nombre de una hoja es demasiado largo.")),
    celdas: v.pipe(
      v.array(v.pipe(v.array(celdaLibro, MSJ_LIBRO), v.maxLength(60, "Una hoja trae más de 60 columnas.")), MSJ_LIBRO),
      v.maxLength(120, "Una hoja trae más de 120 filas."),
    ),
  },
  MSJ_LIBRO,
);

export const esquemaLibroRegistro = v.object(
  {
    archivo: textoOpcional("El nombre del archivo es demasiado largo.", 255),
    hojas: v.pipe(v.array(hojaLibro, MSJ_LIBRO), v.maxLength(30, "El archivo trae más de 30 hojas.")),
  },
  MSJ_LIBRO,
);

export const esquemaHojaRegistro = v.object(
  {
    archivo: textoOpcional("El nombre del archivo es demasiado largo.", 255),
    hoja: hojaLibro,
  },
  MSJ_LIBRO,
);

export const esquemaRegistroAlumno = v.object(
  { curp: textoOpcional("La CURP no es válida.", 40) },
  "Falta el alumno.",
);

// PROMPT AE (2026-11-27) — credencial con QR: ver la de un alumno o regenerarla.
export const esquemaCredencialAlumno = v.object(
  { curp: textoOpcional("La CURP no es válida.", 40) },
  "Falta el alumno.",
);

// PROMPT AE (2026-11-27) — Mis materias, solicitudes al técnico y fuera de escuela.
export const esquemaMateriaProfesor = v.object(
  { grupoMateriaId: textoOpcional("La materia no es válida.", 64) },
  "Falta la materia.",
);

export const esquemaSolicitudCambioMateria = v.object(
  {
    grupoMateriaId: textoOpcional("La materia no es válida.", 64),
    motivo: textoOpcional("El motivo es demasiado largo.", 600),
  },
  "Faltan datos de la solicitud.",
);

export const esquemaCerrarSolicitudAsignacion = v.object(
  {
    solicitudId: textoOpcional("La solicitud no es válida.", 64),
    estado: textoOpcional("El estado no es válido.", 20),
  },
  "Faltan datos de la solicitud.",
);

export const esquemaFueraDeEscuela = v.object(
  {
    curp: textoOpcional("La CURP no es válida.", 40),
    motivo: textoOpcional("El motivo es demasiado largo.", 300),
  },
  "Falta el alumno.",
);

// PROMPT AE (2026-11-27) — subida de un bloque del pase de lista. Las claves
// se validan de verdad en el servidor (`normalizarClave`); aquí solo forma y tope.
const listaClavesPase = v.pipe(
  v.optional(v.array(v.pipe(v.string("Una clave no es válida."), v.maxLength(40, "Una clave no es válida."))), []),
  v.maxLength(200, "El pase de lista trae demasiadas claves."),
);

export const esquemaSubirPaseLista = v.object(
  {
    loteId: textoOpcional("El lote no es válido.", 64),
    grupoMateriaId: textoOpcional("La materia no es válida.", 64),
    fecha: textoOpcional("La fecha no es válida.", 10),
    bloque: v.pipe(v.number("El bloque no es válido."), v.integer("El bloque no es válido."), v.minValue(1, "El bloque no es válido."), v.maxValue(12, "El bloque no es válido.")),
    presentes: listaClavesPase,
    fueraDeEscuela: listaClavesPase,
    reemplazar: v.optional(v.boolean("El dato de reemplazo no es válido."), false),
  },
  "Faltan datos del pase de lista.",
);

// 2026-11-30 — subida masiva del seguimiento médico (Administración escolar).
// Como el registro por parcial, el navegador lee el libro con SheetJS y manda
// solo la cuadrícula. Aquí, la forma y las cotas de cordura; qué es cada columna
// y cada celda lo decide `seguimiento-medico-importar-puro.ts`. Las cotas dan
// para toda la escuela en una hoja (~500 alumnos) o una hoja por grupo.
const MSJ_LIBRO_MEDICO = "El archivo no tiene la forma de una hoja de seguimiento médico.";
const celdaLibroMedico = v.union(
  [
    v.pipe(v.string(MSJ_LIBRO_MEDICO), v.maxLength(500, "Una celda del archivo trae demasiado texto.")),
    v.number(MSJ_LIBRO_MEDICO),
    v.boolean(MSJ_LIBRO_MEDICO),
    v.null(),
  ],
  MSJ_LIBRO_MEDICO,
);
const hojaLibroMedico = v.object(
  {
    nombre: v.pipe(v.string(MSJ_LIBRO_MEDICO), v.maxLength(100, "El nombre de una hoja es demasiado largo.")),
    celdas: v.pipe(
      v.array(
        v.pipe(v.array(celdaLibroMedico, MSJ_LIBRO_MEDICO), v.maxLength(80, "Una hoja trae más de 80 columnas.")),
        MSJ_LIBRO_MEDICO,
      ),
      v.maxLength(1500, "Una hoja trae más de 1500 filas."),
    ),
  },
  MSJ_LIBRO_MEDICO,
);

export const esquemaLibroSeguimientoMedico = v.object(
  { hojas: v.pipe(v.array(hojaLibroMedico, MSJ_LIBRO_MEDICO), v.maxLength(80, "El archivo trae más de 80 hojas.")) },
  MSJ_LIBRO_MEDICO,
);

export const esquemaPlantillaSeguimientoMedico = v.object(
  { formato: v.picklist(["por-grupo", "escuela", "sin-dividir"], "Elige el formato de la plantilla.") },
  "Elige el formato de la plantilla.",
);

export const esquemaEtiquetasMedicasAlumno = v.object(
  {
    curp: textoOpcional("La CURP no es válida.", 40),
    valores: v.pipe(
      v.record(
        v.pipe(v.string(), v.maxLength(80, "Una etiqueta no es válida.")),
        v.pipe(v.string("Un valor no es válido."), v.maxLength(200, "Un valor pasa de 200 caracteres.")),
        "Los valores no son válidos.",
      ),
      v.check((r) => Object.keys(r).length <= 200, "Demasiadas etiquetas."),
    ),
  },
  "Faltan datos del seguimiento médico.",
);

// PROMPT AG (2026-12-11) — plantillas de vista: boleta, registro, calificaciones
// y asistencia. Aquí solo la FORMA de la entrada (vista, alcance, materia, base);
// el `contenido` entra tal cual y lo valida `validarPlantilla` en el servidor —
// el módulo que manda es `lib/escolar/plantilla/plantilla-vista-puro.ts`, y este
// archivo no lo importa para seguir cargando sin compilar (PROMPT H).
const MSJ_PLANTILLA = "Los datos de la plantilla no son válidos.";
const VISTAS_PLANTILLA = ["boleta", "registro", "calificaciones", "asistencia"] as const;
const ALCANCES_PLANTILLA = ["plantel", "materia"] as const;
const uuidMateriaPlantilla = v.optional(
  v.pipe(
    v.custom<unknown>((x) => typeof x === "string", "La materia no es válida."),
    v.transform((x) => (x as string).trim()),
    v.maxLength(64, "La materia no es válida."),
  ),
);
/** El `actualizado_en` que devolvió la base, o `null` si no había borrador. */
const basePlantilla = v.union(
  [
    v.null(),
    v.pipe(
      v.custom<unknown>((x) => typeof x === "string", MSJ_PLANTILLA),
      v.transform((x) => (x as string).trim()),
      v.maxLength(40, MSJ_PLANTILLA),
    ),
  ],
  MSJ_PLANTILLA,
);

export const esquemaAbrirEditorPlantilla = v.object(
  {
    vista: v.picklist(VISTAS_PLANTILLA, MSJ_PLANTILLA),
    alcance: v.picklist(ALCANCES_PLANTILLA, MSJ_PLANTILLA),
    grupoMateriaId: uuidMateriaPlantilla,
  },
  MSJ_PLANTILLA,
);

export const esquemaGuardarBorradorPlantilla = v.object(
  {
    vista: v.picklist(VISTAS_PLANTILLA, MSJ_PLANTILLA),
    alcance: v.picklist(ALCANCES_PLANTILLA, MSJ_PLANTILLA),
    grupoMateriaId: uuidMateriaPlantilla,
    base: basePlantilla,
    contenido: v.any(),
  },
  MSJ_PLANTILLA,
);

export const esquemaPublicarPlantilla = v.object(
  {
    vista: v.picklist(VISTAS_PLANTILLA, MSJ_PLANTILLA),
    alcance: v.picklist(ALCANCES_PLANTILLA, MSJ_PLANTILLA),
    grupoMateriaId: uuidMateriaPlantilla,
    base: basePlantilla,
    /** Publicar con cambios sin guardar ES guardar; vacío publica el borrador tal cual. */
    contenido: v.optional(v.any(), null),
  },
  MSJ_PLANTILLA,
);

export const esquemaDescartarBorradorPlantilla = v.object(
  {
    vista: v.picklist(VISTAS_PLANTILLA, MSJ_PLANTILLA),
    alcance: v.picklist(ALCANCES_PLANTILLA, MSJ_PLANTILLA),
    grupoMateriaId: uuidMateriaPlantilla,
    base: basePlantilla,
  },
  MSJ_PLANTILLA,
);

export const esquemaRestablecerPlantilla = v.object(
  {
    vista: v.picklist(VISTAS_PLANTILLA, MSJ_PLANTILLA),
    alcance: v.picklist(ALCANCES_PLANTILLA, MSJ_PLANTILLA),
    grupoMateriaId: uuidMateriaPlantilla,
  },
  MSJ_PLANTILLA,
);

export const esquemaCopiarPlantillaAMaterias = v.object(
  {
    origenGrupoMateriaId: texto(MSJ_PLANTILLA, 64),
    destinos: v.pipe(
      v.array(texto(MSJ_PLANTILLA, 64)),
      v.maxLength(30, "Son demasiadas materias para copiar."),
    ),
  },
  MSJ_PLANTILLA,
);
