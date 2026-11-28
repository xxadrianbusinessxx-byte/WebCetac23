"use client";

/**
 * credencial-qr-panel.tsx — la credencial con QR del alumno (PROMPT AE, Parte B).
 *
 * La ven el alumno y su tutor (Perfil › Credencial) y Administración escolar en el
 * expediente, donde además puede regenerarla. Lo que se muestra lo arma el
 * servidor (`actionCredencialAlumno`); aquí solo se dibuja:
 *   · el QR en SVG (corrección M, margen de 4 módulos, alfanumérico versión 1);
 *   · «Descargar PNG»: la tarjeta entera a 300 ppp (8.6 × 5.4 cm);
 *   · «Imprimir»: una ventana con SOLO la tarjeta a tamaño real.
 */
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  actionCredencialAlumno,
  actionCredencialAlumnoGestion,
  actionRegenerarCredencial,
} from "@/app/actions/credenciales";
import type { CredencialAlumno } from "@/lib/escolar/alumno/credencial-qr";

const ESTILO_AVISO =
  "rounded-2xl border border-[var(--oc-border)] bg-[var(--oc-surface)] px-4 py-3 text-xs font-semibold text-[var(--oc-muted)]";
const ESTILO_ERROR =
  "rounded-2xl border border-[var(--oc-alert)]/40 bg-[var(--oc-alert)]/15 px-4 py-3 text-xs font-semibold text-[var(--oc-alert-text)]";
const ESTILO_ACCION =
  "rounded-full border border-[var(--oc-border)] bg-[var(--oc-input)] px-4 py-2 text-[11px] font-extrabold uppercase tracking-wide text-[var(--oc-text)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50";
const ESTILO_ACCION_PRINCIPAL =
  "rounded-full bg-[var(--oc-mint)] px-5 py-2 text-[11px] font-extrabold uppercase tracking-wide text-[var(--oc-mint-ink)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50";

/** Opciones del QR: las mismas en pantalla, PNG e impresión. */
const OPCIONES_QR = { errorCorrectionLevel: "M" as const, margin: 4 };

/** Tarjeta CR80: 8.56 × 5.398 cm. A 300 ppp son 1011 × 638 px. */
const PNG_ANCHO = 1011;
const PNG_ALTO = 638;

function escaparHtml(t: string): string {
  return t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Corta un texto en líneas que quepan en `ancho` px con la fuente actual del contexto. */
function lineasQueCaben(ctx: CanvasRenderingContext2D, texto: string, ancho: number, max: number): string[] {
  const palabras = texto.split(/\s+/).filter(Boolean);
  const lineas: string[] = [];
  let actual = "";
  for (const p of palabras) {
    const prueba = actual ? `${actual} ${p}` : p;
    if (ctx.measureText(prueba).width <= ancho || !actual) actual = prueba;
    else {
      lineas.push(actual);
      actual = p;
    }
  }
  if (actual) lineas.push(actual);
  return lineas.slice(0, max);
}

async function descargarPng(c: CredencialAlumno): Promise<void> {
  const canvas = document.createElement("canvas");
  canvas.width = PNG_ANCHO;
  canvas.height = PNG_ALTO;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, PNG_ANCHO, PNG_ALTO);
  ctx.strokeStyle = "#1f2937";
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, PNG_ANCHO - 6, PNG_ALTO - 6);

  // QR de 3.6 cm (425 px) a la izquierda: por encima del mínimo de 3 cm.
  const lado = 425;
  const qr = new Image();
  qr.src = await QRCode.toDataURL(c.clave, { ...OPCIONES_QR, width: lado, color: { dark: "#000000", light: "#ffffff" } });
  await new Promise<void>((res, rej) => {
    qr.onload = () => res();
    qr.onerror = () => rej(new Error("No se pudo dibujar el QR."));
  });
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qr, 40, (PNG_ALTO - lado) / 2, lado, lado);

  const x = 500;
  const ancho = PNG_ANCHO - x - 40;
  ctx.fillStyle = "#6b7280";
  ctx.font = "bold 30px system-ui, sans-serif";
  ctx.fillText("CETAC 23 · CREDENCIAL", x, 95);
  ctx.fillStyle = "#111827";
  ctx.font = "bold 46px system-ui, sans-serif";
  let y = 175;
  for (const l of lineasQueCaben(ctx, c.nombre, ancho, 3)) {
    ctx.fillText(l, x, y);
    y += 56;
  }
  ctx.font = "600 38px system-ui, sans-serif";
  if (c.grupo) {
    ctx.fillText(c.grupo, x, y + 20);
    y += 60;
  }
  ctx.fillStyle = "#6b7280";
  ctx.font = "30px system-ui, sans-serif";
  if (c.ciclo) ctx.fillText(c.ciclo, x, y + 20);
  ctx.fillStyle = "#111827";
  ctx.font = "bold 44px ui-monospace, Consolas, monospace";
  ctx.fillText(c.clave, x, PNG_ALTO - 60);

  const url = canvas.toDataURL("image/png");
  const a = document.createElement("a");
  a.href = url;
  a.download = `credencial-${c.clave}.png`;
  a.click();
}

async function imprimir(c: CredencialAlumno): Promise<void> {
  const svg = await QRCode.toString(c.clave, { ...OPCIONES_QR, type: "svg" });
  const w = window.open("", "_blank", "width=700,height=500");
  if (!w) return;
  w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Credencial ${escaparHtml(c.clave)}</title>
<style>
@page { size: auto; margin: 1cm; }
body { margin: 0; font-family: system-ui, sans-serif; color: #111827; }
.tarjeta { width: 8.56cm; height: 5.4cm; box-sizing: border-box; border: 0.5mm solid #1f2937; border-radius: 3mm;
  display: flex; align-items: center; gap: 0.3cm; padding: 0.25cm; }
.qr { width: 3.6cm; height: 3.6cm; flex: none; }
.qr svg { width: 100%; height: 100%; display: block; }
.datos { display: flex; flex-direction: column; gap: 0.08cm; min-width: 0; }
.esc { font-size: 6.5pt; font-weight: 700; color: #6b7280; letter-spacing: 0.04em; }
.nom { font-size: 9pt; font-weight: 800; line-height: 1.15; }
.gru { font-size: 8pt; font-weight: 600; }
.cic { font-size: 6.5pt; color: #6b7280; }
.cla { font-family: ui-monospace, Consolas, monospace; font-size: 9pt; font-weight: 800; margin-top: 0.15cm; }
</style></head><body>
<div class="tarjeta"><div class="qr">${svg}</div><div class="datos">
<span class="esc">CETAC 23 · CREDENCIAL</span>
<span class="nom">${escaparHtml(c.nombre)}</span>
${c.grupo ? `<span class="gru">${escaparHtml(c.grupo)}</span>` : ""}
${c.ciclo ? `<span class="cic">${escaparHtml(c.ciclo)}</span>` : ""}
<span class="cla">${escaparHtml(c.clave)}</span>
</div></div>
<script>window.onload = function () { window.print(); };</script>
</body></html>`);
  w.document.close();
}

/**
 * `gestion` = expediente de Administración: lee con `credencial.gestionar` y
 * ofrece «Regenerar». Sin él es la vista de la familia (alumno, tutor).
 */
export function CredencialQrPanel({ curp, gestion = false }: { curp: string; gestion?: boolean }) {
  const [vista, setVista] = useState<
    { ok: true; credencial: CredencialAlumno } | { ok: false; error: string } | null
  >(null);
  const [svg, setSvg] = useState<string>("");
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    const pedir = gestion ? actionCredencialAlumnoGestion : actionCredencialAlumno;
    void pedir({ curp }).then((r) => {
      if (vivo) setVista(r);
    });
    return () => {
      vivo = false;
    };
  }, [curp, gestion]);

  const clave = vista?.ok ? vista.credencial.clave : null;
  useEffect(() => {
    if (!clave) return;
    let vivo = true;
    void QRCode.toString(clave, { ...OPCIONES_QR, type: "svg" }).then((s) => {
      if (vivo) setSvg(s);
    });
    return () => {
      vivo = false;
    };
  }, [clave]);

  if (!vista) return <p className={ESTILO_AVISO}>Cargando la credencial…</p>;
  if (!vista.ok) return <p className={ESTILO_ERROR}>{vista.error}</p>;
  const c = vista.credencial;

  async function regenerar() {
    if (!window.confirm("La credencial actual dejará de funcionar y habrá que imprimir la nueva. ¿Regenerarla?")) return;
    setOcupado(true);
    setAviso(null);
    const r = await actionRegenerarCredencial({ curp: c.curp });
    setOcupado(false);
    if (!r.ok) {
      setAviso(r.error);
      return;
    }
    setVista({ ok: true, credencial: r.credencial });
    setAviso("Credencial regenerada. La anterior ya no registra asistencia.");
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="mx-auto flex w-full max-w-md items-center gap-4 rounded-2xl border border-[var(--oc-border)] bg-white p-4 text-[#111827] shadow-lg">
        <div
          className="h-36 w-36 flex-none [&_svg]:h-full [&_svg]:w-full"
          aria-label={`Código QR de la credencial ${c.clave}`}
          role="img"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-[10px] font-extrabold tracking-wide text-[#6b7280]">CETAC 23 · CREDENCIAL</span>
          <span className="text-sm font-extrabold leading-tight">{c.nombre}</span>
          {c.grupo && <span className="text-xs font-semibold">{c.grupo}</span>}
          {c.ciclo && <span className="text-[10px] text-[#6b7280]">{c.ciclo}</span>}
          <span className="mt-1 font-mono text-sm font-extrabold">{c.clave}</span>
        </div>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className={ESTILO_ACCION_PRINCIPAL} onClick={() => void descargarPng(c)}>
          Descargar PNG
        </button>
        <button type="button" className={ESTILO_ACCION} onClick={() => void imprimir(c)}>
          Imprimir
        </button>
        {gestion && (
          <button type="button" className={ESTILO_ACCION} disabled={ocupado} onClick={() => void regenerar()}>
            {ocupado ? "Regenerando…" : "Regenerar credencial"}
          </button>
        )}
      </div>
      {aviso && <p className={ESTILO_AVISO}>{aviso}</p>}
      <p className={ESTILO_AVISO}>
        Imprímela en papel mate y sin reducir el tamaño: el enmicado brillante refleja la luz y dificulta la
        lectura. El profesor la escanea al pasar lista; si se pierde, Administración escolar la regenera y la
        anterior deja de funcionar.
      </p>
    </div>
  );
}
