/**
 * almacen-local.ts — lo que la app de pase de lista guarda en el celular
 * (IndexedDB), para trabajar sin red (PROMPT AE, decisión 10).
 *
 *   · `paquete` — el paquete del día tal como lo da el servidor (sin CURPs).
 *   · `cola`    — los pases de lista por subir. Cada uno lleva su `loteId`, así
 *                 que reintentar después no duplica nada.
 *   · `escaneo` — el escaneo sin terminar (uno), para retomarlo si la app se
 *                 cierra o se cambia de pestaña a medio pase.
 *
 * Solo lo usa esta ruta; corre solo en el navegador.
 */
import { openDB, type IDBPDatabase } from "idb";
import type { PaqueteDelDia } from "@/lib/escolar/asistencia/pase-lista";
import type { BorradorEscaneo } from "@/lib/escolar/asistencia/sesion-escaneo-puro";

export type EstadoLote = "pendiente" | "conflicto" | "error";

export type LoteLocal = {
  loteId: string;
  grupoMateriaId: string;
  materia: string;
  grupo: string;
  fecha: string;
  bloque: number;
  presentes: string[];
  fueraDeEscuela: string[];
  reemplazar: boolean;
  creadoEn: string;
  estado: EstadoLote;
  mensaje: string | null;
};

const NOMBRE_DB = "cetac-pase-lista";
let db: Promise<IDBPDatabase> | null = null;

function abrir(): Promise<IDBPDatabase> {
  db ??= openDB(NOMBRE_DB, 2, {
    upgrade(base, versionAnterior) {
      if (versionAnterior < 1) {
        base.createObjectStore("paquete");
        base.createObjectStore("cola", { keyPath: "loteId" });
      }
      if (versionAnterior < 2) base.createObjectStore("escaneo");
    },
  });
  return db;
}

export async function guardarPaquete(p: PaqueteDelDia): Promise<void> {
  await (await abrir()).put("paquete", p, "actual");
}

export async function leerPaquete(): Promise<PaqueteDelDia | null> {
  return ((await (await abrir()).get("paquete", "actual")) as PaqueteDelDia | undefined) ?? null;
}

export async function guardarLote(l: LoteLocal): Promise<void> {
  await (await abrir()).put("cola", l);
}

export async function listarCola(): Promise<LoteLocal[]> {
  const todos = (await (await abrir()).getAll("cola")) as LoteLocal[];
  return todos.sort((a, b) => a.creadoEn.localeCompare(b.creadoEn));
}

export async function quitarLote(loteId: string): Promise<void> {
  await (await abrir()).delete("cola", loteId);
}

/** El escaneo sin terminar. Se valida al leerlo (`borradorVigente`): aquí es crudo. */
export async function guardarBorrador(b: BorradorEscaneo): Promise<void> {
  await (await abrir()).put("escaneo", b, "actual");
}

export async function leerBorrador(): Promise<unknown> {
  return (await (await abrir()).get("escaneo", "actual")) ?? null;
}

export async function borrarBorrador(): Promise<void> {
  await (await abrir()).delete("escaneo", "actual");
}
