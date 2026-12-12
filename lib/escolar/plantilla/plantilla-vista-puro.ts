/**
 * plantilla-vista-puro.ts — MÓDULO PURO de las plantillas de vista (PROMPT AG).
 *
 * QUÉ ES: la forma de una plantilla (qué bloques se ven, dónde y con qué estilo),
 * el catálogo cerrado de bloques por vista, la validación, la precedencia
 * (materia > plantel > predeterminada), la interpolación de textos y los estilos.
 *
 * QUÉ NO ES: no contiene DATOS (las notas y la asistencia siguen saliendo de las
 * actions de hoy), ni HTML, ni CSS libre, ni URLs: solo tipos de bloque de la
 * lista cerrada, opciones validadas y texto plano con `{campo}`. La plantilla
 * decide cómo se ve, nunca qué datos hay.
 *
 * Toda la suite de `scripts/test-plantilla-vista.mjs` vive de este módulo: sin
 * I/O, sin base de datos, sin `Date.now()` ni aleatorios.
 */
import { puede } from "../../auth/permisos.ts";
import type { PortalRole } from "../../auth/types.ts";

/* ── Tipos base ─────────────────────────────────────────────────────────── */

export const VISTAS = ["boleta", "registro", "calificaciones", "asistencia"] as const;
export type Vista = (typeof VISTAS)[number];

/** Hoja: carta horizontal (boleta y registro), posición libre. Panel: rejilla de 12 columnas. */
export type Superficie = "hoja" | "panel";
export const SUPERFICIE_DE_VISTA: Record<Vista, Superficie> = {
  boleta: "hoja",
  registro: "hoja",
  calificaciones: "panel",
  asistencia: "panel",
};

export type Alcance = "plantel" | "materia";
export type EstadoPlantilla = "borrador" | "publicada";

export type VersionPlantilla = 1;

/** Caja de un bloque de HOJA, en % de la hoja (0..100). */
export type Caja = { x: number; y: number; ancho: number; alto: number };

export type TamanoTexto = "xs" | "sm" | "md" | "lg" | "xl" | "2xl";
export type PesoTexto = "normal" | "semibold" | "bold" | "extrabold";
export type Alineacion = "izquierda" | "centro" | "derecha";
export type Borde = "ninguno" | "fino" | "grueso";
export type Relleno = "ninguno" | "chico" | "mediano" | "grande";
/** Solo hoja. */
export type Fuente = "sans" | "serif" | "mono";

/**
 * Colores del PANEL: solo tokens, que el renderizador traduce a `var(--oc-*)`.
 * Así siguen funcionando el tema claro y el oscuro (decisión 12). En la HOJA el
 * color es `#rrggbb` y va tal cual.
 */
export const TOKENS_COLOR_PANEL = ["texto", "atenuado", "acento", "ok", "alerta", "superficie"] as const;
export type TokenColorPanel = (typeof TOKENS_COLOR_PANEL)[number];

export type EstiloBloque = {
  tamano?: TamanoTexto;
  peso?: PesoTexto;
  alineacion?: Alineacion;
  mayusculas?: boolean;
  italica?: boolean;
  /** Hoja: `#rrggbb`. Panel: token de `TOKENS_COLOR_PANEL`. */
  color?: string;
  fondo?: string;
  borde?: Borde;
  relleno?: Relleno;
  /** Solo hoja. */
  fuente?: Fuente;
};

export type TipoBloque =
  | "texto"
  | "imagen"
  | "linea"
  | "espacio"
  | "datos_alumno"
  | "tabla_materias"
  | "tabla_registro"
  | "tabla_socioemocional"
  | "leyenda"
  | "actividades"
  | "evaluaciones"
  | "resultado"
  | "promedio_calculado"
  | "aviso_sin_notas"
  | "resumen"
  | "desglose_parciales"
  | "leyenda_colores"
  | "calendario_mensual"
  | "detalle_dia";

export type Bloque = {
  id: string;
  tipo: TipoBloque;
  /** Solo hoja. */
  caja?: Caja;
  /** Solo hoja, 0..40. */
  capa?: number;
  /** Solo panel: 12 | 8 | 6 | 4. */
  columnas?: 12 | 8 | 6 | 4;
  estilo: EstiloBloque;
  opciones: Record<string, unknown>;
};

export type PlantillaVista = {
  version: VersionPlantilla;
  vista: Vista;
  bloques: Bloque[];
};

/* ── Catálogo cerrado ───────────────────────────────────────────────────── */

/** Bloques que admite CADA vista. Un bloque de otra vista es error de validación. */
export const BLOQUES_DE_VISTA: Record<Vista, readonly TipoBloque[]> = {
  boleta: ["texto", "imagen", "linea", "datos_alumno", "tabla_materias", "leyenda"],
  registro: ["texto", "imagen", "linea", "datos_alumno", "tabla_registro", "tabla_socioemocional", "leyenda"],
  calificaciones: [
    "texto",
    "imagen",
    "linea",
    "espacio",
    "actividades",
    "evaluaciones",
    "resultado",
    "promedio_calculado",
    "aviso_sin_notas",
  ],
  asistencia: [
    "texto",
    "imagen",
    "linea",
    "espacio",
    "resumen",
    "desglose_parciales",
    "leyenda_colores",
    "calendario_mensual",
    "detalle_dia",
  ],
};

/**
 * Los bloques con datos oficiales o con acciones son OBLIGATORIOS: se pueden
 * mover, redimensionar y re-estilar, pero no borrar (decisión 3).
 */
export const OBLIGATORIOS: Record<Vista, readonly TipoBloque[]> = {
  boleta: ["datos_alumno", "tabla_materias", "leyenda"],
  registro: ["datos_alumno", "tabla_registro", "leyenda"],
  calificaciones: ["evaluaciones", "resultado", "aviso_sin_notas"],
  asistencia: ["resumen", "calendario_mensual", "detalle_dia"],
};

/** Por qué no se puede borrar cada obligatorio (lo dice el editor). */
export const RAZON_OBLIGATORIO: Record<TipoBloque, string> = {
  datos_alumno: "Los datos del alumno son obligatorios: sin ellos la hoja no identifica a quién pertenece.",
  tabla_materias: "La tabla de materias es obligatoria: aquí están las calificaciones oficiales.",
  tabla_registro: "La tabla del registro es obligatoria: aquí están las calificaciones oficiales.",
  leyenda: "La leyenda es obligatoria: sin ella la hoja podría pasar por un documento oficial.",
  evaluaciones: "Las evaluaciones son obligatorias: aquí están las notas del parcial.",
  resultado: "El resultado es obligatorio: aquí están el promedio y la final.",
  aviso_sin_notas: "El aviso es obligatorio: dice con claridad cuándo la materia aún no tiene notas.",
  resumen: "El resumen es obligatorio: aquí está el porcentaje de asistencia.",
  calendario_mensual: "El calendario es obligatorio: es la vista de la asistencia día por día.",
  detalle_dia: "El detalle del día es obligatorio: ahí viven pedir justificación y anular.",
  texto: "",
  imagen: "",
  linea: "",
  espacio: "",
  tabla_socioemocional: "",
  actividades: "",
  promedio_calculado: "",
  desglose_parciales: "",
  leyenda_colores: "",
};

/** «Es obligatorio» para el editor; vacío si no lo es. */
export function razonDeObligatorio(vista: Vista, tipo: TipoBloque): string {
  return OBLIGATORIOS[vista].includes(tipo) ? RAZON_OBLIGATORIO[tipo] : "";
}

/** Los cinco archivos de `decoraciones imagenes/` (decisión 13). No se suben imágenes. */
export const IMAGENES_PLANTILLA = [
  "SEPLogo.png",
  "CetacLogo.png",
  "SEMSLogo.png",
  "DGTAyCMLogo.png",
  "GobiernoDeMexicoLogo.png",
] as const;

export type CampoDeVista = string;

export const CAMPOS_DE_VISTA: Record<Vista, readonly CampoDeVista[]> = {
  boleta: [
    "titulo",
    "institucion",
    "cct",
    "parcial",
    "duracion",
    "nombre",
    "numeroControl",
    "curp",
    "gradoGrupo",
    "carrera",
    "promedioGeneral",
    "asistencia",
  ],
  registro: [
    "titulo",
    "institucion",
    "cct",
    "linea",
    "nombre",
    "numeroControl",
    "curp",
    "gradoGrupo",
    "carrera",
    "promedioGeneral",
  ],
  calificaciones: ["materia", "grado", "grupo", "promedio", "final", "promedioActividades"],
  asistencia: ["nombreAlumno", "porcentaje", "asistencias", "faltas", "pendientes"],
};

export const CAMPOS_DATOS_ALUMNO = ["nombre", "numeroControl", "curp", "gradoGrupo", "carrera"] as const;
export type CampoDatosAlumno = (typeof CAMPOS_DATOS_ALUMNO)[number];

export const COLORES_DIA = ["verde", "naranja", "rojo", "pendiente", "sin_clase"] as const;
export type ColorDiaPlantilla = (typeof COLORES_DIA)[number];

/* ── Límites (decisión 16) ──────────────────────────────────────────────── */

export const MAX_BLOQUES = 40;
export const MAX_TEXTO_BLOQUE = 600;
export const MAX_ROTULO = 40;
export const MAX_TITULO = 60;
export const MAX_BYTES_PLANTILLA = 32 * 1024;
export const PATRON_ID_BLOQUE = /^[a-z0-9-]{1,24}$/;
export const VERSION_PLANTILLA: VersionPlantilla = 1;
/** Piso de la letra de una tabla que no cabe (decisión 11), en cqw. */
export const PISO_TAMANO_TABLA = 0.8;
/** Caja mínima de un bloque de hoja (decisión 10), en %. */
export const MIN_CAJA = 2;
export const CAPA_MAXIMA = 40;

const RE_HEX = /^#[0-9a-fA-F]{6}$/;

/* ── Validación ─────────────────────────────────────────────────────────── */

export type ErrorPlantilla = { bloqueId: string | null; mensaje: string };
export type ValidacionPlantilla =
  | { ok: true; plantilla: PlantillaVista }
  | { ok: false; errores: ErrorPlantilla[] };

const esObjeto = (x: unknown): x is Record<string, unknown> =>
  x !== null && typeof x === "object" && !Array.isArray(x);

function errorDe(bloqueId: string | null, mensaje: string): ErrorPlantilla {
  return { bloqueId, mensaje };
}

/** Los `{campo}` del texto: el desconocido es error; `{` sin cerrar se deja tal cual. */
function camposDe(texto: string): string[] {
  const campos: string[] = [];
  const re = /\{([A-Za-z]+)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(texto)) !== null) campos.push(m[1]!);
  return campos;
}

function validarCampos(vista: Vista, texto: string): string | null {
  for (const campo of camposDe(texto)) {
    if (!CAMPOS_DE_VISTA[vista].includes(campo)) {
      return `El campo {${campo}} no existe en la vista ${vista}.`;
    }
  }
  return null;
}

function textoOpciones(
  bloqueId: string,
  opciones: Record<string, unknown>,
  clave: string,
  max: number,
  requerido: boolean,
): string | null {
  const v = opciones[clave];
  if (v === undefined) return requerido ? errorTexto(clave) : null;
  if (typeof v !== "string") return errorTexto(clave);
  if (v.length > max) return errorTexto(clave);
  return null;

  function errorTexto(clave: string): string {
    void bloqueId;
    return `El texto de «${clave}» no es válido (máximo ${max} caracteres).`;
  }
}

function textoOpcionalDe(
  opciones: Record<string, unknown>,
  clave: string,
): string | null {
  const v = opciones[clave];
  return typeof v === "string" ? v : null;
}

/** La presentación de un bloque de grupo de notas. */
const PRESENTACIONES = ["tarjetas", "lista", "tabla"] as const;
export type Presentacion = (typeof PRESENTACIONES)[number];

function validarOpciones(vista: Vista, bloque: Bloque): string | null {
  const o = bloque.opciones;
  if (!esObjeto(o)) return "Las opciones del bloque no son válidas.";
  switch (bloque.tipo) {
    case "texto": {
      if (typeof o.texto !== "string") return "El bloque de texto necesita su texto.";
      if (o.texto.length > MAX_TEXTO_BLOQUE) {
        return `El texto pasa de ${MAX_TEXTO_BLOQUE} caracteres.`;
      }
      return validarCampos(vista, o.texto);
    }
    case "imagen": {
      if (typeof o.archivo !== "string" || !(IMAGENES_PLANTILLA as readonly string[]).includes(o.archivo)) {
        return "Elige una de las imágenes disponibles.";
      }
      if (o.ajuste !== undefined && o.ajuste !== "contener" && o.ajuste !== "cubrir") {
        return "El ajuste de la imagen no es válido.";
      }
      return null;
    }
    case "linea": {
      if (o.orientacion !== undefined && o.orientacion !== "horizontal" && o.orientacion !== "vertical") {
        return "La orientación de la línea no es válida.";
      }
      if (o.orientacion === "vertical" && SUPERFICIE_DE_VISTA[vista] === "panel") {
        return "La línea vertical solo existe en la hoja.";
      }
      return null;
    }
    case "espacio":
      return null;
    case "leyenda":
      // No se edita, no se recolorea (decisión 3): ninguna opción, ningún color.
      if (Object.keys(o).length > 0) return "La leyenda no se edita.";
      if (bloque.estilo?.color) return "La leyenda no se recolorea.";
      if (bloque.estilo?.tamano === "xs") return "La leyenda no baja de tamaño sm.";
      return null;
    case "datos_alumno": {
      const campos = o.campos;
      if (!Array.isArray(campos) || campos.length === 0) {
        return "Elige los campos del alumno que se ven.";
      }
      const vistas: CampoDatosAlumno[] = [];
      for (const c of campos) {
        if (!(CAMPOS_DATOS_ALUMNO as readonly string[]).includes(String(c))) {
          return `El campo «${String(c)}» no es de los datos del alumno.`;
        }
        if (vistas.includes(c as CampoDatosAlumno)) return "Hay un campo repetido en los datos del alumno.";
        vistas.push(c as CampoDatosAlumno);
      }
      if (!vistas.includes("nombre") || !vistas.includes("curp")) {
        return "Los datos del alumno siempre incluyen el nombre y la CURP.";
      }
      if (o.rotulos !== undefined) {
        if (!esObjeto(o.rotulos)) return "Los rótulos no son válidos.";
        for (const [k, v] of Object.entries(o.rotulos)) {
          if (!(CAMPOS_DATOS_ALUMNO as readonly string[]).includes(k)) {
            return `El rótulo «${k}» no corresponde a un campo del alumno.`;
          }
          if (typeof v !== "string" || v.length > MAX_ROTULO) {
            return `El rótulo de «${k}» no es válido (máximo ${MAX_ROTULO} caracteres).`;
          }
          const e = validarCampos(vista, v);
          if (e) return e;
        }
      }
      if (o.columnas !== undefined && o.columnas !== 1 && o.columnas !== 2) {
        return "Los datos del alumno van en 1 o 2 columnas.";
      }
      return null;
    }
    case "tabla_materias": {
      for (const clave of ["rotuloMateria", "rotuloCalificacion", "rotuloPromedio", "rotuloAsistencia"]) {
        const e = textoOpciones(bloque.id, o, clave, MAX_ROTULO, false);
        if (e) return e;
      }
      const sinMaterias = textoOpcionalDe(o, "textoSinMaterias");
      if (sinMaterias === null && o.textoSinMaterias !== undefined) return "El texto de «textoSinMaterias» no es válido.";
      if (sinMaterias) {
        const e = validarCampos(vista, sinMaterias);
        if (e) return e;
      }
      for (const clave of ["mostrarPromedio", "mostrarAsistencia"]) {
        if (o[clave] !== undefined && typeof o[clave] !== "boolean") return `«${clave}» no es válido.`;
      }
      return null;
    }
    case "tabla_registro": {
      for (const clave of ["rotuloMateria", "rotuloPromedio", "rotuloPromedioGeneral"]) {
        const e = textoOpciones(bloque.id, o, clave, MAX_ROTULO, false);
        if (e) return e;
      }
      const sinNotas = textoOpcionalDe(o, "textoSinNotas");
      if (sinNotas === null && o.textoSinNotas !== undefined) return "El texto de «textoSinNotas» no es válido.";
      if (sinNotas) {
        const e = validarCampos(vista, sinNotas);
        if (e) return e;
      }
      if (o.mostrarPromedioGeneral !== undefined && typeof o.mostrarPromedioGeneral !== "boolean") {
        return "«mostrarPromedioGeneral» no es válido.";
      }
      return null;
    }
    case "tabla_socioemocional": {
      if (o.mostrarMarca !== undefined && typeof o.mostrarMarca !== "boolean") {
        return "«mostrarMarca» no es válido.";
      }
      return null;
    }
    case "actividades":
    case "evaluaciones":
    case "resultado": {
      const e = textoOpciones(bloque.id, o, "titulo", MAX_TITULO, false);
      if (e) return e;
      if (o.presentacion !== undefined && !(PRESENTACIONES as readonly string[]).includes(String(o.presentacion))) {
        return "La presentación no es válida.";
      }
      if (bloque.tipo === "resultado") {
        for (const clave of ["mostrarPromedio", "mostrarFinal"]) {
          if (o[clave] !== undefined && typeof o[clave] !== "boolean") return `«${clave}» no es válido.`;
        }
      }
      return null;
    }
    case "promedio_calculado": {
      const e = textoOpciones(bloque.id, o, "titulo", MAX_TITULO, false);
      if (e) return e;
      const nota = textoOpcionalDe(o, "nota");
      if (nota === null && o.nota !== undefined) return "El texto de «nota» no es válido.";
      if (nota) {
        const e2 = validarCampos(vista, nota);
        if (e2) return e2;
      }
      return null;
    }
    case "aviso_sin_notas": {
      if (typeof o.texto !== "string") return "El aviso necesita su texto.";
      if (o.texto.length > MAX_TEXTO_BLOQUE) return `El texto pasa de ${MAX_TEXTO_BLOQUE} caracteres.`;
      return validarCampos(vista, o.texto);
    }
    case "resumen": {
      const e = textoOpciones(bloque.id, o, "titulo", MAX_TITULO, false);
      if (e) return e;
      if (o.mostrarConteos !== undefined && typeof o.mostrarConteos !== "boolean") {
        return "«mostrarConteos» no es válido.";
      }
      return null;
    }
    case "desglose_parciales": {
      const e = textoOpciones(bloque.id, o, "titulo", MAX_TITULO, false);
      if (e) return e;
      if (o.mostrarPorMateria !== undefined && typeof o.mostrarPorMateria !== "boolean") {
        return "«mostrarPorMateria» no es válido.";
      }
      return null;
    }
    case "leyenda_colores":
      return null;
    case "calendario_mensual": {
      if (o.colores !== undefined) {
        if (!esObjeto(o.colores)) return "Los colores del calendario no son válidos.";
        for (const [k, v] of Object.entries(o.colores)) {
          if (!(COLORES_DIA as readonly string[]).includes(k)) {
            return `El color «${k}» no es de un día del calendario.`;
          }
          if (!(TOKENS_COLOR_PANEL as readonly string[]).includes(String(v))) {
            return `El color del día «${k}» no es un token válido.`;
          }
        }
      }
      if (o.rotulos !== undefined) {
        if (!esObjeto(o.rotulos)) return "Los rótulos del calendario no son válidos.";
        for (const [k, v] of Object.entries(o.rotulos)) {
          if (!(COLORES_DIA as readonly string[]).includes(k)) {
            return `El rótulo «${k}» no es de un día del calendario.`;
          }
          if (typeof v !== "string" || v.length > 24) {
            return `El rótulo del día «${k}» no es válido (máximo 24 caracteres).`;
          }
          const e = validarCampos(vista, v);
          if (e) return e;
        }
      }
      return null;
    }
    case "detalle_dia": {
      const e = textoOpciones(bloque.id, o, "titulo", MAX_TITULO, false);
      if (e) return e;
      return null;
    }
    default:
      return "El tipo de bloque no existe.";
  }
}

function validarCaja(caja: unknown): string | null {
  if (!esObjeto(caja)) return "La caja del bloque no es válida.";
  const { x, y, ancho, alto } = caja as Record<string, unknown>;
  for (const [k, v] of Object.entries({ x, y, ancho, alto })) {
    if (typeof v !== "number" || !Number.isFinite(v)) return `La posición «${k}» de la caja no es un número.`;
  }
  if ((ancho as number) < MIN_CAJA || (alto as number) < MIN_CAJA) {
    return `La caja mínima es de ${MIN_CAJA} % × ${MIN_CAJA} %.`;
  }
  if ((x as number) < 0 || (y as number) < 0 || (x as number) > 100 || (y as number) > 100) {
    return "La caja se sale de la hoja.";
  }
  if ((x as number) + (ancho as number) > 100 || (y as number) + (alto as number) > 100) {
    return "La caja se sale de la hoja.";
  }
  return null;
}

function validarEstilo(vista: Vista, estilo: unknown): string | null {
  if (estilo === undefined || estilo === null) return null;
  if (!esObjeto(estilo)) return "El estilo del bloque no es válido.";
  const e = estilo as Record<string, unknown>;
  if (e.tamano !== undefined && !["xs", "sm", "md", "lg", "xl", "2xl"].includes(String(e.tamano))) {
    return "El tamaño del texto no es válido.";
  }
  if (e.peso !== undefined && !["normal", "semibold", "bold", "extrabold"].includes(String(e.peso))) {
    return "El peso del texto no es válido.";
  }
  if (e.alineacion !== undefined && !["izquierda", "centro", "derecha"].includes(String(e.alineacion))) {
    return "La alineación no es válida.";
  }
  for (const k of ["mayusculas", "italica"]) {
    if (e[k] !== undefined && typeof e[k] !== "boolean") return `«${k}» no es válido.`;
  }
  const superficie = SUPERFICIE_DE_VISTA[vista];
  for (const k of ["color", "fondo"]) {
    const v = e[k];
    if (v === undefined) continue;
    if (superficie === "hoja") {
      if (typeof v !== "string" || !RE_HEX.test(v)) return "En la hoja el color se escribe #rrggbb.";
    } else {
      if (!(TOKENS_COLOR_PANEL as readonly string[]).includes(String(v))) {
        return "En el panel el color es un token (texto, atenuado, acento, ok, alerta, superficie).";
      }
    }
  }
  if (e.borde !== undefined && !["ninguno", "fino", "grueso"].includes(String(e.borde))) {
    return "El borde no es válido.";
  }
  if (e.relleno !== undefined && !["ninguno", "chico", "mediano", "grande"].includes(String(e.relleno))) {
    return "El relleno no es válido.";
  }
  if (e.fuente !== undefined) {
    if (superficie === "panel") return "La fuente solo se elige en la hoja.";
    if (!["sans", "serif", "mono"].includes(String(e.fuente))) return "La fuente no es válida.";
  }
  return null;
}

/**
 * La validación completa. Todo lo que no cumpla sale como lista de errores con el
 * `bloqueId` responsable; la vista nunca se rompe por una plantilla (quien lee
 * usa `resolverPlantilla` y se salta la que no valida).
 */
export function validarPlantilla(vista: Vista, x: unknown): ValidacionPlantilla {
  if (!esObjeto(x)) return { ok: false, errores: [errorDe(null, "La plantilla no es un objeto.")] };
  if (x.version !== VERSION_PLANTILLA) {
    return { ok: false, errores: [errorDe(null, `La versión de la plantilla no es ${VERSION_PLANTILLA}.`)] };
  }
  if (x.vista !== vista) {
    return { ok: false, errores: [errorDe(null, `La plantilla no es de la vista ${vista}.`)] };
  }
  const crudo = x.bloques;
  if (!Array.isArray(crudo)) return { ok: false, errores: [errorDe(null, "La plantilla no trae bloques.")] };
  if (crudo.length === 0) return { ok: false, errores: [errorDe(null, "La plantilla no trae bloques.")] };
  if (crudo.length > MAX_BLOQUES) {
    return { ok: false, errores: [errorDe(null, `La plantilla pasa de ${MAX_BLOQUES} bloques.`)] };
  }
  let bytes = 0;
  try {
    bytes = new TextEncoder().encode(JSON.stringify(x)).length;
  } catch {
    return { ok: false, errores: [errorDe(null, "La plantilla no se puede leer.")] };
  }
  if (bytes > MAX_BYTES_PLANTILLA) {
    return { ok: false, errores: [errorDe(null, `La plantilla pasa de ${MAX_BYTES_PLANTILLA / 1024} KB.`)] };
  }

  const bloques: Bloque[] = [];
  const errores: ErrorPlantilla[] = [];
  const ids = new Set<string>();
  for (const crudoBloque of crudo) {
    if (!esObjeto(crudoBloque)) {
      errores.push(errorDe(null, "Un bloque no es un objeto."));
      continue;
    }
    const id = crudoBloque.id;
    if (typeof id !== "string" || !PATRON_ID_BLOQUE.test(id)) {
      errores.push(errorDe(null, "El id de un bloque no es válido."));
      continue;
    }
    if (ids.has(id)) {
      errores.push(errorDe(id, `El id «${id}» está repetido.`));
      continue;
    }
    ids.add(id);
    const tipo = crudoBloque.tipo;
    if (typeof tipo !== "string" || !(BLOQUES_DE_VISTA[vista] as readonly string[]).includes(tipo)) {
      errores.push(errorDe(id, `El bloque «${tipo}» no existe en la vista ${vista}.`));
      continue;
    }
    const superficie = SUPERFICIE_DE_VISTA[vista];
    if (superficie === "hoja") {
      if (crudoBloque.caja === undefined) {
        errores.push(errorDe(id, "Todo bloque de la hoja necesita su caja."));
        continue;
      }
      const eCaja = validarCaja(crudoBloque.caja);
      if (eCaja) {
        errores.push(errorDe(id, eCaja));
        continue;
      }
      if (crudoBloque.columnas !== undefined) {
        errores.push(errorDe(id, "Las columnas solo se usan en el panel."));
        continue;
      }
    } else {
      if (crudoBloque.caja !== undefined) {
        errores.push(errorDe(id, "La caja solo se usa en la hoja."));
        continue;
      }
      if (crudoBloque.columnas !== undefined && ![12, 8, 6, 4].includes(Number(crudoBloque.columnas))) {
        errores.push(errorDe(id, "El ancho de un bloque del panel es 12, 8, 6 o 4."));
        continue;
      }
    }
    if (crudoBloque.capa !== undefined) {
      const capa = Number(crudoBloque.capa);
      if (!Number.isInteger(capa) || capa < 0 || capa > CAPA_MAXIMA) {
        errores.push(errorDe(id, `La capa va de 0 a ${CAPA_MAXIMA}.`));
        continue;
      }
    }
    const estilo = (crudoBloque.estilo ?? {}) as Record<string, unknown>;
    const eEstilo = validarEstilo(vista, estilo);
    if (eEstilo) {
      errores.push(errorDe(id, eEstilo));
      continue;
    }
    const opciones = (crudoBloque.opciones ?? {}) as Record<string, unknown>;
    const eOpciones = validarOpciones(vista, { id, tipo, estilo, opciones } as Bloque);
    if (eOpciones) {
      errores.push(errorDe(id, eOpciones));
      continue;
    }
    bloques.push({
      id,
      tipo: tipo as TipoBloque,
      ...(superficie === "hoja" ? { caja: crudoBloque.caja as Caja } : {}),
      ...(crudoBloque.capa !== undefined ? { capa: Number(crudoBloque.capa) } : {}),
      ...(superficie === "panel" && crudoBloque.columnas !== undefined
        ? { columnas: Number(crudoBloque.columnas) as 12 | 8 | 6 | 4 }
        : {}),
      estilo,
      opciones,
    });
  }
  if (errores.length > 0) return { ok: false, errores };
  for (const obligatorio of OBLIGATORIOS[vista]) {
    if (!bloques.some((b) => b.tipo === obligatorio)) {
      errores.push(
        errorDe(null, `La plantilla necesita el bloque obligatorio «${obligatorio}».`),
      );
    }
  }
  if (errores.length > 0) return { ok: false, errores };
  return { ok: true, plantilla: { version: VERSION_PLANTILLA, vista, bloques } };
}

/* ── Predeterminadas y precedencia ──────────────────────────────────────── */

/**
 * Importadas de `plantillas-predeterminadas-puro.ts` para que este módulo no
 * crezca: reproducen lo que se ve hoy (decisión 15).
 */
import { PLANTILLAS_PREDETERMINADAS } from "./plantillas-predeterminadas-puro.ts";

/** La predeterminada de una vista: lo que se ve sin ninguna plantilla guardada. */
export function plantillaPredeterminada(vista: Vista): PlantillaVista {
  return PLANTILLAS_PREDETERMINADAS[vista];
}

export type ResolucionPlantilla = {
  plantilla: PlantillaVista;
  origen: "materia" | "plantel" | "predeterminada";
};

/**
 * Precedencia al leer (decisión 4): materia publicada > plantel publicada >
 * predeterminada. Una guardada que no valida (versión desconocida, forma rota)
 * se salta al nivel siguiente: la vista nunca se rompe por una plantilla.
 */
export function resolverPlantilla(o: {
  vista: Vista;
  /** Contenido guardado de la materia (publicada); `null` si no hay o no valida. */
  materia: unknown;
  /** Contenido guardado del plantel (publicada); `null` si no hay o no valida. */
  plantel: unknown;
}): ResolucionPlantilla {
  const vm = validarPlantilla(o.vista, o.materia);
  if (vm.ok) return { plantilla: vm.plantilla, origen: "materia" };
  const vp = validarPlantilla(o.vista, o.plantel);
  if (vp.ok) return { plantilla: vp.plantilla, origen: "plantel" };
  return { plantilla: plantillaPredeterminada(o.vista), origen: "predeterminada" };
}

/* ── Interpolación ──────────────────────────────────────────────────────── */

/**
 * Sustituye `{campo}` por el valor de `datos`. Un campo desconocido no llega
 * aquí (la validación lo rechaza); un `{` sin cerrar se deja tal cual. El texto
 * del usuario se dibuja como texto de React: nunca pasa por HTML.
 */
export function interpolar(texto: string, datos: Record<string, string>): string {
  return texto.replace(/\{([A-Za-z]+)\}/g, (completo, campo: string) =>
    Object.prototype.hasOwnProperty.call(datos, campo) ? datos[campo]! : completo,
  );
}

/* ── Estilos ────────────────────────────────────────────────────────────── */

const TAMANO_CQW: Record<TamanoTexto, string> = {
  xs: "0.9cqw",
  sm: "1.15cqw",
  md: "1.3cqw",
  lg: "1.6cqw",
  xl: "2cqw",
  "2xl": "2.6cqw",
};
const TAMANO_REM: Record<TamanoTexto, string> = {
  xs: "0.75rem",
  sm: "0.875rem",
  md: "1rem",
  lg: "1.125rem",
  xl: "1.5rem",
  "2xl": "2rem",
};
const PESO_NUM: Record<PesoTexto, number> = { normal: 400, semibold: 600, bold: 700, extrabold: 800 };
const PESO_PANEL: Record<PesoTexto, string> = {
  normal: "font-normal",
  semibold: "font-semibold",
  bold: "font-bold",
  extrabold: "font-extrabold",
};
const ALINEACION_CSS: Record<Alineacion, string> = {
  izquierda: "left",
  centro: "center",
  derecha: "right",
};

/** El token del panel a su variable CSS (decisión 12). */
export function variableDeToken(token: TokenColorPanel): string {
  switch (token) {
    case "texto":
      return "var(--oc-text)";
    case "atenuado":
      return "var(--oc-muted)";
    case "acento":
      return "var(--oc-warn)";
    case "ok":
      return "var(--oc-ok)";
    case "alerta":
      return "var(--oc-alert-text)";
    case "superficie":
      return "var(--oc-border)";
  }
}

export type PropiedadesCss = Record<string, string | number>;

/**
 * El estilo de UN bloque como propiedades CSS para `style`. Nada de clases de
 * Tailwind armadas en tiempo de ejecución y nada de texto del usuario dentro de
 * `style`: solo valores de las listas cerradas.
 */
export function estiloDeBloque(estilo: EstiloBloque | undefined, superficie: Superficie): PropiedadesCss {
  const css: PropiedadesCss = {};
  if (!estilo) return css;
  if (estilo.tamano) css.fontSize = superficie === "hoja" ? TAMANO_CQW[estilo.tamano] : TAMANO_REM[estilo.tamano];
  if (estilo.peso) css.fontWeight = superficie === "hoja" ? PESO_NUM[estilo.peso] : PESO_PANEL[estilo.peso];
  if (estilo.alineacion) css.textAlign = ALINEACION_CSS[estilo.alineacion];
  if (estilo.mayusculas) css.textTransform = "uppercase";
  if (estilo.italica) css.fontStyle = "italic";
  if (estilo.color) css.color = superficie === "hoja" ? estilo.color : variableDeToken(estilo.color as TokenColorPanel);
  if (estilo.fondo) {
    css.background = superficie === "hoja" ? estilo.fondo : variableDeToken(estilo.fondo as TokenColorPanel);
  }
  if (estilo.borde === "fino") {
    css.border = superficie === "hoja" ? "1px solid #999" : "1px solid var(--oc-border)";
  } else if (estilo.borde === "grueso") {
    css.border = superficie === "hoja" ? "2px solid #444" : "2px solid var(--oc-border)";
  }
  if (estilo.relleno && estilo.relleno !== "ninguno") {
    const escala: Record<Exclude<Relleno, "ninguno">, [string, string]> = {
      chico: ["0.8cqw", "0.25rem"],
      mediano: ["1.6cqw", "0.75rem"],
      grande: ["2.4cqw", "1.25rem"],
    };
    const [hoja, panel] = escala[estilo.relleno];
    css.padding = superficie === "hoja" ? hoja : panel;
  }
  if (estilo.fuente) {
    css.fontFamily = estilo.fuente === "serif" ? "Georgia, serif" : estilo.fuente === "mono" ? "'Courier New', monospace" : "Arial, Helvetica, sans-serif";
  }
  return css;
}

/* ── Tablas que no caben (decisión 11) ──────────────────────────────────── */

const ALTURA_DE_LINEA = 1.6;
const PADDING_TABLA = 2;

/**
 * El tamaño de letra que cabe en la caja de una tabla, en cqw. Si las filas
 * caben con el tamaño pedido, se conserva; si no, baja hasta el piso de
 * `PISO_TAMANO_TABLA` (0.8 cqw): la tabla nunca desborda su caja.
 */
export function tamanoQueCabe(o: { altoCaja: number; filas: number; tamanoPedido: number }): number {
  const filas = Math.max(0, o.filas);
  if (filas === 0) return o.tamanoPedido;
  if (filas * o.tamanoPedido * ALTURA_DE_LINEA + PADDING_TABLA <= o.altoCaja) return o.tamanoPedido;
  const cabe = (o.altoCaja - PADDING_TABLA) / (filas * ALTURA_DE_LINEA);
  return Math.max(PISO_TAMANO_TABLA, Math.round(cabe * 10) / 10);
}

/* ── Orden de lectura (decisión 17) ─────────────────────────────────────── */

/** Los bloques en el orden en que se VEN: por `(y, x)`; sin caja, el del arreglo. */
export function ordenDeLectura(bloques: readonly Bloque[]): Bloque[] {
  return [...bloques].sort(
    (a, b) => (a.caja?.y ?? 0) - (b.caja?.y ?? 0) || (a.caja?.x ?? 0) - (b.caja?.x ?? 0),
  );
}

/* ── Campos ─────────────────────────────────────────────────────────────── */

const aTexto = (v: unknown): string => {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  if (typeof v === "boolean") return v ? "Sí" : "No";
  return String(v);
};

/**
 * De la respuesta de la vista al mapa de campos `{campo}`. Las respuestas ya
 * traen los datos con los nombres de `CAMPOS_DE_VISTA` (`BoletaArmada`,
 * `RegistroArmado`, `VistaCalificacionesAlumno`, la de asistencia); aquí solo se
 * pasa a texto: lo que falta sale vacío, nunca rompe.
 */
export function datosDeCampos(vista: Vista, datos: unknown): Record<string, string> {
  const d = esObjeto(datos) ? datos : {};
  const mapa: Record<string, string> = {};
  for (const campo of CAMPOS_DE_VISTA[vista]) mapa[campo] = aTexto(d[campo]);
  return mapa;
}

/* ── Autorización (decisión 7) ──────────────────────────────────────────── */

/**
 * ¿Este rol puede editar la plantilla de este alcance? La matriz vive en
 * `lib/auth/permisos.ts` (no se repite); lo único que añade aquí es la regla del
 * maestro: con `plantilla.editar_materia` solo toca las materias de las que es
 * el dueño activo, y eso no lo dice la matriz.
 */
export function autorizarEdicionPlantilla(o: {
  rol: PortalRole | null;
  alcance: Alcance;
  /** Solo cuenta para el maestro (resuelto en el servidor con `duenoActivo`). */
  esDuenoActivo: boolean;
}): boolean {
  if (o.alcance === "plantel") return puede(o.rol, "plantilla.editar");
  if (!puede(o.rol, "plantilla.editar_materia")) return false;
  if (o.rol === "maestro") return o.esDuenoActivo;
  return true;
}

/**
 * ¿El que LEE esta vista le toca el botón «Editar diseño»? La respuesta de cada
 * vista lo viaja (`puedeEditarPlantilla`); aquí vive el nombre de la capacidad,
 * en un solo sitio (decisión 14). El editor decide el ALCANCE al abrirse; el
 * botón solo dice «puedes editar plantillas».
 */
export function puedeEditarPlantilla(rol: PortalRole | null): boolean {
  return puede(rol, "plantilla.editar");
}
