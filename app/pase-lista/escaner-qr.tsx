"use client";

/**
 * escaner-qr.tsx — la cámara del pase de lista (PROMPT AE, decisiones 9 y 14).
 *
 * Lee VARIOS QR por cuadro con `zxing-wasm` (el mismo lector en Android y iPhone;
 * Safari no tiene `BarcodeDetector`). El `.wasm` se sirve desde
 * `/pase-lista-app/` —nunca de un CDN— para que funcione sin red.
 *
 * Por cada QR detectado dibuja un recuadro sobre su posición real con el nombre
 * encima y una pequeña animación de entrada; el color dice qué fue (nuevo,
 * repetido, otro grupo, regresó, desconocido). Qué es cada lectura NO se decide
 * aquí: lo dice `onLectura`, que llama al módulo puro de la sesión.
 */
import { useEffect, useRef, useState } from "react";
import { prepareZXingModule, readBarcodes, type ReadResult } from "zxing-wasm/reader";
import type { Lectura, TipoLectura } from "@/lib/escolar/asistencia/sesion-escaneo-puro";

prepareZXingModule({
  overrides: {
    locateFile: (ruta: string, prefijo: string) =>
      ruta.endsWith(".wasm") ? "/pase-lista-app/zxing_reader.wasm" : prefijo + ruta,
  },
});

const COLOR: Record<TipoLectura, string> = {
  nuevo: "#3DD9C7",
  regreso: "#B48CFF",
  repetido: "#7FB3FF",
  ya_estaba: "#7FB3FF",
  otro_grupo: "#FFB020",
  desconocido: "#FF5C5C",
};

/** Cada cuánto se decodifica un cuadro (ms). ~8 por segundo. */
const INTERVALO_MS = 120;
/** Cuánto vive el recuadro de una lectura en pantalla (ms). */
const VIDA_MS = 900;

type Marca = { puntos: { x: number; y: number }[]; texto: string; color: string; nacio: number };

let audio: AudioContext | null = null;
function pitido(agudo: boolean) {
  try {
    audio ??= new AudioContext();
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.frequency.value = agudo ? 1320 : 520;
    g.gain.setValueAtTime(0.12, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.12);
    o.connect(g).connect(audio.destination);
    o.start();
    o.stop(audio.currentTime + 0.13);
  } catch {
    // Sin audio no pasa nada: queda la vibración y el recuadro.
  }
}

export function EscanerQr({
  activo,
  onLectura,
}: {
  activo: boolean;
  onLectura: (texto: string) => Lectura;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const capa = useRef<HTMLCanvasElement>(null);
  const marcas = useRef<Marca[]>([]);
  const onLecturaRef = useRef(onLectura);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    onLecturaRef.current = onLectura;
  }, [onLectura]);

  useEffect(() => {
    if (!activo) return;
    let vivo = true;
    let flujo: MediaStream | null = null;
    let ocupado = false;
    let ultimo = 0;
    let raf = 0;
    const lienzo = document.createElement("canvas");
    const recientes = new Map<string, number>();

    async function decodificar(v: HTMLVideoElement) {
      ocupado = true;
      try {
        lienzo.width = v.videoWidth;
        lienzo.height = v.videoHeight;
        const ctx = lienzo.getContext("2d", { willReadFrequently: true });
        if (!ctx || !lienzo.width) return;
        ctx.drawImage(v, 0, 0);
        const datos = ctx.getImageData(0, 0, lienzo.width, lienzo.height);
        const resultados: ReadResult[] = await readBarcodes(datos, {
          formats: ["QRCode"],
          maxNumberOfSymbols: 12,
          tryHarder: true,
        });
        const ahora = performance.now();
        for (const r of resultados) {
          if (!r.isValid || !r.text) continue;
          const lectura = onLecturaRef.current(r.text);
          const p = r.position;
          marcas.current.push({
            puntos: [p.topLeft, p.topRight, p.bottomRight, p.bottomLeft],
            texto: lectura.nombre ?? (lectura.tipo === "desconocido" ? "No reconocido" : lectura.clave),
            color: COLOR[lectura.tipo],
            nacio: ahora,
          });
          // Vibra y suena solo con lo nuevo, y una vez por QR cada 2 s.
          const ya = recientes.get(lectura.clave) ?? 0;
          if (ahora - ya > 2000) {
            recientes.set(lectura.clave, ahora);
            if (lectura.tipo === "nuevo" || lectura.tipo === "regreso") {
              navigator.vibrate?.(60);
              pitido(true);
            } else if (lectura.tipo === "otro_grupo" || lectura.tipo === "desconocido") {
              navigator.vibrate?.([40, 60, 40]);
              pitido(false);
            }
          }
        }
      } catch {
        // Un cuadro que falla no detiene el escaneo.
      } finally {
        ocupado = false;
      }
    }

    function dibujar() {
      const v = video.current;
      const c = capa.current;
      if (v && c && v.videoWidth) {
        const ancho = c.clientWidth;
        const alto = c.clientHeight;
        if (c.width !== ancho) c.width = ancho;
        if (c.height !== alto) c.height = alto;
        // object-fit: cover — misma escala y recorte que el <video>.
        const escala = Math.max(ancho / v.videoWidth, alto / v.videoHeight);
        const dx = (ancho - v.videoWidth * escala) / 2;
        const dy = (alto - v.videoHeight * escala) / 2;
        const ctx = c.getContext("2d")!;
        ctx.clearRect(0, 0, ancho, alto);
        const ahora = performance.now();
        marcas.current = marcas.current.filter((m) => ahora - m.nacio < VIDA_MS);
        for (const m of marcas.current) {
          const edad = (ahora - m.nacio) / VIDA_MS;
          const crece = Math.min(1, (ahora - m.nacio) / 160);
          const pts = m.puntos.map((q) => ({ x: q.x * escala + dx, y: q.y * escala + dy }));
          const cx = pts.reduce((s, q) => s + q.x, 0) / 4;
          const cy = pts.reduce((s, q) => s + q.y, 0) / 4;
          const pop = 0.8 + 0.2 * crece;
          ctx.globalAlpha = 1 - edad * 0.6;
          ctx.lineWidth = 4;
          ctx.strokeStyle = m.color;
          ctx.fillStyle = `${m.color}33`;
          ctx.beginPath();
          pts.forEach((q, i) => {
            const x = cx + (q.x - cx) * pop;
            const y = cy + (q.y - cy) * pop;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          const minY = Math.min(...pts.map((q) => q.y));
          ctx.font = "800 15px system-ui, sans-serif";
          const w = ctx.measureText(m.texto).width + 16;
          ctx.fillStyle = m.color;
          ctx.fillRect(cx - w / 2, minY - 30 - 6 * (1 - crece), w, 24);
          ctx.fillStyle = "#0b1f33";
          ctx.textAlign = "center";
          ctx.fillText(m.texto, cx, minY - 13 - 6 * (1 - crece));
          ctx.globalAlpha = 1;
        }
        if (!ocupado && ahora - ultimo > INTERVALO_MS) {
          ultimo = ahora;
          void decodificar(v);
        }
      }
      if (vivo) raf = requestAnimationFrame(dibujar);
    }

    navigator.mediaDevices
      .getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      })
      .then((s) => {
        if (!vivo) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        flujo = s;
        const v = video.current;
        if (!v) return;
        v.srcObject = s;
        void v.play();
        setError(null);
        raf = requestAnimationFrame(dibujar);
      })
      .catch(() => {
        if (vivo) {
          setError(
            "No se pudo abrir la cámara. Permite el acceso a la cámara (en iPhone: Ajustes › Safari › Cámara) o captura la clave a mano.",
          );
        }
      });

    return () => {
      vivo = false;
      cancelAnimationFrame(raf);
      flujo?.getTracks().forEach((t) => t.stop());
      marcas.current = [];
    };
  }, [activo]);

  if (!activo) return null;
  return (
    <div className="relative aspect-[3/4] w-full overflow-hidden rounded-2xl bg-black sm:aspect-video">
      <video ref={video} className="absolute inset-0 h-full w-full object-cover" playsInline muted />
      <canvas ref={capa} className="pointer-events-none absolute inset-0 h-full w-full" />
      {error && (
        <p className="absolute inset-x-3 bottom-3 rounded-xl bg-[var(--oc-alert)]/90 px-3 py-2 text-xs font-bold text-white">
          {error}
        </p>
      )}
    </div>
  );
}
