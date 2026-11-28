/*
 * sw-pase-lista.js — service worker de la app de pase de lista (PROMPT AE, Parte E1).
 *
 * ACOTADO A PROPÓSITO. Se registra SOLO desde /pase-lista con scope "/pase-lista":
 * no controla /perfil, /login ni ninguna otra página del portal. Un worker con
 * scope de más deja el portal entero sirviendo páginas viejas, y eso no se
 * arregla con un revert: el worker vive en el celular de cada usuario.
 *
 * Qué hace:
 *   · Navegación a /pase-lista: RED primero (con 4 s de espera); si no hay red,
 *     la última copia guardada. Así abre sin internet.
 *   · /_next/static/*, el .wasm del lector y los íconos: caché primero (son
 *     archivos con hash o fijos; nunca cambian bajo el mismo nombre).
 *   · NUNCA toca un POST (las Server Actions) ni otra ruta: pasan directo.
 *
 * Salida de emergencia: abrir /pase-lista?sw=off desregistra este worker y
 * borra sus cachés (lo hace la página, ver registro-sw-pase-lista.tsx).
 *
 * Cambiar VERSION invalida todas las cachés anteriores al activarse.
 */
const VERSION = "pase-lista-v1";
const CACHE_PAGINA = `${VERSION}-pagina`;
const CACHE_ESTATICOS = `${VERSION}-estaticos`;
const MAX_ESTATICOS = 250;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_PAGINA)
      .then((c) => c.add(new Request("/pase-lista", { credentials: "same-origin" })))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((nombres) =>
        Promise.all(
          nombres
            .filter((n) => n.startsWith("pase-lista-") && !n.startsWith(VERSION))
            .map((n) => caches.delete(n)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function esEstatico(url) {
  return (
    url.origin === self.location.origin &&
    (url.pathname.startsWith("/_next/static/") ||
      url.pathname.startsWith("/pase-lista-app/") ||
      url.pathname.endsWith(".wasm"))
  );
}

async function recortar(cache) {
  const claves = await cache.keys();
  for (let i = 0; i < claves.length - MAX_ESTATICOS; i++) await cache.delete(claves[i]);
}

async function estaticoCachePrimero(request) {
  const cache = await caches.open(CACHE_ESTATICOS);
  const guardado = await cache.match(request);
  if (guardado) return guardado;
  const resp = await fetch(request);
  if (resp.ok) {
    await cache.put(request, resp.clone());
    void recortar(cache);
  }
  return resp;
}

async function paginaRedPrimero(request) {
  const cache = await caches.open(CACHE_PAGINA);
  try {
    const resp = await Promise.race([
      fetch(request),
      new Promise((_, rechazar) => setTimeout(() => rechazar(new Error("sin red")), 4000)),
    ]);
    // Solo se guarda la página de verdad: una redirección al login no es la app.
    if (resp.ok && !resp.redirected) await cache.put("/pase-lista", resp.clone());
    return resp;
  } catch {
    const guardada = await cache.match("/pase-lista");
    if (guardada) return guardada;
    return new Response(
      "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'>" +
        "<p style='font-family:sans-serif;padding:2rem'>Sin conexión. Abre la app una vez con internet para poder usarla sin red.</p>",
      { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return; // Server Actions y todo POST: directo a la red.
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate" && (url.pathname === "/pase-lista" || url.pathname === "/pase-lista/")) {
    if (url.searchParams.has("sw")) return; // la salida de emergencia siempre va a la red
    event.respondWith(paginaRedPrimero(request));
    return;
  }
  if (esEstatico(url)) {
    event.respondWith(estaticoCachePrimero(request));
  }
});
