import type { Metadata, Viewport } from "next";
import { RegistroSwPaseLista } from "./registro-sw-pase-lista";

/**
 * Layout de la app instalable de pase de lista (PROMPT AE, Parte E1).
 *
 * Lo único propio de esta ruta: su manifest (scope `/pase-lista`, así que
 * instalarla NO instala el portal entero), los metadatos para «Agregar a
 * inicio» de iPhone y el registro del service worker acotado a esta ruta.
 */
export const metadata: Metadata = {
  title: "Pase de lista · CETAC 23",
  description: "Pasa lista escaneando el QR de las credenciales, con o sin internet.",
  manifest: "/pase-lista.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Pase de lista",
    statusBarStyle: "black-translucent",
  },
  icons: {
    apple: "/pase-lista-app/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#1b8fd6",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function PaseListaLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <RegistroSwPaseLista />
      {children}
    </>
  );
}
