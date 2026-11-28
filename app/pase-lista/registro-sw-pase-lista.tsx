"use client";

/**
 * registro-sw-pase-lista.tsx — registra el service worker de la app de pase de
 * lista con scope `/pase-lista` (PROMPT AE, Parte E1). Nada fuera de esta ruta
 * queda bajo el worker.
 *
 * Salida de emergencia: `/pase-lista?sw=off` lo desregistra y borra sus cachés.
 * Sirve para el día que una versión guardada en los celulares se porte mal.
 */
import { useEffect } from "react";
import { empezarAEscucharInstalacion } from "./instalacion-cliente";

export function RegistroSwPaseLista() {
  useEffect(() => {
    // El aviso «se puede instalar» llega una sola vez: se guarda para la guía.
    empezarAEscucharInstalacion();
    if (!("serviceWorker" in navigator)) return;
    const apagar = new URLSearchParams(window.location.search).get("sw") === "off";
    if (apagar) {
      void navigator.serviceWorker.getRegistrations().then((regs) =>
        Promise.all(
          regs.filter((r) => r.scope.includes("/pase-lista")).map((r) => r.unregister()),
        ),
      );
      if ("caches" in window) {
        void caches
          .keys()
          .then((ks) => Promise.all(ks.filter((k) => k.startsWith("pase-lista-")).map((k) => caches.delete(k))));
      }
      return;
    }
    void navigator.serviceWorker.register("/sw-pase-lista.js", { scope: "/pase-lista" }).catch(() => {
      // Sin worker la app funciona igual con red; solo pierde el arranque sin red.
    });
  }, []);
  return null;
}
