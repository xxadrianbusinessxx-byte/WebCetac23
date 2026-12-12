/**
 * plantillas-predeterminadas-puro.ts — MÓDULO PURO. Las plantillas que dicen
 * «lo que se ve hoy» en las cuatro vistas, más los datos de ejemplo del editor.
 *
 * ── Por qué va aparte ─────────────────────────────────────────────────────
 * `plantilla-vista-puro.ts` ya está cerca de su techo y estas plantillas son
 * datos largos: la familia `plantilla/` no pasa de `LIMITE_LINEAS` (C9) solo
 * porque aquí vive lo que no cabe allá.
 *
 * ── De dónde salen los textos ─────────────────────────────────────────────
 * Los textos fijos de hoy NO se copian: los títulos y las leyendas se IMPORTAN
 * de `boleta-puro.ts` y `registro-parciales-puro.ts`, y los bloques de texto
 * usan `{campo}`: cuando la vista trae sus datos (`BoletaArmada`,
 * `RegistroArmado`…), `interpolar` produce exactamente lo que se ve hoy. Sin
 * ninguna fila en `plantillas_vista`, cada vista se ve igual que hoy.
 *
 * Los bloques con datos oficiales son los OBLIGATORIOS de la decisión 3: se
 * pueden mover, redimensionar y re-estilar, pero no borrar.
 */

import {
  LEYENDA_BOLETA,
  TITULO_BOLETA,
} from "../administracion/boleta-puro.ts";
import {
  LEYENDA_REGISTRO,
  TITULO_REGISTRO,
} from "../administracion/registro-parciales-puro.ts";
import type {
  Bloque,
  Caja,
  EstiloBloque,
  PlantillaVista,
  Vista,
} from "./plantilla-vista-puro.ts";

/* ── Ayudas para escribir las plantillas ────────────────────────────────── */

/** Un bloque de HOJA: caja obligatoria, sin columnas. */
function bloqueHoja(
  id: string,
  tipo: Bloque["tipo"],
  caja: Caja,
  estilo: EstiloBloque,
  opciones: Record<string, unknown>,
): Bloque {
  return { id, tipo, caja, estilo, opciones };
}

/** Un bloque de PANEL: columnas obligatorias, sin caja; el orden del arreglo manda. */
function bloquePanel(
  id: string,
  tipo: Bloque["tipo"],
  columnas: 12 | 8 | 6 | 4,
  estilo: EstiloBloque,
  opciones: Record<string, unknown>,
): Bloque {
  return { id, tipo, columnas, estilo, opciones };
}

/* ── La boleta (hoja) ───────────────────────────────────────────────────── */

/**
 * La hoja de hoy: logo SEP arriba a la izquierda, título, plantel y línea del
 * parcial al centro, los datos del alumno entre dos bordes, la tabla de
 * materias y la leyenda. La leyenda es bloque fijo: su texto lo dibuja el
 * renderizador con `LEYENDA_BOLETA` y no se edita (decisión 3).
 */
const BOLETA: PlantillaVista = {
  version: 1,
  vista: "boleta",
  bloques: [
    bloqueHoja("logo-sep", "imagen", { x: 4, y: 4, ancho: 16, alto: 8 }, {}, {
      archivo: "SEPLogo.png",
      ajuste: "contener",
    }),
    bloqueHoja("titulo-boleta", "texto", { x: 20, y: 4, ancho: 76, alto: 7 }, {
      tamano: "2xl",
      peso: "extrabold",
      alineacion: "centro",
    }, { texto: "{titulo}" }),
    bloqueHoja("institucion", "texto", { x: 20, y: 11, ancho: 76, alto: 6 }, {
      tamano: "md",
      peso: "bold",
      alineacion: "centro",
    }, { texto: "{institucion}" }),
    bloqueHoja("cct", "texto", { x: 20, y: 17, ancho: 76, alto: 5 }, {
      tamano: "sm",
      alineacion: "centro",
    }, { texto: "C.C.T. {cct}" }),
    bloqueHoja("parcial", "texto", { x: 20, y: 22, ancho: 76, alto: 7 }, {
      tamano: "md",
      peso: "bold",
      alineacion: "centro",
    }, { texto: "{parcial} · {duracion}" }),
    bloqueHoja("datos-alumno", "datos_alumno", { x: 4, y: 31, ancho: 92, alto: 12 }, {
      tamano: "md",
    }, {
      campos: ["nombre", "numeroControl", "curp", "gradoGrupo", "carrera"],
      rotulos: {
        nombre: "Nombre",
        numeroControl: "No. de control",
        curp: "CURP",
        gradoGrupo: "Grado y grupo",
        carrera: "Carrera",
      },
      columnas: 2,
    }),
    bloqueHoja("tabla-materias", "tabla_materias", { x: 14, y: 46, ancho: 72, alto: 40 }, {
      tamano: "md",
    }, {
      rotuloMateria: "Materia",
      rotuloCalificacion: "Calificación",
      mostrarPromedio: true,
      rotuloPromedio: "Promedio general",
      mostrarAsistencia: true,
      rotuloAsistencia: "Asistencia del parcial",
      textoSinMaterias: "El grupo no tiene materias activas.",
    }),
    bloqueHoja("leyenda", "leyenda", { x: 4, y: 89, ancho: 92, alto: 6 }, {
      tamano: "sm",
      italica: true,
      alineacion: "centro",
    }, {}),
  ],
};

/* ── El registro por parcial (hoja) ─────────────────────────────────────── */

/** La hoja del registro: mismo encabezado, tabla con una columna por parcial,
 *  la socioemocional aparte (con «(no promedia)») y la leyenda. */
const REGISTRO: PlantillaVista = {
  version: 1,
  vista: "registro",
  bloques: [
    bloqueHoja("logo-sep", "imagen", { x: 4, y: 4, ancho: 16, alto: 8 }, {}, {
      archivo: "SEPLogo.png",
      ajuste: "contener",
    }),
    bloqueHoja("titulo-registro", "texto", { x: 20, y: 4, ancho: 76, alto: 7 }, {
      tamano: "2xl",
      peso: "extrabold",
      alineacion: "centro",
    }, { texto: "{titulo}" }),
    bloqueHoja("institucion", "texto", { x: 20, y: 11, ancho: 76, alto: 6 }, {
      tamano: "md",
      peso: "bold",
      alineacion: "centro",
    }, { texto: "{institucion}" }),
    bloqueHoja("cct", "texto", { x: 20, y: 17, ancho: 76, alto: 5 }, {
      tamano: "sm",
      alineacion: "centro",
    }, { texto: "C.C.T. {cct}" }),
    bloqueHoja("linea", "texto", { x: 20, y: 22, ancho: 76, alto: 7 }, {
      tamano: "md",
      peso: "bold",
      alineacion: "centro",
    }, { texto: "{linea}" }),
    bloqueHoja("datos-alumno", "datos_alumno", { x: 4, y: 31, ancho: 92, alto: 12 }, {
      tamano: "md",
    }, {
      campos: ["nombre", "numeroControl", "curp", "gradoGrupo", "carrera"],
      rotulos: {
        nombre: "Nombre",
        numeroControl: "No. de control",
        curp: "CURP",
        gradoGrupo: "Grado y grupo",
        carrera: "Carrera",
      },
      columnas: 2,
    }),
    bloqueHoja("tabla-registro", "tabla_registro", { x: 7, y: 46, ancho: 86, alto: 32 }, {
      tamano: "md",
    }, {
      rotuloMateria: "Materia",
      rotuloPromedio: "Promedio",
      mostrarPromedioGeneral: true,
      rotuloPromedioGeneral: "Promedio general",
      textoSinNotas: "Todavía no hay calificaciones cargadas.",
    }),
    bloqueHoja("tabla-socioemocional", "tabla_socioemocional", { x: 7, y: 80, ancho: 86, alto: 7 }, {
      tamano: "sm",
    }, { mostrarMarca: true }),
    bloqueHoja("leyenda", "leyenda", { x: 4, y: 89, ancho: 92, alto: 6 }, {
      tamano: "sm",
      italica: true,
      alineacion: "centro",
    }, {}),
  ],
};

/* ── Calificaciones (panel) ─────────────────────────────────────────────── */

/** El detalle de la materia: el nombre arriba, Actividades y Evaluaciones lado
 *  a lado, el Resultado con el Promedio calculado, y el aviso cuando no hay
 *  notas. La lista de materias de la izquierda es navegación y NO es bloque. */
const CALIFICACIONES: PlantillaVista = {
  version: 1,
  vista: "calificaciones",
  bloques: [
    bloquePanel("materia-titulo", "texto", 12, {
      tamano: "md",
      peso: "extrabold",
      alineacion: "centro",
      mayusculas: true,
    }, { texto: "{materia}" }),
    bloquePanel("actividades", "actividades", 6, {}, {
      titulo: "Actividades",
      presentacion: "tarjetas",
    }),
    bloquePanel("evaluaciones", "evaluaciones", 6, {}, {
      titulo: "Evaluaciones",
      presentacion: "tarjetas",
    }),
    bloquePanel("resultado", "resultado", 6, {}, {
      titulo: "Resultado",
      presentacion: "tarjetas",
      mostrarPromedio: true,
      mostrarFinal: true,
    }),
    bloquePanel("promedio-calculado", "promedio_calculado", 6, {}, {
      titulo: "Promedio calculado",
    }),
    bloquePanel("aviso-sin-notas", "aviso_sin_notas", 12, {}, {
      texto: "Tu profesor aún no ha subido calificaciones de esta materia.",
    }),
  ],
};

/* ── Asistencia (panel) ─────────────────────────────────────────────────── */

/** El calendario: resumen con porcentaje, desglose por parcial, la leyenda de
 *  los colores (sus rótulos son los de hoy y viven en el renderizador), el
 *  calendario mensual y el detalle del día (ahí viven justificar y anular). */
const ASISTENCIA: PlantillaVista = {
  version: 1,
  vista: "asistencia",
  bloques: [
    bloquePanel("resumen", "resumen", 12, {}, { mostrarConteos: true }),
    bloquePanel("desglose-parciales", "desglose_parciales", 12, {}, {
      titulo: "Por parcial",
    }),
    bloquePanel("leyenda-colores", "leyenda_colores", 12, {}, {}),
    bloquePanel("calendario", "calendario_mensual", 12, {}, {}),
    bloquePanel("detalle-dia", "detalle_dia", 12, {}, {}),
  ],
};

/** Las cuatro predeterminadas, por vista. NUNCA se mutan: quien las edita parte
 *  de una copia (`partirDe` del I/O). */
export const PLANTILLAS_PREDETERMINADAS: Record<Vista, PlantillaVista> = {
  boleta: BOLETA,
  registro: REGISTRO,
  calificaciones: CALIFICACIONES,
  asistencia: ASISTENCIA,
};

/* ── Datos de ejemplo (decisión 15) ─────────────────────────────────────── */

/** Una materia de ejemplo y sus notas, de 6 a 10 (datos claramente falsos). */
const MATERIAS_EJEMPLO = [
  "Matemáticas I",
  "Taller de Lectura I",
  "Química I",
  "Inglés II",
  "Informática I",
  "Módulo Recursos Humanos I",
  "Derecho I",
  "Educación Física I",
] as const;

/** Las notas de ejemplo, de 6 a 10, la misma cantidad que las materias. */
const NOTAS_EJEMPLO = [6, 7, 8, 9, 10, 9, 8, 7] as const;

/**
 * El mapa de `{campo}` que la pieza del profesor le pasa al editor cuando no
 * hay alumno real. La forma es la MISMA que traen las respuestas de las vistas
 * (`BoletaArmada`, `RegistroArmado`, `VistaCalificacionesAlumno` y la de
 * asistencia): con `datosDeCampos(vista, datos)` produce los campos, y el
 * renderizador lee las listas (filas, actividades, días) de aquí.
 */
export type DatosEjemplo = Record<Vista, Record<string, unknown>>;

/** El mes de asistencia de ejemplo: marzo de 2026, con los cinco colores. */
const DIAS_EJEMPLO = [
  { fecha: "2026-03-02", diaSemana: "lunes", tipo: "clase", estado: "asistio", clasesEsperadas: 3, clasesAsistidas: 3, color: "verde" },
  { fecha: "2026-03-03", diaSemana: "martes", tipo: "clase", estado: "asistio", clasesEsperadas: 3, clasesAsistidas: 3, color: "verde" },
  { fecha: "2026-03-04", diaSemana: "miercoles", tipo: "clase", estado: "falta", clasesEsperadas: 3, clasesAsistidas: 2, color: "naranja" },
  { fecha: "2026-03-05", diaSemana: "jueves", tipo: "clase", estado: "asistio", clasesEsperadas: 3, clasesAsistidas: 3, color: "verde" },
  { fecha: "2026-03-06", diaSemana: "viernes", tipo: "clase", estado: "falta", clasesEsperadas: 3, clasesAsistidas: 1, color: "rojo" },
  { fecha: "2026-03-09", diaSemana: "lunes", tipo: "clase", estado: "pendiente", clasesEsperadas: 3, clasesAsistidas: null, color: "pendiente" },
  { fecha: "2026-03-10", diaSemana: "martes", tipo: "clase", estado: "asistio", clasesEsperadas: 3, clasesAsistidas: 3, color: "verde" },
  { fecha: "2026-03-11", diaSemana: "miercoles", tipo: "clase", estado: "asistio", clasesEsperadas: 3, clasesAsistidas: 3, color: "verde" },
  { fecha: "2026-03-12", diaSemana: "jueves", tipo: "clase", estado: "falta", clasesEsperadas: 3, clasesAsistidas: 2, color: "naranja" },
  { fecha: "2026-03-13", diaSemana: "viernes", tipo: "clase", estado: "sin_clase", clasesEsperadas: 0, clasesAsistidas: null, color: "sin_clase" },
  { fecha: "2026-03-16", diaSemana: "lunes", tipo: "clase", estado: "asistio", clasesEsperadas: 3, clasesAsistidas: 3, color: "verde" },
  { fecha: "2026-03-17", diaSemana: "martes", tipo: "clase", estado: "asistio", clasesEsperadas: 3, clasesAsistidas: 3, color: "verde" },
  { fecha: "2026-03-18", diaSemana: "miercoles", tipo: "clase", estado: "asistio", clasesEsperadas: 3, clasesAsistidas: 3, color: "verde" },
  { fecha: "2026-03-19", diaSemana: "jueves", tipo: "clase", estado: "pendiente", clasesEsperadas: 3, clasesAsistidas: null, color: "pendiente" },
  { fecha: "2026-03-20", diaSemana: "viernes", tipo: "clase", estado: "falta", clasesEsperadas: 3, clasesAsistidas: 0, color: "rojo" },
  { fecha: "2026-03-23", diaSemana: "lunes", tipo: "clase", estado: "asistio", clasesEsperadas: 3, clasesAsistidas: 3, color: "verde" },
  { fecha: "2026-03-24", diaSemana: "martes", tipo: "clase", estado: "asistio", clasesEsperadas: 3, clasesAsistidas: 3, color: "verde" },
  { fecha: "2026-03-25", diaSemana: "miercoles", tipo: "clase", estado: "asistio", clasesEsperadas: 3, clasesAsistidas: 3, color: "verde" },
  { fecha: "2026-03-26", diaSemana: "jueves", tipo: "clase", estado: "asistio", clasesEsperadas: 3, clasesAsistidas: 3, color: "verde" },
  { fecha: "2026-03-27", diaSemana: "viernes", tipo: "clase", estado: "sin_clase", clasesEsperadas: 0, clasesAsistidas: null, color: "sin_clase" },
  { fecha: "2026-03-30", diaSemana: "lunes", tipo: "clase", estado: "asistio", clasesEsperadas: 3, clasesAsistidas: 3, color: "verde" },
  { fecha: "2026-03-31", diaSemana: "martes", tipo: "clase", estado: "asistio", clasesEsperadas: 3, clasesAsistidas: 3, color: "verde" },
] as const;

/** Un día verde con desglose de materias, para que el detalle del día se vea
 *  con las dos caras que tiene (con materias y sin ellas). */
const MATERIAS_DIA_EJEMPLO = [
  {
    grupoMateriaId: "00000000-0000-0000-0000-000000000001",
    nombre: "Matemáticas I",
    clases: 1,
    asistidas: 1,
    estado: "completa",
    tipo: "materia",
    profesorId: null,
    clasesJustificadas: 0,
  },
  {
    grupoMateriaId: "00000000-0000-0000-0000-000000000002",
    nombre: "Química I",
    clases: 2,
    asistidas: 2,
    estado: "completa",
    tipo: "materia",
    profesorId: null,
    clasesJustificadas: 0,
  },
] as const;

export const DATOS_EJEMPLO: DatosEjemplo = {
  boleta: {
    titulo: TITULO_BOLETA,
    institucion: "CETAC PLANTEL DE EJEMPLO",
    cct: "26ECM0000X",
    parcial: "Parcial 1 (ejemplo)",
    duracion: "del 5 de octubre al 8 de noviembre de 2026",
    nombre: "ALUMNO DE EJEMPLO",
    numeroControl: "0000000",
    curp: "CURP DE EJEMPLO",
    gradoGrupo: "3RO A",
    carrera: "RH",
    promedioGeneral: "8",
    asistencia: "92%",
    leyenda: LEYENDA_BOLETA,
    filas: MATERIAS_EJEMPLO.map((materia, i) => ({
      materia,
      calificacion: String(NOTAS_EJEMPLO[i]),
      estado: "calificada",
    })),
  },
  registro: {
    titulo: TITULO_REGISTRO,
    institucion: "CETAC PLANTEL DE EJEMPLO",
    cct: "26ECM0000X",
    linea: "Parcial 1 · 3RO A · RH (ejemplo)",
    nombre: "ALUMNO DE EJEMPLO",
    numeroControl: "0000000",
    curp: "CURP DE EJEMPLO",
    gradoGrupo: "3RO A",
    carrera: "RH",
    promedioGeneral: "8",
    leyenda: LEYENDA_REGISTRO,
    columnas: ["PARCIAL 1", "PARCIAL 2", "PARCIAL 3"],
    filas: MATERIAS_EJEMPLO.filter((_, i) => i !== 5).map((materia, i) => {
      const a = NOTAS_EJEMPLO[i];
      const b = NOTAS_EJEMPLO[(i + 1) % NOTAS_EJEMPLO.length];
      const c = NOTAS_EJEMPLO[(i + 2) % NOTAS_EJEMPLO.length];
      return {
        materia,
        celdas: [String(a), String(b), String(c)],
        promedio: String(Math.round((a + b + c) / 3)),
      };
    }),
    socioemocional: [{ materia: "Educación Socioemocional", celdas: ["AC", "AC", "NA"] }],
    vacio: false,
  },
  calificaciones: {
    materia: "Materia de ejemplo",
    grado: "3RO",
    grupo: "A",
    promedio: 8,
    final: null,
    promedioActividades: 8.3,
    actividades: [
      { clave: "Tarea 1 (ejemplo)", valor: 10 },
      { clave: "Tarea 2 (ejemplo)", valor: 8 },
      { clave: "Exposición (ejemplo)", valor: 7 },
      { clave: "Proyecto (ejemplo)", valor: 8 },
    ],
    parciales: [
      { clave: "Parcial 1 (ejemplo)", valor: 7 },
      { clave: "Parcial 2 (ejemplo)", valor: 9 },
    ],
  },
  asistencia: {
    nombreAlumno: "ALUMNO DE EJEMPLO",
    porcentaje: 78,
    asistencias: 14,
    faltas: 4,
    pendientes: 2,
    cicloNombre: "CICLO 2026-2027 (EJEMPLO)",
    grado: "3RO",
    grupo: "A",
    carrera: "RH",
    dias: DIAS_EJEMPLO.map((d, i) =>
      i === 0 ? { ...d, materias: MATERIAS_DIA_EJEMPLO } : { ...d, materias: [] },
    ),
    resumenPorParcial: [
      {
        parcial: {
          id: "00000000-0000-0000-0000-000000000001",
          numero: 1,
          nombre: "Parcial 1 (ejemplo)",
          fecha_inicio: "2026-03-02",
          fecha_fin: "2026-03-31",
        },
        asistencias: 14,
        faltas: 4,
        pendientes: 2,
        sinClase: 2,
        porcentaje: 78,
        clasesRegistradas: 60,
        clasesAsistidas: 47,
        diasPorColor: { verde: 14, naranja: 2, rojo: 2, pendiente: 2, sin_clase: 2 },
        porMateria: [],
      },
    ],
    conflictosParcial: [],
    diasSinParcial: [],
  },
};
