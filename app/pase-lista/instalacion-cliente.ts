/**
 * instalacion-cliente.ts — guarda el aviso `beforeinstallprompt` del navegador
 * para ofrecer un botón «Instalar app» propio (2026-11-28).
 *
 * Chrome lo manda una sola vez, poco después de cargar la página. Por eso se
 * empieza a escuchar desde el registro del service worker (que se monta en
 * todo `/pase-lista`) y el aviso queda en este módulo: si el profesor llega a
 * la guía de instalación con navegación del cliente, el botón sigue sirviendo.
 * Safari no manda este aviso: en iPhone la guía muestra los pasos a mano.
 */

type EventoInstalar = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

let evento: EventoInstalar | null = null;
let escuchando = false;
const oyentes = new Set<() => void>();

function avisar() {
  for (const fn of oyentes) fn();
}

export function empezarAEscucharInstalacion() {
  if (escuchando || typeof window === "undefined") return;
  escuchando = true;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    evento = e as EventoInstalar;
    avisar();
  });
  window.addEventListener("appinstalled", () => {
    evento = null;
    avisar();
  });
}

/** Para `useSyncExternalStore`. */
export function suscribirInstalacion(fn: () => void): () => void {
  empezarAEscucharInstalacion();
  oyentes.add(fn);
  return () => {
    oyentes.delete(fn);
  };
}

export function hayInstalacionDisponible(): boolean {
  return evento !== null;
}

/** Abre el diálogo del navegador. `true` si el profesor aceptó. */
export async function pedirInstalacion(): Promise<boolean> {
  const e = evento;
  if (!e) return false;
  await e.prompt();
  const r = await e.userChoice;
  evento = null;
  avisar();
  return r.outcome === "accepted";
}

/** ¿Corre ya como app instalada? */
export function correComoApp(): boolean {
  if (typeof window === "undefined") return false;
  const ios = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return ios || window.matchMedia("(display-mode: standalone)").matches;
}
