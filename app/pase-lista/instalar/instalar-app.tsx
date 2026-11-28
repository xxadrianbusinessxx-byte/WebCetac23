"use client";

/**
 * instalar-app.tsx — guía de instalación de la app de pase de lista (2026-11-28).
 *
 * Detecta el teléfono con `instalar-app-puro.ts` y muestra:
 *   - Android / Chrome: el botón «Instalar app» si el navegador lo ofrece, y
 *     los pasos a mano si no;
 *   - iPhone: los pasos de Safari (Safari no ofrece botón);
 *   - computadora: un QR para abrir esta misma página en el teléfono.
 * Y siempre la salida «Usar en la web», que abre `/pase-lista` sin instalar nada.
 * Si ya corre como app instalada, se va directo a la app.
 */
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import {
  NOMBRE_PLATAFORMA,
  PASOS_INSTALACION,
  otraPlataforma,
  plataformaDe,
  type Plataforma,
} from "@/lib/navegacion/instalar-app-puro";
import {
  correComoApp,
  hayInstalacionDisponible,
  pedirInstalacion,
  suscribirInstalacion,
} from "../instalacion-cliente";

const sinSuscripcion = () => () => {};

function leerPlataforma(): Plataforma {
  return plataformaDe({
    userAgent: navigator.userAgent,
    standalone: correComoApp(),
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
  });
}

function Pasos({ pasos }: { pasos: readonly string[] }) {
  return (
    <ol className="mt-3 flex flex-col gap-2">
      {pasos.map((p, i) => (
        <li key={p} className="flex gap-3 text-sm font-semibold">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--oc-mint)]/20 text-xs font-extrabold text-[var(--oc-mint)]">
            {i + 1}
          </span>
          <span>{p}</span>
        </li>
      ))}
    </ol>
  );
}

export function InstalarApp() {
  const router = useRouter();
  // null en el servidor: la guía depende del teléfono y se decide al hidratar.
  const plataforma = useSyncExternalStore<Plataforma | null>(sinSuscripcion, leerPlataforma, () => null);
  const puedeInstalar = useSyncExternalStore(suscribirInstalacion, hayInstalacionDisponible, () => false);
  const [qr, setQr] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    if (plataforma === "instalada") router.replace("/pase-lista");
  }, [plataforma, router]);

  useEffect(() => {
    if (plataforma !== "escritorio") return;
    const url = `${window.location.origin}/pase-lista/instalar`;
    void QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#0b1f33", light: "#ffffff" } }).then(setQr);
  }, [plataforma]);

  async function instalar() {
    const aceptada = await pedirInstalacion();
    setAviso(aceptada ? "Listo: búscala como «Pase de lista» en tu pantalla de inicio." : "No se instaló. Puedes intentarlo otra vez o seguir los pasos a mano.");
  }

  const movil = plataforma === "ios" || plataforma === "android";

  return (
    <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-4 px-4 pb-10 pt-[max(1.5rem,env(safe-area-inset-top))] text-[var(--oc-text)]" style={{ background: "var(--oc-bg)" }}>
      <header className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- ícono estático de la app */}
        <img src="/pase-lista-app/icono-192.png" alt="" width={56} height={56} className="h-14 w-14 rounded-2xl" />
        <div>
          <p className="text-[10px] font-extrabold uppercase tracking-wide text-[var(--oc-muted)]">CETAC 23</p>
          <h1 className="text-xl font-extrabold">App de pase de lista</h1>
          <p className="text-xs font-semibold text-[var(--oc-muted)]">Escanea las credenciales con la cámara, con o sin internet.</p>
        </div>
      </header>

      {plataforma === null || plataforma === "instalada" ? (
        <p className="rounded-2xl bg-[var(--oc-surface)] p-4 text-sm font-semibold text-[var(--oc-muted)]">Cargando…</p>
      ) : (
        <>
          <section className="rounded-2xl border border-[var(--oc-border)] bg-[var(--oc-surface)] p-4">
            <h2 className="text-sm font-extrabold uppercase tracking-wide text-[var(--oc-mint)]">
              {movil ? "Instalar en este teléfono" : "Instalar en tu teléfono"}
            </h2>

            {puedeInstalar && (
              <button
                type="button"
                onClick={() => void instalar()}
                className="mt-3 w-full rounded-full bg-[var(--oc-mint)] px-5 py-3 text-sm font-extrabold uppercase text-[var(--oc-mint-ink)]"
              >
                {movil ? "Instalar app" : "Instalar en esta computadora"}
              </button>
            )}
            {aviso && <p className="mt-2 text-xs font-bold text-[var(--oc-muted)]">{aviso}</p>}

            {plataforma === "escritorio" ? (
              <div className="mt-3 flex flex-col items-center gap-3 text-center">
                <p className="text-sm font-semibold">
                  La app está pensada para el teléfono. Escanea este código con la cámara del teléfono para abrir esta guía en él:
                </p>
                {qr ? (
                  <div className="w-48 rounded-xl bg-white p-2" dangerouslySetInnerHTML={{ __html: qr }} />
                ) : (
                  <div className="h-48 w-48 rounded-xl bg-[var(--oc-input)]" />
                )}
                <p className="text-xs font-semibold text-[var(--oc-muted)]">o escribe en el teléfono: www.cetac23.edu.mx/pase-lista/instalar</p>
              </div>
            ) : (
              <>
                {puedeInstalar && <p className="mt-3 text-xs font-bold text-[var(--oc-muted)]">Si el botón no aparece o no funciona:</p>}
                <Pasos pasos={PASOS_INSTALACION[plataforma]} />
              </>
            )}

            {(plataforma === "escritorio" ? (["ios", "android"] as const) : [otraPlataforma(plataforma)]).map((otra) => (
              <details key={otra} className="mt-3 rounded-xl bg-[var(--oc-input)] p-3">
                <summary className="cursor-pointer text-xs font-extrabold uppercase text-[var(--oc-muted)]">
                  Pasos en {NOMBRE_PLATAFORMA[otra]}
                </summary>
                <Pasos pasos={PASOS_INSTALACION[otra]} />
              </details>
            ))}

            <p className="mt-3 text-xs font-semibold text-[var(--oc-muted)]">
              Si ya tenías instalado el portal como acceso directo, ese no es esta app: instala esta desde aquí.
            </p>
          </section>

          <section className="rounded-2xl border border-[var(--oc-border)] bg-[var(--oc-surface)] p-4">
            <h2 className="text-sm font-extrabold uppercase tracking-wide text-[var(--oc-mint)]">O úsala en la web</h2>
            <p className="mt-2 text-sm font-semibold">
              Sin instalar nada: funciona igual en el navegador. Para pasar lista sin internet, ábrela una vez con red antes de entrar al salón.
            </p>
            <Link
              href="/pase-lista"
              className="mt-3 block w-full rounded-full border border-[var(--oc-border-active)] px-5 py-3 text-center text-sm font-extrabold uppercase"
            >
              Usar en la web
            </Link>
          </section>
        </>
      )}

      <Link href="/" className="text-center text-xs font-bold text-[var(--oc-muted)] underline">
        Volver al portal
      </Link>
    </div>
  );
}
