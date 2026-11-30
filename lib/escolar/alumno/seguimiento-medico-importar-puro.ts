/**
 * seguimiento-medico-importar-puro.ts — MÓDULO PURO. La subida masiva del
 * seguimiento médico por Excel y su plantilla (2026-11-30).
 *
 * Decide, sin base de datos:
 *   1. QUÉ ES CADA COLUMNA del Excel: la CURP, el nombre, una de las diez
 *      etiquetas fijas del apartado (`CAMPOS_SEGUIMIENTO_MEDICO`), una etiqueta
 *      extra ya dada de alta, una etiqueta NUEVA, o algo que se ignora (grado,
 *      grupo, o un dato de «Información personal», que no se sube aquí).
 *   2. QUÉ DICE CADA CELDA: vacía = no tocar; «BORRAR» = quitar el dato;
 *      «X», «Sí», «No» = si la etiqueta aplica; cualquier otro texto = el valor.
 *      Lo que no se entiende (un error de Excel, un tipo de sangre imposible, un
 *      texto de más de 200 caracteres) se aparta y se enseña, no se adivina.
 *   3. A QUIÉN se le aplica: al alumno de la CURP. La hoja donde esté no importa
 *      (un libro por grupo, una hoja con toda la escuela o una lista sin
 *      dividir se leen igual). El nombre solo sirve para avisar si no coincide.
 *      Una CURP repetida en el archivo no se aplica: no hay forma de saber cuál
 *      de las filas es la buena.
 *   4. CÓMO SE ARMA LA PLANTILLA en sus tres formatos.
 *
 * Lo que NO decide: si un valor cambió de verdad al guardar. Eso lo compara la
 * función `guardar_seguimiento_medico_alumno` con el alumno bloqueado
 * (supabase/crear-seguimiento-medico-etiquetas.sql). El «cambia / no cambia» de
 * aquí es para la vista previa.
 */
import { normalizarCurp, pareceCurp } from "../buscar-en-filas.ts";
import { detectarCampoPorEncabezado } from "../materia/mapeo-columnas.ts";
import { nombresCoinciden, normalizarNombre } from "../nombres.ts";
import { CAMPOS_SEGUIMIENTO_MEDICO, CAMPOS_INFORMACION_PERSONAL } from "./grupos-campos-personales.ts";
import { etiquetaCampoPersonal } from "./informacion-personal.ts";
import { claveDeGrupo, etiquetaDeGrupo } from "./roster-ciclo-puro.ts";

// ── Tipos ──────────────────────────────────────────────────────────────────

export type CampoMedico = (typeof CAMPOS_SEGUIMIENTO_MEDICO)[number];

/** Una celda tal como la manda el navegador (SheetJS, `raw: true`). */
export type CeldaLibro = string | number | boolean | null;
export type HojaLibro = { nombre: string; celdas: CeldaLibro[][] };

/** Una etiqueta extra del catálogo `seguimiento_medico_etiquetas`. */
export type EtiquetaMedicaExtra = { clave: string; nombre: string; orden: number };

export type FormatoPlantillaMedica = "por-grupo" | "escuela" | "sin-dividir";

/** A dónde va el valor de una columna. */
export type DestinoMedico =
  | { tipo: "fijo"; campo: CampoMedico; etiqueta: string }
  | { tipo: "extra"; clave: string; etiqueta: string }
  | { tipo: "nueva"; clave: string; etiqueta: string };

export type ParteNombre = "completo" | "paterno" | "materno" | "nombres";

export type ResolucionEncabezado =
  | DestinoMedico
  | { tipo: "curp" }
  | { tipo: "nombre"; parte: ParteNombre }
  /** `motivo` null = se ignora en silencio (grado, grupo, número de lista…). */
  | { tipo: "ignorar"; motivo: string | null };

export type LecturaCelda =
  | { tipo: "sin-cambio" }
  /** `valor` null = quitar el dato. */
  | { tipo: "valor"; valor: string | null }
  | { tipo: "no-se-entiende"; motivo: string };

/** Lo que una fila del Excel dice de un alumno. */
export type FilaMedica = {
  hoja: string;
  /** Número de fila como lo ve Excel (1 = primera). */
  fila: number;
  curp: string;
  nombre: string;
  fijos: Partial<Record<CampoMedico, string | null>>;
  extras: Record<string, string | null>;
};

export type Lugar = { hoja: string; fila: number };
export type CeldaNoEntendida = Lugar & { curp: string; columna: string; valor: string; motivo: string };
export type EncabezadoIgnorado = { hoja: string; encabezado: string; motivo: string };

export type LecturaLibroMedico = {
  filas: FilaMedica[];
  hojas: { nombre: string; alumnos: number; motivoIgnorada: string | null }[];
  columnas: { etiqueta: string; tipo: DestinoMedico["tipo"] }[];
  etiquetasNuevas: { clave: string; nombre: string }[];
  encabezadosIgnorados: EncabezadoIgnorado[];
  curpsInvalidas: (Lugar & { valor: string })[];
  curpsDuplicadas: { curp: string; lugares: Lugar[] }[];
  celdasNoEntendidas: CeldaNoEntendida[];
  /** Si no es null, el archivo no se puede aplicar. */
  bloqueo: string | null;
};

/** Lo guardado hoy de un alumno que existe en ALUMNOS. */
export type MedicoActual = {
  nombre: string;
  fijos: Partial<Record<CampoMedico, string | null>>;
  extras: Record<string, string | null>;
};

export type FilaConCambios = FilaMedica & { celdasQueCambian: number };

export type PrevisualizacionMedica = {
  ok: true;
  hojas: LecturaLibroMedico["hojas"];
  columnas: LecturaLibroMedico["columnas"];
  etiquetasNuevas: string[];
  encabezadosIgnorados: EncabezadoIgnorado[];
  encontrados: number;
  noEncontrados: (Lugar & { curp: string; nombre: string })[];
  curpsInvalidas: LecturaLibroMedico["curpsInvalidas"];
  curpsDuplicadas: { curp: string; lugares: string[] }[];
  celdasNoEntendidas: CeldaNoEntendida[];
  nombresDistintos: (Lugar & { curp: string; enArchivo: string; enSistema: string })[];
  alumnosConCambios: number;
  celdasQueCambian: number;
  celdasQueSeVacian: number;
  /** Total de cada lista antes de recortarla a `LIMITE_LISTA`. */
  totales: {
    noEncontrados: number;
    curpsInvalidas: number;
    curpsDuplicadas: number;
    celdasNoEntendidas: number;
    nombresDistintos: number;
    encabezadosIgnorados: number;
  };
  bloqueo: string | null;
  puedeAplicar: boolean;
};

/** Lo que recibe `importar_seguimiento_medico` por alumno. */
export type FilaLote = {
  curp: string;
  patch: Partial<Record<CampoMedico, string | null>>;
  campos_auditados: CampoMedico[];
  extras: Record<string, string | null>;
};

export type HojaPlantilla = { nombre: string; filas: string[][]; anchos: number[] };

/** Un alumno del padrón, lo que la plantilla necesita de él. */
export type AlumnoPlantilla = {
  curp: string;
  nombre: string;
  grado: string;
  grupo: string;
  carrera: string;
};

// ── Constantes ─────────────────────────────────────────────────────────────

export const FORMATOS_PLANTILLA_MEDICA: readonly FormatoPlantillaMedica[] = ["por-grupo", "escuela", "sin-dividir"];

export const ROTULO_FORMATO_PLANTILLA: Readonly<Record<FormatoPlantillaMedica, string>> = {
  "por-grupo": "Una hoja por grupo",
  escuela: "Toda la escuela en una hoja (con grado, grupo y carrera)",
  "sin-dividir": "Lista de alumnos sin dividir (en orden alfabético)",
};

/** Lo que se escribe en una celda para QUITAR un dato. Vacía = no tocar. */
export const PALABRA_BORRAR = "BORRAR";

export const VALOR_MAX = 200;
export const NOMBRE_ETIQUETA_MAX = 60;
/** Cota de cordura: más etiquetas nuevas de golpe suele ser un archivo equivocado. */
export const MAX_ETIQUETAS_NUEVAS = 20;
/** Cuántas entradas de cada lista se mandan a la pantalla. */
export const LIMITE_LISTA = 300;
/** Alumnos por llamada a `importar_seguimiento_medico`: cada lote es atómico. */
export const TAMANO_LOTE_IMPORTACION = 100;
/** En qué filas se busca la de encabezados (por si el archivo trae un título encima). */
const FILAS_BUSCAR_ENCABEZADO = 10;

const MOTIVO_PERSONAL =
  "Es de «Información personal»: aquí solo se sube el seguimiento médico.";

/**
 * La CURP, el nombre, el número de control, el grado, el grupo y la carrera se
 * reconocen con los MISMOS alias que la carga del roster
 * (`detectarCampoPorEncabezado`, materia/mapeo-columnas.ts). Aquí solo van los
 * que esa lista no tiene porque no son del roster.
 */
const NOMBRE_COMPLETO = new Set([
  "ALUMNO", "ALUMNA", "ALUMNO(A)", "NOMBRE DEL ALUMNO(A)", "NOMBRE DEL ESTUDIANTE", "ESTUDIANTE",
]);
const IGNORAR_EN_SILENCIO = new Set([
  "NO", "NO.", "#", "N°", "NO°", "NUM", "NUM.", "NUMERO", "NUMERO DE LISTA", "LISTA",
  "NO. DE CONTROL", "NO DE CONTROL", "SEMESTRE", "GRADO Y GRUPO", "ESPECIALIDAD", "TURNO",
]);
const PARTE_DEL_ROSTER: Readonly<Record<string, ParteNombre>> = {
  nombre: "nombres",
  pApellido: "paterno",
  sApellido: "materno",
};
const PERSONALES_EXTRA = ["SEXO", "TELEFONO", "CORREO ELECTRONICO", "COMENTARIO PERSONAL", "FECHA DE NACIMIENTO"];

/** Otros nombres con que llega una etiqueta fija. */
const ALIAS_FIJOS: Readonly<Record<string, CampoMedico>> = {
  SANGRE: "TIPO DE SANGRE",
  "TIPO SANGUINEO": "TIPO DE SANGRE",
  "GRUPO SANGUINEO": "TIPO DE SANGRE",
  "GRUPO Y RH": "TIPO DE SANGRE",
  ALERGIA: "ALERGIAS",
  "USA LENTES": "LENTES",
  "ENFERMEDADES CRONICAS": "ENFERMEDAD CRONICA",
  "NECESIDADES PSICOLOGICAS": "NECESIDAD PSICOLOGICA",
  VACUNAS: "VACUNACION",
  "CARTILLA DE VACUNACION": "VACUNACION",
  ALTURA: "ESTATURA",
};

const ERROR_EXCEL = /^#(N\/A|REF!|VALUE!|VALOR!|DIV\/0!|NAME\?|NOMBRE\?|NUM!|NULL!|NULO!|SPILL!|CALC!)$/i;
// Sin «S» ni «N» sueltas: en Talla, «S» es una talla, no un «sí».
const SI = new Set(["X", "✓", "✔", "SI"]);
const NO = new Set(["NO"]);
const TIPOS_SANGRE = new Set(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]);

// ── Funciones puras ────────────────────────────────────────────────────────

/** La identidad de una etiqueta: su nombre normalizado. «Asma » = «ASMA». */
export function claveEtiquetaMedica(nombre: string): string {
  return normalizarNombre(nombre).replace(/[.:;,]+$/, "").trim();
}

/** El encabezado como se presenta: recortado, espacios simples, sin «:» final. */
export function nombrePresentadoEtiqueta(nombre: string): string {
  return nombre.replace(/\s+/g, " ").trim().replace(/[.:;,]+$/, "").trim();
}

/** Las diez etiquetas fijas, con su nombre amigable, en el orden del apartado. */
export function etiquetasFijas(): { campo: CampoMedico; etiqueta: string }[] {
  return CAMPOS_SEGUIMIENTO_MEDICO.map((campo) => ({ campo, etiqueta: etiquetaCampoPersonal(campo) }));
}

/** ¿Qué es esta columna? Ver la cabecera del módulo. */
export function resolverEncabezado(
  encabezado: string,
  extras: ReadonlyMap<string, EtiquetaMedicaExtra>,
): ResolucionEncabezado {
  const presentado = nombrePresentadoEtiqueta(encabezado);
  const h = claveEtiquetaMedica(encabezado);
  if (!h) return { tipo: "ignorar", motivo: null };

  const roster = detectarCampoPorEncabezado(encabezado)?.campo;
  if (roster === "curp") return { tipo: "curp" };
  // «NOMBRE» solo, sin columnas de apellidos, es el nombre completo: `nombreDeFila`
  // une las partes que haya, así que da lo mismo llamarlo «nombres».
  if (roster && Object.hasOwn(PARTE_DEL_ROSTER, roster)) return { tipo: "nombre", parte: PARTE_DEL_ROSTER[roster] };
  if (roster) return { tipo: "ignorar", motivo: null };
  if (NOMBRE_COMPLETO.has(h)) return { tipo: "nombre", parte: "completo" };
  if (IGNORAR_EN_SILENCIO.has(h)) return { tipo: "ignorar", motivo: null };

  const fijo = campoFijoDe(h);
  if (fijo) return { tipo: "fijo", campo: fijo, etiqueta: etiquetaCampoPersonal(fijo) };

  if (esDatoPersonal(h)) return { tipo: "ignorar", motivo: MOTIVO_PERSONAL };

  const extra = extras.get(h);
  if (extra) return { tipo: "extra", clave: extra.clave, etiqueta: extra.nombre };

  if (/^__EMPTY/i.test(presentado) || /^COLUMNA?\s*\d+$/.test(h) || /^COLUMN\d+$/.test(h)) {
    return { tipo: "ignorar", motivo: "Columna sin nombre." };
  }
  if (!/\p{L}/u.test(h)) return { tipo: "ignorar", motivo: "El encabezado no tiene letras." };
  if (presentado.length > NOMBRE_ETIQUETA_MAX) {
    return { tipo: "ignorar", motivo: `El nombre de la etiqueta pasa de ${NOMBRE_ETIQUETA_MAX} caracteres.` };
  }
  return { tipo: "nueva", clave: h, etiqueta: presentado };
}

/** ¿Qué dice esta celda para esa etiqueta? Ver la cabecera del módulo. */
export function interpretarCeldaMedica(celda: CeldaLibro | undefined, destino: DestinoMedico): LecturaCelda {
  if (celda === null || celda === undefined) return { tipo: "sin-cambio" };
  if (typeof celda === "boolean") return { tipo: "valor", valor: celda ? "Sí" : "No" };
  const texto = String(celda).replace(/\s+/g, " ").trim();
  if (!texto) return { tipo: "sin-cambio" };

  if (normalizarNombre(texto) === PALABRA_BORRAR) return { tipo: "valor", valor: null };
  if (ERROR_EXCEL.test(texto)) return { tipo: "no-se-entiende", motivo: "Es un error de fórmula de Excel." };
  if (texto.length > VALOR_MAX) {
    return { tipo: "no-se-entiende", motivo: `Pasa de ${VALOR_MAX} caracteres.` };
  }

  if (destino.tipo === "fijo" && destino.campo === "TIPO DE SANGRE") {
    const sangre = normalizarTipoSangre(texto);
    return sangre
      ? { tipo: "valor", valor: sangre }
      : { tipo: "no-se-entiende", motivo: "No es un tipo de sangre (A+, A-, B+, B-, AB+, AB-, O+, O-)." };
  }

  const n = normalizarNombre(texto);
  if (SI.has(n)) return { tipo: "valor", valor: "Sí" };
  if (NO.has(n)) return { tipo: "valor", valor: "No" };
  return { tipo: "valor", valor: texto };
}

/** «o positivo», «0+», «O POS» → «O+». null si no es un tipo de sangre. */
export function normalizarTipoSangre(texto: string): string | null {
  let t = normalizarNombre(texto).replace(/\bRH\b/g, "").replace(/\s+/g, "");
  t = t.replace(/POSITIVO$|POS$/, "+").replace(/NEGATIVO$|NEG$/, "-");
  t = t.replace(/^0/, "O");
  return TIPOS_SANGRE.has(t) ? t : null;
}

/**
 * Lee el libro entero: cada hoja, su fila de encabezados y sus alumnos. No sabe
 * qué alumnos existen: eso lo cruza `previsualizarImportacionMedica`.
 */
export function leerLibroMedico(
  hojas: readonly HojaLibro[],
  catalogo: readonly EtiquetaMedicaExtra[],
): LecturaLibroMedico {
  const extras = new Map(catalogo.map((e) => [e.clave, e]));
  const resumenHojas: LecturaLibroMedico["hojas"] = [];
  const columnas = new Map<string, { etiqueta: string; tipo: DestinoMedico["tipo"] }>();
  const nuevas = new Map<string, string>();
  const ignorados: EncabezadoIgnorado[] = [];
  const invalidas: LecturaLibroMedico["curpsInvalidas"] = [];
  const noEntendidas: CeldaNoEntendida[] = [];
  const lugaresPorCurp = new Map<string, Lugar[]>();
  const filas: FilaMedica[] = [];

  for (const hoja of hojas) {
    const celdas = hoja.celdas ?? [];
    const idxEnc = filaDeEncabezados(celdas, extras);
    if (idxEnc < 0) {
      const vacia = celdas.every((f) => (f ?? []).every((c) => textoCelda(c) === ""));
      resumenHojas.push({ nombre: hoja.nombre, alumnos: 0, motivoIgnorada: vacia ? "Está vacía." : "No tiene columna CURP." });
      continue;
    }

    // Qué es cada columna. Un destino repetido en la misma hoja: gana la primera.
    const encabezados = (celdas[idxEnc] ?? []).map(textoCelda);
    let idxCurp = -1;
    const nombreCols: { i: number; parte: ParteNombre }[] = [];
    const destinos: { i: number; destino: DestinoMedico; encabezado: string }[] = [];
    const vistos = new Map<string, string>();
    encabezados.forEach((enc, i) => {
      const r = resolverEncabezado(enc, extras);
      if (r.tipo === "curp") {
        if (idxCurp < 0) idxCurp = i;
        return;
      }
      if (r.tipo === "nombre") return void nombreCols.push({ i, parte: r.parte });
      if (r.tipo === "ignorar") {
        if (r.motivo) ignorados.push({ hoja: hoja.nombre, encabezado: enc, motivo: r.motivo });
        return;
      }
      const id = idDestino(r);
      const previo = vistos.get(id);
      if (previo !== undefined) {
        ignorados.push({ hoja: hoja.nombre, encabezado: enc, motivo: `Repite la columna «${previo}».` });
        return;
      }
      vistos.set(id, enc);
      destinos.push({ i, destino: r, encabezado: enc });
      if (!columnas.has(id)) columnas.set(id, { etiqueta: r.etiqueta, tipo: r.tipo });
      if (r.tipo === "nueva" && !nuevas.has(r.clave)) nuevas.set(r.clave, r.etiqueta);
    });

    let alumnosHoja = 0;
    for (let fi = idxEnc + 1; fi < celdas.length; fi++) {
      const fila = celdas[fi] ?? [];
      if (fila.every((c) => textoCelda(c) === "")) continue;
      const lugar: Lugar = { hoja: hoja.nombre, fila: fi + 1 };
      const crudo = textoCelda(fila[idxCurp]);
      const curp = normalizarCurp(crudo).replace(/\s+/g, "");
      if (!curp || !pareceCurp(curp)) {
        invalidas.push({ ...lugar, valor: crudo });
        continue;
      }
      alumnosHoja++;
      const lugares = lugaresPorCurp.get(curp) ?? [];
      lugares.push(lugar);
      lugaresPorCurp.set(curp, lugares);

      const medica: FilaMedica = { ...lugar, curp, nombre: nombreDeFila(fila, nombreCols), fijos: {}, extras: {} };
      for (const { i, destino, encabezado } of destinos) {
        const lectura = interpretarCeldaMedica(fila[i], destino);
        if (lectura.tipo === "sin-cambio") continue;
        if (lectura.tipo === "no-se-entiende") {
          noEntendidas.push({ ...lugar, curp, columna: encabezado, valor: textoCelda(fila[i]), motivo: lectura.motivo });
          continue;
        }
        if (destino.tipo === "fijo") medica.fijos[destino.campo] = lectura.valor;
        else medica.extras[destino.clave] = lectura.valor;
      }
      filas.push(medica);
    }
    resumenHojas.push({ nombre: hoja.nombre, alumnos: alumnosHoja, motivoIgnorada: null });
  }

  const duplicadas = [...lugaresPorCurp.entries()]
    .filter(([, l]) => l.length > 1)
    .map(([curp, lugares]) => ({ curp, lugares }));
  const repetidas = new Set(duplicadas.map((d) => d.curp));

  let bloqueo: string | null = null;
  if (resumenHojas.every((h) => h.motivoIgnorada !== null)) {
    bloqueo = "Ninguna hoja tiene una columna CURP.";
  } else if (columnas.size === 0) {
    bloqueo = "El archivo no trae ninguna columna de seguimiento médico.";
  } else if (nuevas.size > MAX_ETIQUETAS_NUEVAS) {
    bloqueo = `El archivo daría de alta ${nuevas.size} etiquetas nuevas (el máximo por subida es ${MAX_ETIQUETAS_NUEVAS}). Revisa los encabezados.`;
  }

  return {
    filas: filas.filter((f) => !repetidas.has(f.curp)),
    hojas: resumenHojas,
    columnas: [...columnas.values()],
    etiquetasNuevas: [...nuevas.entries()].map(([clave, nombre]) => ({ clave, nombre })),
    encabezadosIgnorados: ignorados,
    curpsInvalidas: invalidas,
    curpsDuplicadas: duplicadas,
    celdasNoEntendidas: noEntendidas,
    bloqueo,
  };
}

/** Cruza lo leído con lo guardado: quién existe, qué cambia y qué no coincide. */
export function previsualizarImportacionMedica(
  lectura: LecturaLibroMedico,
  actuales: ReadonlyMap<string, MedicoActual>,
): { previa: PrevisualizacionMedica; filasConCambios: FilaConCambios[] } {
  const noEncontrados: PrevisualizacionMedica["noEncontrados"] = [];
  const nombresDistintos: PrevisualizacionMedica["nombresDistintos"] = [];
  const filasConCambios: FilaConCambios[] = [];
  let encontrados = 0;
  let celdasQueCambian = 0;
  let celdasQueSeVacian = 0;

  for (const f of lectura.filas) {
    const actual = actuales.get(f.curp);
    if (!actual) {
      noEncontrados.push({ hoja: f.hoja, fila: f.fila, curp: f.curp, nombre: f.nombre });
      continue;
    }
    encontrados++;
    if (f.nombre && actual.nombre && !nombresCoinciden(f.nombre, actual.nombre)) {
      nombresDistintos.push({ hoja: f.hoja, fila: f.fila, curp: f.curp, enArchivo: f.nombre, enSistema: actual.nombre });
    }
    let cambian = 0;
    const contar = (nuevo: string | null, antes: string | null | undefined) => {
      const a = textoONull(antes);
      if (nuevo === a) return;
      cambian++;
      if (nuevo === null) celdasQueSeVacian++;
    };
    for (const [campo, valor] of Object.entries(f.fijos)) contar(valor ?? null, actual.fijos[campo as CampoMedico]);
    for (const [clave, valor] of Object.entries(f.extras)) contar(valor, actual.extras[clave]);
    if (cambian > 0) {
      celdasQueCambian += cambian;
      filasConCambios.push({ ...f, celdasQueCambian: cambian });
    }
  }

  const puedeAplicar =
    lectura.bloqueo === null && (filasConCambios.length > 0 || lectura.etiquetasNuevas.length > 0);

  const previa: PrevisualizacionMedica = {
    ok: true,
    hojas: lectura.hojas,
    columnas: lectura.columnas,
    etiquetasNuevas: lectura.etiquetasNuevas.map((e) => e.nombre),
    encabezadosIgnorados: lectura.encabezadosIgnorados.slice(0, LIMITE_LISTA),
    encontrados,
    noEncontrados: noEncontrados.slice(0, LIMITE_LISTA),
    curpsInvalidas: lectura.curpsInvalidas.slice(0, LIMITE_LISTA),
    curpsDuplicadas: lectura.curpsDuplicadas
      .slice(0, LIMITE_LISTA)
      .map((d) => ({ curp: d.curp, lugares: d.lugares.map((l) => `${l.hoja}, fila ${l.fila}`) })),
    celdasNoEntendidas: lectura.celdasNoEntendidas.slice(0, LIMITE_LISTA),
    nombresDistintos: nombresDistintos.slice(0, LIMITE_LISTA),
    alumnosConCambios: filasConCambios.length,
    celdasQueCambian,
    celdasQueSeVacian,
    totales: {
      noEncontrados: noEncontrados.length,
      curpsInvalidas: lectura.curpsInvalidas.length,
      curpsDuplicadas: lectura.curpsDuplicadas.length,
      celdasNoEntendidas: lectura.celdasNoEntendidas.length,
      nombresDistintos: nombresDistintos.length,
      encabezadosIgnorados: lectura.encabezadosIgnorados.length,
    },
    bloqueo: lectura.bloqueo,
    puedeAplicar,
  };
  return { previa, filasConCambios };
}

/**
 * Las filas con cambios, en lotes para `importar_seguimiento_medico`. Por
 * alumno van TODAS sus celdas leídas (no solo las que cambian): la función
 * compara con la fila bloqueada y solo registra lo que de verdad cambió.
 */
export function planLotesImportacion(
  filas: readonly FilaMedica[],
  tamano = TAMANO_LOTE_IMPORTACION,
): FilaLote[][] {
  const lotes: FilaLote[][] = [];
  const paso = Math.max(1, Math.floor(tamano));
  for (let i = 0; i < filas.length; i += paso) {
    lotes.push(
      filas.slice(i, i + paso).map((f) => {
        const patch: FilaLote["patch"] = {};
        for (const campo of CAMPOS_SEGUIMIENTO_MEDICO) {
          if (Object.hasOwn(f.fijos, campo)) patch[campo] = f.fijos[campo] ?? null;
        }
        return {
          curp: f.curp,
          patch,
          campos_auditados: CAMPOS_SEGUIMIENTO_MEDICO.filter((c) => Object.hasOwn(patch, c)),
          extras: { ...f.extras },
        };
      }),
    );
  }
  return lotes;
}

/** Encabezados de la plantilla: identidad + las diez fijas + las extra por orden. */
export function encabezadosPlantillaMedica(
  catalogo: readonly EtiquetaMedicaExtra[],
  conGrupo: boolean,
): string[] {
  const identidad = conGrupo ? ["CURP", "NOMBRE", "GRADO", "GRUPO", "CARRERA"] : ["CURP", "NOMBRE"];
  const extras = [...catalogo].sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre, "es"));
  return [...identidad, ...etiquetasFijas().map((e) => e.etiqueta), ...extras.map((e) => e.nombre)];
}

/**
 * La plantilla en uno de sus tres formatos. Lleva a los alumnos con CURP y
 * nombre, y las celdas médicas VACÍAS: una celda vacía no toca nada al subirla,
 * así que una plantilla vieja nunca pisa lo que un padre capturó después.
 */
export function planPlantillaMedica(
  formato: FormatoPlantillaMedica,
  alumnos: readonly AlumnoPlantilla[],
  catalogo: readonly EtiquetaMedicaExtra[],
): HojaPlantilla[] {
  const porNombre = (a: AlumnoPlantilla, b: AlumnoPlantilla) =>
    a.nombre.localeCompare(b.nombre, "es") || a.curp.localeCompare(b.curp);
  const conGrupo = formato !== "sin-dividir";
  const encabezados = encabezadosPlantillaMedica(catalogo, conGrupo);
  const vacias = encabezados.length - (conGrupo ? 5 : 2);
  const anchos = [20, 34, ...(conGrupo ? [8, 8, 14] : []), ...Array.from({ length: vacias }, () => 16)];
  const fila = (a: AlumnoPlantilla) => [
    a.curp,
    a.nombre,
    ...(conGrupo ? [a.grado, a.grupo, a.carrera] : []),
    ...Array.from({ length: vacias }, () => ""),
  ];

  if (formato === "sin-dividir") {
    return [{ nombre: "Alumnos", filas: [encabezados, ...[...alumnos].sort(porNombre).map(fila)], anchos }];
  }

  const grupos = new Map<string, AlumnoPlantilla[]>();
  for (const a of alumnos) {
    const k = claveDeGrupo(a);
    const lista = grupos.get(k) ?? [];
    lista.push(a);
    grupos.set(k, lista);
  }
  const ordenGrupos = [...grupos.values()]
    .map((l) => l.sort(porNombre))
    .sort((x, y) => compararGrupo(x[0], y[0]));

  if (formato === "escuela") {
    return [{ nombre: "Toda la escuela", filas: [encabezados, ...ordenGrupos.flat().map(fila)], anchos }];
  }

  const usados = new Set<string>();
  return ordenGrupos.map((lista) => ({
    nombre: nombreHojaExcel(etiquetaDeGrupo(lista[0]), usados),
    filas: [encabezados, ...lista.map(fila)],
    anchos,
  }));
}

/**
 * Nombre válido de hoja de Excel: sin `\ / ? * [ ] :`, sin apóstrofo al borde,
 * 31 caracteres como máximo y sin repetirse (Excel no distingue mayúsculas).
 * Registra el nombre elegido en `usados`.
 */
export function nombreHojaExcel(deseado: string, usados: Set<string>): string {
  let base = deseado.replace(/[\\/?*[\]:]/g, "-").replace(/^'+|'+$/g, "").replace(/\s+/g, " ").trim();
  if (!base) base = "Hoja";
  base = base.slice(0, 31).trim();
  let nombre = base;
  for (let n = 2; usados.has(nombre.toUpperCase()); n++) {
    const sufijo = ` (${n})`;
    nombre = `${base.slice(0, 31 - sufijo.length).trim()}${sufijo}`;
  }
  usados.add(nombre.toUpperCase());
  return nombre;
}

export function nombreArchivoPlantillaMedica(formato: FormatoPlantillaMedica, ciclo: string | null): string {
  const sufijo = (ciclo ?? "ciclo").replace(/[^\w-]+/g, "-");
  return `seguimiento-medico-${formato}-${sufijo}.xlsx`;
}

// ── Helpers privados ───────────────────────────────────────────────────────

function textoCelda(c: CeldaLibro | undefined): string {
  if (c === null || c === undefined) return "";
  if (typeof c === "boolean") return c ? "Sí" : "No";
  return String(c).replace(/\s+/g, " ").trim();
}

function textoONull(x: string | null | undefined): string | null {
  const t = (x ?? "").replace(/\s+/g, " ").trim();
  return t || null;
}

const FIJO_POR_CLAVE: ReadonlyMap<string, CampoMedico> = (() => {
  const m = new Map<string, CampoMedico>();
  for (const campo of CAMPOS_SEGUIMIENTO_MEDICO) {
    m.set(claveEtiquetaMedica(campo), campo);
    m.set(claveEtiquetaMedica(etiquetaCampoPersonal(campo)), campo);
  }
  for (const [alias, campo] of Object.entries(ALIAS_FIJOS)) m.set(alias, campo);
  return m;
})();

function campoFijoDe(clave: string): CampoMedico | null {
  return FIJO_POR_CLAVE.get(clave) ?? null;
}

const PERSONALES: ReadonlySet<string> = new Set([
  ...CAMPOS_INFORMACION_PERSONAL.flatMap((c) => [claveEtiquetaMedica(c), claveEtiquetaMedica(etiquetaCampoPersonal(c))]),
  ...PERSONALES_EXTRA,
]);

function esDatoPersonal(clave: string): boolean {
  return PERSONALES.has(clave);
}

function idDestino(d: DestinoMedico): string {
  return d.tipo === "fijo" ? `fijo:${d.campo}` : `extra:${d.clave}`;
}

/** La primera de las primeras filas que trae una columna CURP, o -1. */
function filaDeEncabezados(celdas: readonly CeldaLibro[][], extras: ReadonlyMap<string, EtiquetaMedicaExtra>): number {
  const tope = Math.min(celdas.length, FILAS_BUSCAR_ENCABEZADO);
  for (let i = 0; i < tope; i++) {
    if ((celdas[i] ?? []).some((c) => resolverEncabezado(textoCelda(c), extras).tipo === "curp")) return i;
  }
  return -1;
}

function nombreDeFila(fila: readonly CeldaLibro[], cols: readonly { i: number; parte: ParteNombre }[]): string {
  const completo = cols.find((c) => c.parte === "completo");
  if (completo) return textoCelda(fila[completo.i]);
  const parte = (p: ParteNombre) => cols.filter((c) => c.parte === p).map((c) => textoCelda(fila[c.i])).join(" ");
  return [parte("paterno"), parte("materno"), parte("nombres")].filter(Boolean).join(" ").trim();
}

/** Por grado, luego grupo, luego carrera; «Sin grupo» al final. */
function compararGrupo(a: AlumnoPlantilla, b: AlumnoPlantilla): number {
  const vacio = (x: AlumnoPlantilla) => (x.grado || x.grupo ? 0 : 1);
  return (
    vacio(a) - vacio(b) ||
    a.grado.localeCompare(b.grado, "es", { numeric: true }) ||
    a.grupo.localeCompare(b.grupo, "es") ||
    a.carrera.localeCompare(b.carrera, "es")
  );
}
