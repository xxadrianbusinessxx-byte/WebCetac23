import "server-only";
import * as XLSX from "xlsx";

/**
 * Convierte una matriz de filas en un libro .xlsx y devuelve su contenido
 * binario en base64 (para descargarlo desde el cliente).
 *
 * ESTÁNDAR DE ENTREGABLES: todos los archivos generados por la plataforma
 * (plantillas de asistencias/materia, credenciales, reportes) se exportan como
 * .xlsx, NUNCA como .csv, porque el CSV corrompe o exporta mal datos como
 * nombres con acentos/ñ, CURP, fechas y celdas numéricas.
 *
 * @param filas Matriz de celdas (strings o números).
 * @param nombreHoja Nombre de la primera (única) hoja del libro.
 * @param anchosColumnas Anchos opcionales (wch) por columna.
 * @returns Contenido binario del .xlsx en base64.
 */
export function matrizAXlsxBase64(
  filas: (string | number)[][],
  nombreHoja: string,
  anchosColumnas?: number[],
): string {
  return hojasAXlsxBase64([{ nombre: nombreHoja, filas, anchos: anchosColumnas }]);
}

/**
 * Lo mismo con VARIAS hojas, en el orden dado (2026-11-30: la plantilla del
 * seguimiento médico «una hoja por grupo»). Los nombres deben venir ya válidos
 * para Excel y sin repetirse (`nombreHojaExcel`): aquí no se corrigen.
 */
export function hojasAXlsxBase64(
  hojas: readonly { nombre: string; filas: (string | number)[][]; anchos?: number[] }[],
): string {
  const libro = XLSX.utils.book_new();
  for (const h of hojas) {
    const hoja = XLSX.utils.aoa_to_sheet(
      h.filas.map((fila) => fila.map((celda) => (celda == null ? "" : celda))),
    );
    if (h.anchos && h.anchos.length > 0) {
      hoja["!cols"] = h.anchos.map((wch) => ({ wch }));
    }
    XLSX.utils.book_append_sheet(libro, hoja, h.nombre);
  }
  const buffer = XLSX.write(libro, { type: "buffer", bookType: "xlsx" }) as Buffer;
  return Buffer.from(buffer).toString("base64");
}
