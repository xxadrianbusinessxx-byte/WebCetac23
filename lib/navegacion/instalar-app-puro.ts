/**
 * instalar-app-puro.ts — MÓDULO PURO. Qué guía de instalación le toca a quien
 * abre `/pase-lista/instalar` (2026-11-28).
 *
 * Solo decide con lo que el navegador declara de sí mismo (agente de usuario,
 * puntos táctiles y si ya corre como app instalada). Sin `window`, sin red:
 * la página le pasa esos tres datos y pinta los pasos que salen de aquí.
 *
 * El iPad moderno se presenta como «Macintosh»: lo delata que tenga pantalla
 * táctil, porque ninguna Mac la tiene.
 */

export type Plataforma = "instalada" | "ios" | "android" | "escritorio";

export type DatosNavegador = {
  userAgent: string;
  /** `display-mode: standalone` o `navigator.standalone` (iOS). */
  standalone: boolean;
  maxTouchPoints: number;
};

export function plataformaDe(d: DatosNavegador): Plataforma {
  if (d.standalone) return "instalada";
  const ua = d.userAgent || "";
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  if (/Macintosh/i.test(ua) && d.maxTouchPoints > 1) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "escritorio";
}

/** Pasos a mano, por si el navegador no ofrece el botón de instalar. */
export const PASOS_INSTALACION: Readonly<Record<"ios" | "android", readonly string[]>> = {
  ios: [
    "Abre esta página en Safari.",
    "Toca Compartir (el cuadro con la flecha hacia arriba), abajo o arriba de la pantalla.",
    "Elige «Agregar a inicio» y toca «Agregar».",
    "Abre «Pase de lista» desde tu pantalla de inicio y entra con tu cuenta de profesor.",
  ],
  android: [
    "Abre esta página en Chrome.",
    "Toca el menú ⋮ (arriba a la derecha).",
    "Elige «Instalar app» o «Agregar a pantalla principal» y confirma.",
    "Abre «Pase de lista» desde tu pantalla de inicio y entra con tu cuenta de profesor.",
  ],
};

/** La otra guía, para quien quiere instalarla en otro teléfono. */
export function otraPlataforma(p: Plataforma): "ios" | "android" {
  return p === "ios" ? "android" : "ios";
}

export const NOMBRE_PLATAFORMA: Readonly<Record<"ios" | "android", string>> = {
  ios: "iPhone o iPad",
  android: "Android",
};
