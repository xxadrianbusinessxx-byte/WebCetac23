/**
 * editor-plantilla-puro.ts — MÓDULO PURO. El reductor del editor visual
 * (PROMPT AG, decisión 10): TODO lo que el editor decide sin base de datos y
 * sin React.
 *
 * El estado es una COPIA editable de una plantilla más la memoria de deshacer:
 *   · `plantilla`: lo que se ve en el lienzo ahora.
 *   · `base`: lo que había al cargar (o al guardar); `hayCambios` la compara.
 *   · `historial` / `futuro`: 50 pasos como máximo; el 51 descarta el más viejo.
 *   · `aviso`: el por qué se rechazó la última acción (p. ej. borrar un
 *     obligatorio); el editor lo muestra y ninguna acción lo pisará en silencio.
 *
 * Las acciones `mover` y `redimensionar` las manda el lienzo UNA VEZ, al soltar
 * (pointerup): el reductor guarda un paso, no el rastro del ratón. El reductor
 * NO valida la plantilla completa (eso lo hace `validarPlantilla` al guardar):
 * solo las reglas estructurales que un gesto puede romper —rejilla, bordes,
 * obligatorios, límite de bloques—.
 */
import {
  BLOQUES_DE_VISTA,
  CAPA_MAXIMA,
  MAX_BLOQUES,
  MIN_CAJA,
  OBLIGATORIOS,
  razonDeObligatorio,
  type Bloque,
  type Caja,
  type EstiloBloque,
  type PlantillaVista,
  type TipoBloque,
} from "./plantilla-vista-puro.ts";

/** Máximo de pasos de deshacer (decisión 10). */
export const MAX_PASOS = 50;

export type EstadoEditor = {
  plantilla: PlantillaVista;
  /** Contra qué se compara `hayCambios`: la cargada, o la guardada por última vez. */
  base: PlantillaVista;
  seleccion: string | null;
  historial: PlantillaVista[];
  futuro: PlantillaVista[];
  aviso: string | null;
};

export type AccionEditor =
  | { tipo: "cargar"; plantilla: PlantillaVista }
  /** El servidor aceptó el borrador: la base pasa a ser esta plantilla y
   *  «Cambios sin guardar» se apaga SIN perder el historial de deshacer. */
  | { tipo: "guardado"; plantilla: PlantillaVista }
  | { tipo: "seleccionar"; id: string | null }
  /** Solo hoja: la esquina superior izquierda nueva, ya en porcentaje. */
  | { tipo: "mover"; id: string; x: number; y: number }
  /** Solo hoja: la caja completa nueva. El reductor la encaja en la rejilla de
   *  1 %, respeta el mínimo de 2 % y la recorta al borde. */
  | { tipo: "redimensionar"; id: string; caja: Caja }
  /** Solo panel: mover el bloque a otro lugar del orden (0..bloques.length-1). */
  | { tipo: "reordenar"; id: string; indice: number }
  | { tipo: "cambiarColumnas"; id: string; columnas: 12 | 8 | 6 | 4 }
  | { tipo: "anadir"; bloque: Bloque }
  | { tipo: "duplicar"; id: string }
  | { tipo: "quitar"; id: string }
  | { tipo: "editarEstilo"; id: string; estilo: EstiloBloque }
  | { tipo: "editarOpciones"; id: string; opciones: Record<string, unknown> }
  | { tipo: "traerAlFrente"; id: string }
  | { tipo: "enviarAtras"; id: string }
  | { tipo: "deshacer" }
  | { tipo: "rehacer" };

/** Copia profunda barata y determinista: plantillas y bloques son JSON puro. */
function copiar<T>(valor: T): T {
  return JSON.parse(JSON.stringify(valor)) as T;
}

/** ¿Cambia algo con la base? Un paso de deshacer que regresa a la base ya no es cambio. */
export function hayCambios(estado: EstadoEditor): boolean {
  return JSON.stringify(estado.plantilla) !== JSON.stringify(estado.base);
}

const INDICE_DE = (estado: EstadoEditor, id: string): number =>
  estado.plantilla.bloques.findIndex((b) => b.id === id);

/** Registra el paso y limpia el futuro: cualquier cambio manda a rehacer a cero. */
function conPaso(estado: EstadoEditor, plantilla: PlantillaVista, aviso: string | null): EstadoEditor {
  const historial = [...estado.historial, copiar(estado.plantilla)];
  if (historial.length > MAX_PASOS) historial.shift(); // el paso 51 descarta el más viejo
  return { ...estado, plantilla, historial, futuro: [], aviso };
}

/** Encaja un número en la rejilla de 1 % y lo deja dentro del rango. */
const enRejilla = (v: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, Math.round(v)));

/** La caja nueva, ya en rejilla, con mínimo 2 % y recortada al borde de la hoja. */
function cajaAjustada(caja: Caja): Caja {
  const x = enRejilla(caja.x, 0, 100 - MIN_CAJA);
  const y = enRejilla(caja.y, 0, 100 - MIN_CAJA);
  return {
    x,
    y,
    ancho: enRejilla(caja.ancho, MIN_CAJA, 100 - x),
    alto: enRejilla(caja.alto, MIN_CAJA, 100 - y),
  };
}

/** Id nuevo para la copia: `tipo-N` con el primer N libre. Cabe en 24 caracteres
 *  porque ningún tipo pasa de 20. */
function idDeDuplicado(plantilla: PlantillaVista, tipo: TipoBloque): string {
  const usados = new Set(plantilla.bloques.map((b) => b.id));
  for (let n = 1; n <= 9; n++) {
    const candidato = `${tipo}-${n}`;
    if (!usados.has(candidato)) return candidato;
  }
  return `${tipo}-x`; // inalcanzable con el límite de 40 bloques
}

/** El reductor. Nunca muta el estado que recibe. */
export function reducirEditor(estado: EstadoEditor, accion: AccionEditor): EstadoEditor {
  switch (accion.tipo) {
    case "cargar":
      return {
        plantilla: copiar(accion.plantilla),
        base: copiar(accion.plantilla),
        seleccion: null,
        historial: [],
        futuro: [],
        aviso: null,
      };

    case "guardado":
      // Sin paso de historial: guardar no es un cambio que se pueda deshacer.
      return { ...estado, base: copiar(accion.plantilla), aviso: null };

    case "seleccionar":
      return { ...estado, seleccion: accion.id };

    case "mover": {
      const i = INDICE_DE(estado, accion.id);
      const bloque = estado.plantilla.bloques[i];
      if (!bloque || !bloque.caja) {
        return { ...estado, aviso: "Ese bloque no se mueve libre: el panel lo acomoda por filas." };
      }
      const caja = cajaAjustada({ ...bloque.caja, x: accion.x, y: accion.y });
      const plantilla = copiar(estado.plantilla);
      plantilla.bloques[i]!.caja = caja;
      return conPaso(estado, plantilla, null);
    }

    case "redimensionar": {
      const i = INDICE_DE(estado, accion.id);
      const bloque = estado.plantilla.bloques[i];
      if (!bloque || !bloque.caja) {
        return { ...estado, aviso: "Ese bloque no se redimensiona: el panel lo acomoda por filas." };
      }
      const plantilla = copiar(estado.plantilla);
      plantilla.bloques[i]!.caja = cajaAjustada(accion.caja);
      return conPaso(estado, plantilla, null);
    }

    case "reordenar": {
      const i = INDICE_DE(estado, accion.id);
      if (i < 0) return { ...estado, aviso: "El bloque ya no está en la plantilla." };
      const plantilla = copiar(estado.plantilla);
      const [bloque] = plantilla.bloques.splice(i, 1);
      plantilla.bloques.splice(Math.max(0, Math.min(accion.indice, plantilla.bloques.length)), 0, bloque!);
      return conPaso(estado, plantilla, null);
    }

    case "cambiarColumnas": {
      const i = INDICE_DE(estado, accion.id);
      const bloque = estado.plantilla.bloques[i];
      if (!bloque || bloque.columnas === undefined) {
        return { ...estado, aviso: "El ancho se elige en el panel, no en la hoja." };
      }
      const plantilla = copiar(estado.plantilla);
      plantilla.bloques[i]!.columnas = accion.columnas;
      return conPaso(estado, plantilla, null);
    }

    case "anadir": {
      const nuevo = accion.bloque;
      if (estado.plantilla.bloques.some((b) => b.id === nuevo.id)) {
        return { ...estado, aviso: `El id «${nuevo.id}» ya está en la plantilla.` };
      }
      if (estado.plantilla.bloques.length >= MAX_BLOQUES) {
        return { ...estado, aviso: `La plantilla pasa de ${MAX_BLOQUES} bloques.` };
      }
      if (!(BLOQUES_DE_VISTA[estado.plantilla.vista] as readonly string[]).includes(nuevo.tipo)) {
        return { ...estado, aviso: `El bloque «${nuevo.tipo}» no existe en la vista ${estado.plantilla.vista}.` };
      }
      const plantilla = copiar(estado.plantilla);
      plantilla.bloques.push(copiar({ ...nuevo }));
      return { ...conPaso(estado, plantilla, null), seleccion: nuevo.id };
    }

    case "duplicar": {
      const original = estado.plantilla.bloques.find((b) => b.id === accion.id);
      if (!original) return { ...estado, aviso: "El bloque ya no está en la plantilla." };
      if (estado.plantilla.bloques.length >= MAX_BLOQUES) {
        return { ...estado, aviso: `La plantilla pasa de ${MAX_BLOQUES} bloques.` };
      }
      const copia: Bloque = {
        ...copiar(original),
        id: idDeDuplicado(estado.plantilla, original.tipo),
      };
      const i = INDICE_DE(estado, accion.id);
      const plantilla = copiar(estado.plantilla);
      plantilla.bloques.splice(i + 1, 0, copia);
      return { ...conPaso(estado, plantilla, null), seleccion: copia.id };
    }

    case "quitar": {
      const bloque = estado.plantilla.bloques.find((b) => b.id === accion.id);
      if (!bloque) return { ...estado, aviso: "El bloque ya no está en la plantilla." };
      if ((OBLIGATORIOS[estado.plantilla.vista] as readonly string[]).includes(bloque.tipo)) {
        return { ...estado, aviso: razonDeObligatorio(estado.plantilla.vista, bloque.tipo) };
      }
      const plantilla = copiar(estado.plantilla);
      plantilla.bloques = plantilla.bloques.filter((b) => b.id !== accion.id);
      const siguiente = conPaso(estado, plantilla, null);
      return { ...siguiente, seleccion: estado.seleccion === accion.id ? null : estado.seleccion };
    }

    case "editarEstilo": {
      const i = INDICE_DE(estado, accion.id);
      if (i < 0) return { ...estado, aviso: "El bloque ya no está en la plantilla." };
      const plantilla = copiar(estado.plantilla);
      plantilla.bloques[i]!.estilo = { ...accion.estilo };
      return conPaso(estado, plantilla, null);
    }

    case "editarOpciones": {
      const i = INDICE_DE(estado, accion.id);
      if (i < 0) return { ...estado, aviso: "El bloque ya no está en la plantilla." };
      const plantilla = copiar(estado.plantilla);
      plantilla.bloques[i]!.opciones = { ...accion.opciones };
      return conPaso(estado, plantilla, null);
    }

    case "traerAlFrente": {
      const i = INDICE_DE(estado, accion.id);
      const bloque = estado.plantilla.bloques[i];
      if (!bloque || !bloque.caja) {
        return { ...estado, aviso: "Las capas solo existen en la hoja." };
      }
      const maxima = Math.max(...estado.plantilla.bloques.map((b) => b.capa ?? 0));
      if ((bloque.capa ?? 0) >= maxima && (bloque.capa ?? 0) >= CAPA_MAXIMA) {
        return { ...estado, aviso: `Ya está al frente (capa ${CAPA_MAXIMA}).` };
      }
      const plantilla = copiar(estado.plantilla);
      plantilla.bloques[i]!.capa = Math.min(CAPA_MAXIMA, maxima + 1);
      return conPaso(estado, plantilla, null);
    }

    case "enviarAtras": {
      const i = INDICE_DE(estado, accion.id);
      const bloque = estado.plantilla.bloques[i];
      if (!bloque || !bloque.caja) {
        return { ...estado, aviso: "Las capas solo existen en la hoja." };
      }
      if ((bloque.capa ?? 0) === 0) {
        return { ...estado, aviso: "Ya está al fondo (capa 0)." };
      }
      const minima = Math.min(...estado.plantilla.bloques.map((b) => b.capa ?? 0));
      const plantilla = copiar(estado.plantilla);
      plantilla.bloques[i]!.capa = Math.max(0, minima - 1);
      return conPaso(estado, plantilla, null);
    }

    case "deshacer": {
      if (estado.historial.length === 0) return { ...estado, aviso: "No hay nada que deshacer." };
      const historial = [...estado.historial];
      const plantilla = historial.pop()!;
      return {
        ...estado,
        plantilla,
        historial,
        futuro: [copiar(estado.plantilla), ...estado.futuro],
        aviso: null,
      };
    }

    case "rehacer": {
      if (estado.futuro.length === 0) return { ...estado, aviso: "No hay nada que rehacer." };
      const [plantilla, ...futuro] = estado.futuro;
      return {
        ...estado,
        plantilla: copiar(plantilla!),
        historial: [...estado.historial, copiar(estado.plantilla)],
        futuro,
        aviso: null,
      };
    }
  }
}

/** El estado inicial, antes de `cargar`: una plantilla vacía de la vista dada. */
export function editorVacio(vista: EstadoEditor["plantilla"]["vista"]): EstadoEditor {
  return {
    plantilla: { version: 1, vista, bloques: [] },
    base: { version: 1, vista, bloques: [] },
    seleccion: null,
    historial: [],
    futuro: [],
    aviso: null,
  };
}
