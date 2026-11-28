import type { Metadata } from "next";
import { InstalarApp } from "./instalar-app";

/**
 * /pase-lista/instalar — la puerta desde el portal web a la app de pase de
 * lista (2026-11-28): explica cómo instalarla en el teléfono o deja usarla en
 * el navegador.
 *
 * Es pública: solo da instrucciones. Vive DENTRO de `/pase-lista` a propósito:
 * hereda su manifest, así que el botón «Instalar» del navegador instala la app
 * (scope `/pase-lista`) y no el portal entero.
 */
export const metadata: Metadata = {
  title: "Instalar · Pase de lista · CETAC 23",
};

export default function InstalarPaseListaPage() {
  return <InstalarApp />;
}
