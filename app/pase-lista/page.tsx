import { obtenerSesionPortal } from "@/lib/auth/session-server";
import { puede } from "@/lib/auth/permisos";
import { HomeLoginForm } from "@/app/components/home-login-form";
import { PaseListaClient } from "./pase-lista-client";

export const dynamic = "force-dynamic";

/**
 * /pase-lista — la app instalable de pase de lista con QR (PROMPT AE).
 *
 * Resuelve la sesión y pinta: sin sesión, el login del portal (que vuelve aquí
 * al entrar); con un rol que no es profesor, un aviso; con profesor, la app.
 * La autorización real la repite cada Server Action con `exigir()`.
 */
export default async function PaseListaPage() {
  const sesion = await obtenerSesionPortal();

  if (!sesion) {
    return (
      <div className="relative z-10 flex min-h-dvh flex-col items-center justify-center px-5 py-12 text-[var(--oc-text)]" style={{ background: "var(--oc-bg)" }}>
        <div className="w-full max-w-md rounded-2xl border border-[var(--oc-border)] bg-[var(--oc-surface-login)] p-8">
          <h1 className="text-center text-2xl font-bold tracking-tight">Pase de lista</h1>
          <p className="mt-1 text-center text-sm text-[var(--oc-muted)]">CETAC 23 · Entra con tu cuenta de profesor</p>
          <div className="mt-8">
            <HomeLoginForm volver="/pase-lista" />
          </div>
          <a href="/pase-lista/instalar" className="mt-6 block text-center text-xs font-bold text-[var(--oc-muted)] underline">
            ¿Cómo instalarla en el teléfono?
          </a>
        </div>
      </div>
    );
  }

  if (!puede(sesion.rol, "asistencia.pase_qr")) {
    return (
      <div className="relative z-10 flex min-h-dvh items-center justify-center px-5 text-center text-[var(--oc-text)]" style={{ background: "var(--oc-bg)" }}>
        <p className="max-w-sm text-sm font-semibold">
          La app de pase de lista es solo para profesores. La asistencia por Excel sigue en el portal.
        </p>
      </div>
    );
  }

  return (
    <PaseListaClient
      nombre={sesion.nombre || sesion.matricula}
      // Misma capacidad que exige la subida de la web (`calificacion.subir`).
      puedeSubirCalificaciones={puede(sesion.rol, "calificacion.subir")}
    />
  );
}
