/**
 * escribir-xlsx.ts — PROMPT AH (2026-12-15). Rellena una plantilla .xlsx con el
 * roster del grupo (decisión 9) y devuelve el archivo. SOLO servidor: junto con
 * `leer-xlsx.ts`, lo único que importa `exceljs`.
 *
 * Dónde va cada valor lo decide `rellenarRoster` (puro). Aquí solo se escribe:
 * títulos, logos, colores, columnas extra y fórmulas de la plantilla quedan como
 * estaban. Si ExcelJS no puede abrir el paquete completo (libros que no hizo
 * Excel), se abre sin dibujos ni comentarios y se AVISA que esos no se conservan.
 */
import "server-only";
import ExcelJS from "exceljs";
import { rellenarRoster, type HojaLeida } from "./hoja-excel-puro.ts";
import { leerLibroXlsx, NODOS_IGNORADOS, paqueteParaLeer } from "./leer-xlsx.ts";

export type PlantillaRellena =
  | { ok: true; bytes: Uint8Array; avisos: string[] }
  | { ok: false; error: string };

export type DatosRelleno = {
  alumnos: readonly { curp: string; nombre: string }[];
  asistencia?: Parameters<typeof rellenarRoster>[2];
};

/** La hoja de la plantilla que lleva `CURP` (la primera, si hay varias). */
function hojaConCurp(hojas: readonly HojaLeida[]): HojaLeida | null {
  return hojas.find((h) => h.celdas.some((f) => f.some((c) => /^\s*CURP\s*$/i.test(c?.texto ?? "")))) ?? null;
}

export async function rellenarPlantillaXlsx(plantilla: Uint8Array, datos: DatosRelleno): Promise<PlantillaRellena> {
  const leido = await leerLibroXlsx(plantilla);
  if (!leido.ok) return leido;
  const hoja = hojaConCurp(leido.hojas);
  if (!hoja) return { ok: false, error: "La plantilla no tiene ninguna hoja con una columna CURP." };
  const relleno = rellenarRoster(hoja, datos.alumnos, datos.asistencia);
  if (!relleno.ok) return relleno;

  const avisos: string[] = relleno.aviso ? [relleno.aviso] : [];
  const libro = new ExcelJS.Workbook();
  const copia = plantilla.buffer.slice(plantilla.byteOffset, plantilla.byteOffset + plantilla.byteLength) as ArrayBuffer;
  try {
    await libro.xlsx.load(copia);
  } catch {
    try {
      await libro.xlsx.load(await paqueteParaLeer(plantilla), { ignoreNodes: NODOS_IGNORADOS } as never);
      avisos.push("Las imágenes y los comentarios de la plantilla no se pudieron conservar.");
    } catch {
      return { ok: false, error: "No se pudo abrir la plantilla para rellenarla." };
    }
  }
  const destino = libro.getWorksheet(hoja.nombre);
  if (!destino) return { ok: false, error: "No se encontró la hoja de la plantilla." };
  for (const e of relleno.escrituras) {
    destino.getCell(e.fila + 1, e.columna + 1).value = e.valor;
  }
  const salida = await libro.xlsx.writeBuffer();
  return { ok: true, bytes: new Uint8Array(salida as ArrayBuffer), avisos };
}
