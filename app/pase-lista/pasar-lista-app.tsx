"use client";

/**
 * pasar-lista-app.tsx — el pase de lista de un bloque (PROMPT AE, Parte E2):
 * elegir → Iniciar escaneo → Terminar escaneo → revisar faltantes → Subir.
 *
 * Si la clase ya tenía lista, se puede «Continuar escaneo» (arranca contando a
 * los que ya estaban) o «Empezar de cero» (reemplaza). El escaneo en curso se
 * guarda en el teléfono a cada lectura: si la app se cierra o se cambia de
 * pestaña, al volver se ofrece «Retomar escaneo».
 *
 * Todo lo que se decide (qué es cada QR, quién falta, qué se sube, qué días y
 * bloques se ofrecen) vive en `sesion-escaneo-puro.ts`. Aquí solo hay estado de
 * pantalla. La subida la hace quien monta este componente (`onSubir`): guarda
 * en la cola local y sube si hay red.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { PaqueteDelDia } from "@/lib/escolar/asistencia/pase-lista";
import {
  ESTADO_INICIAL,
  bloquesConLista,
  bloquesDeFecha,
  borradorVigente,
  cargaDeSubida,
  estadoContinuando,
  fechasDisponibles,
  indicePorClave,
  presentesPrevios,
  registrarLectura,
  resumenEscaneo,
  type BorradorEscaneo,
  type DecisionFaltante,
  type EstadoEscaneo,
  type Lectura,
  type LotePase,
} from "@/lib/escolar/asistencia/sesion-escaneo-puro";
import { borrarBorrador, guardarBorrador, leerBorrador } from "./almacen-local";
import { EscanerQr } from "./escaner-qr";

const BOTON_PRINCIPAL =
  "rounded-full bg-[var(--oc-mint)] px-5 py-3 text-xs font-extrabold uppercase tracking-wide text-[var(--oc-mint-ink)] disabled:opacity-50";
const BOTON =
  "rounded-full border border-[var(--oc-border)] bg-[var(--oc-input)] px-4 py-3 text-xs font-extrabold uppercase tracking-wide text-[var(--oc-text)] disabled:opacity-50";
const SELECT =
  "w-full rounded-xl border border-[var(--oc-border)] bg-[var(--oc-input)] px-3 py-2 text-sm font-bold text-[var(--oc-text)]";

export type PedidoSubida = {
  grupoMateriaId: string;
  materia: string;
  grupo: string;
  fecha: string;
  bloque: number;
  presentes: string[];
  fueraDeEscuela: string[];
};

const hoyLocal = () => new Date().toLocaleDateString("en-CA");
const horaLocal = () => new Date().toTimeString().slice(0, 5);

export function PasarListaApp({
  paquete,
  cola,
  onSubir,
}: {
  paquete: PaqueteDelDia;
  /** Lo que aún no sube: cuenta como lista ya pasada de su bloque. */
  cola: readonly LotePase[];
  onSubir: (p: PedidoSubida) => Promise<string>;
}) {
  const hoy = hoyLocal();
  const [gmId, setGmId] = useState(paquete.materias[0]?.grupoMateriaId ?? "");
  const materia = paquete.materias.find((m) => m.grupoMateriaId === gmId) ?? null;
  const fechas = useMemo(
    () => (materia ? fechasDisponibles(paquete.diasClase, materia.bloquesPorDia, hoy) : []),
    [materia, paquete.diasClase, hoy],
  );
  const [fechaElegida, setFecha] = useState<string | null>(null);
  const fecha = fechaElegida && fechas.includes(fechaElegida) ? fechaElegida : (fechas[0] ?? "");
  const { bloques, sugerido } = materia ? bloquesDeFecha(materia.bloquesPorDia, fecha, horaLocal(), hoy) : { bloques: [], sugerido: 1 };
  const [bloqueElegido, setBloque] = useState<number | null>(null);
  const bloque = bloqueElegido && bloqueElegido <= bloques.length ? bloqueElegido : sugerido;
  const yaRegistrados = materia ? bloquesConLista(paquete.registrados, cola, materia.grupoMateriaId, fecha) : [];

  const [fase, setFase] = useState<"elegir" | "escaneando" | "revisar">("elegir");
  const [estado, setEstado] = useState<EstadoEscaneo>(ESTADO_INICIAL);
  // La cámara lee varias veces por segundo, más rápido que los renders: el
  // estado vigente vive en un ref y el de React solo pinta.
  const estadoRef = useRef<EstadoEscaneo>(ESTADO_INICIAL);
  const [ultimas, setUltimas] = useState<Lectura[]>([]);
  const [decisiones, setDecisiones] = useState<Map<string, DecisionFaltante>>(new Map());
  const [manual, setManual] = useState("");
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);

  const indice = useMemo(() => indicePorClave(paquete.alumnos), [paquete.alumnos]);
  const resumen = materia ? resumenEscaneo(estado, paquete.alumnos, materia.grupoId) : null;
  // Con quiénes arrancaría «Continuar escaneo» en la clase elegida.
  const previos = materia ? presentesPrevios(paquete.presentesPorBloque, cola, materia.grupoMateriaId, fecha, bloque) : null;
  const inicioContinuando = materia && previos ? estadoContinuando(previos.claves, indice, materia.grupoId) : ESTADO_INICIAL;

  // Escaneo sin terminar guardado en el teléfono.
  const [borrador, setBorrador] = useState<BorradorEscaneo | null>(null);
  useEffect(() => {
    let vivo = true;
    void leerBorrador()
      .then((x) => {
        const b = borradorVigente(x, paquete.materias, paquete.diasClase, hoyLocal());
        if (!vivo) return;
        if (b) setBorrador(b);
        else if (x) void borrarBorrador();
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [paquete.materias, paquete.diasClase]);

  // Mientras se escanea o revisa, cada cambio queda en el teléfono.
  useEffect(() => {
    if (fase === "elegir" || !materia) return;
    void guardarBorrador({
      grupoMateriaId: materia.grupoMateriaId,
      fecha,
      bloque,
      fase,
      estado,
      decisiones: [...decisiones],
      guardadoEn: new Date().toISOString(),
    }).catch(() => undefined);
  }, [fase, materia, fecha, bloque, estado, decisiones]);

  function onLectura(texto: string): Lectura {
    if (!materia) return { tipo: "desconocido", clave: texto, nombre: null, grupo: null };
    const r = registrarLectura(estadoRef.current, texto, indice, materia.grupoId);
    if (r.estado !== estadoRef.current) {
      estadoRef.current = r.estado;
      setEstado(r.estado);
    }
    const lectura = r.lectura;
    if (lectura.tipo !== "repetido") setUltimas((u) => [lectura, ...u.filter((x) => x.clave !== lectura.clave)].slice(0, 6));
    return lectura;
  }

  function capturarManual() {
    if (!manual.trim()) return;
    const l = onLectura(manual);
    setMensaje(l.tipo === "desconocido" ? "Esa clave no es de ningún alumno." : l.tipo === "otro_grupo" ? `${l.nombre} es de ${l.grupo}.` : null);
    setManual("");
  }

  function reiniciar(inicial: EstadoEscaneo = ESTADO_INICIAL) {
    estadoRef.current = inicial;
    setEstado(inicial);
    setUltimas([]);
    setDecisiones(new Map());
    setMensaje(null);
  }

  /** «Continuar escaneo» arranca con los que ya estaban; «Empezar de cero», vacío. */
  function iniciar(continuar: boolean) {
    reiniciar(continuar ? inicioContinuando : ESTADO_INICIAL);
    setBorrador(null);
    setFase("escaneando");
  }

  function retomar(b: BorradorEscaneo) {
    setGmId(b.grupoMateriaId);
    setFecha(b.fecha);
    setBloque(b.bloque);
    reiniciar(b.estado);
    setDecisiones(new Map(b.decisiones));
    setBorrador(null);
    setFase(b.fase);
  }

  function descartarBorrador() {
    if (!window.confirm("¿Descartar el escaneo sin terminar? Lo escaneado no se subirá.")) return;
    setBorrador(null);
    void borrarBorrador();
  }

  function cancelarEscaneo() {
    if (!window.confirm("¿Cancelar este escaneo? Lo escaneado no se subirá.")) return;
    void borrarBorrador();
    reiniciar();
    setFase("elegir");
  }

  async function subir() {
    if (!materia) return;
    setSubiendo(true);
    const carga = cargaDeSubida(estado, decisiones);
    const texto = await onSubir({
      grupoMateriaId: materia.grupoMateriaId,
      materia: materia.materia,
      grupo: materia.grupo,
      fecha,
      bloque,
      ...carga,
    });
    setSubiendo(false);
    reiniciar();
    setMensaje(texto);
    setFase("elegir");
  }

  if (paquete.materias.length === 0) {
    return (
      <p className="rounded-2xl bg-[var(--oc-surface)] p-4 text-sm font-semibold text-[var(--oc-muted)]">
        Aún no tienes materias propias. Ve a «Mis materias» y toma las que impartes.
      </p>
    );
  }

  if (fase === "elegir") {
    return (
      <div className="flex flex-col gap-3">
        {mensaje && <p className="rounded-xl bg-[var(--oc-surface)] px-3 py-2 text-sm font-bold text-[var(--oc-text)]">{mensaje}</p>}
        {borrador && (
          <div className="flex flex-col gap-2 rounded-2xl border border-[var(--oc-mint)] bg-[var(--oc-surface)] p-3">
            <p className="text-sm font-extrabold text-[var(--oc-text)]">Tienes un escaneo sin terminar</p>
            <p className="text-xs font-bold text-[var(--oc-muted)]">
              {(() => {
                const m = paquete.materias.find((x) => x.grupoMateriaId === borrador.grupoMateriaId);
                return `${m?.grupo ?? ""} · ${m?.materia ?? ""} · ${borrador.fecha} · ${borrador.bloque}.ª clase · ${borrador.estado.presentes.length} presentes`;
              })()}
            </p>
            <div className="flex gap-2">
              <button type="button" className={BOTON_PRINCIPAL} onClick={() => retomar(borrador)}>Retomar escaneo</button>
              <button type="button" className={BOTON} onClick={descartarBorrador}>Descartar</button>
            </div>
          </div>
        )}
        <label className="text-[11px] font-extrabold uppercase tracking-wide text-[var(--oc-muted)]">Materia</label>
        <select className={SELECT} value={gmId} onChange={(e) => { setGmId(e.target.value); setFecha(null); setBloque(null); }}>
          {paquete.materias.map((m) => (
            <option key={m.grupoMateriaId} value={m.grupoMateriaId}>{m.grupo} · {m.materia}</option>
          ))}
        </select>
        <label className="text-[11px] font-extrabold uppercase tracking-wide text-[var(--oc-muted)]">Día</label>
        {fechas.length === 0 ? (
          <p className="text-sm font-semibold text-[var(--oc-muted)]">Esta materia no tiene días de clase disponibles en el parcial activo según el horario.</p>
        ) : (
          <select className={SELECT} value={fecha} onChange={(e) => { setFecha(e.target.value); setBloque(null); }}>
            {fechas.map((f) => (
              <option key={f} value={f}>{f === hoy ? `Hoy (${f})` : f}</option>
            ))}
          </select>
        )}
        {bloques.length > 0 && (
          <>
            <label className="text-[11px] font-extrabold uppercase tracking-wide text-[var(--oc-muted)]">Clase del día</label>
            <div className="flex flex-wrap gap-2">
              {bloques.map((b) => (
                <button key={b.numero} type="button" onClick={() => setBloque(b.numero)}
                  className={`rounded-xl border px-3 py-2 text-xs font-extrabold ${b.numero === bloque ? "border-[var(--oc-mint)] bg-[var(--oc-mint)]/20 text-[var(--oc-text)]" : "border-[var(--oc-border)] bg-[var(--oc-input)] text-[var(--oc-muted)]"}`}>
                  {b.numero}.ª · {b.inicio}–{b.fin}{yaRegistrados.includes(b.numero) ? " ✓" : ""}
                </button>
              ))}
            </div>
            {yaRegistrados.includes(bloque) && (
              <p className="text-xs font-bold text-[var(--oc-alert-text)]">
                {inicioContinuando.presentes.length > 0
                  ? `Ya pasaste lista en esta clase${previos?.fuente === "pendiente" ? " (aún sin subir)" : ""}: ${inicioContinuando.presentes.length} presentes. Continúa para escanear solo a los que faltan, o empieza de cero para reemplazarla.`
                  : "Ya pasaste lista en esta clase; si lo haces otra vez, se reemplaza."}
              </p>
            )}
          </>
        )}
        {yaRegistrados.includes(bloque) && inicioContinuando.presentes.length > 0 ? (
          <div className="flex flex-col gap-2">
            <button type="button" className={BOTON_PRINCIPAL} disabled={!fecha || bloques.length === 0} onClick={() => iniciar(true)}>
              Continuar escaneo ({inicioContinuando.presentes.length} ya presentes)
            </button>
            <button type="button" className={BOTON} disabled={!fecha || bloques.length === 0}
              onClick={() => { if (window.confirm("¿Empezar de cero? Al subir, esta lista reemplaza a la anterior.")) iniciar(false); }}>
              Empezar de cero
            </button>
          </div>
        ) : (
          <button type="button" className={BOTON_PRINCIPAL} disabled={!fecha || bloques.length === 0} onClick={() => iniciar(false)}>
            Iniciar escaneo
          </button>
        )}
      </div>
    );
  }

  const presentes = estado.presentes.length;
  if (fase === "escaneando") {
    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between">
          <p className="text-sm font-extrabold text-[var(--oc-text)]">{materia?.grupo} · {bloque}.ª clase · {fecha}</p>
          <p className="text-3xl font-black text-[var(--oc-mint)]">{presentes}<span className="text-base text-[var(--oc-muted)]"> / {resumen?.totalGrupo ?? 0}</span></p>
        </div>
        <EscanerQr activo onLectura={onLectura} />
        <ul className="flex flex-col gap-1">
          {ultimas.map((l) => (
            <li key={l.clave} className="text-xs font-bold text-[var(--oc-text)]">
              {l.tipo === "nuevo" && `✓ ${l.nombre}`}
              {l.tipo === "regreso" && `✓ ${l.nombre} (estaba fuera de escuela)`}
              {l.tipo === "ya_estaba" && `✓ ${l.nombre} (ya estaba en la lista)`}
              {l.tipo === "otro_grupo" && `⚠ ${l.nombre} no es de este grupo (${l.grupo})`}
              {l.tipo === "desconocido" && "✗ QR no reconocido"}
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="Clave a mano: C23-…"
            className="min-w-0 flex-1 rounded-xl border border-[var(--oc-border)] bg-[var(--oc-input)] px-3 py-2 text-sm font-bold uppercase text-[var(--oc-text)]" />
          <button type="button" className={BOTON} onClick={capturarManual}>Agregar</button>
        </div>
        {mensaje && <p className="text-xs font-bold text-[var(--oc-alert-text)]">{mensaje}</p>}
        <div className="flex gap-2">
          <button type="button" className={BOTON} onClick={cancelarEscaneo}>Cancelar</button>
          <button type="button" className={`${BOTON_PRINCIPAL} flex-1`} onClick={() => setFase("revisar")}>Terminar escaneo</button>
        </div>
      </div>
    );
  }

  // Revisar
  const r = resumen!;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-extrabold text-[var(--oc-text)]">
        {materia?.grupo} · {bloque}.ª clase · {fecha}: vinieron {r.presentes.length} de {r.totalGrupo}
      </p>
      {estado.deAntes.length > 0 && (
        <p className="text-xs font-bold text-[var(--oc-muted)]">
          {estado.deAntes.length} ya estaban en la lista · {estado.presentes.filter((c) => !estado.deAntes.includes(c)).length} en este escaneo.
        </p>
      )}
      {r.regresaron.length > 0 && (
        <p className="rounded-xl bg-[var(--oc-surface)] px-3 py-2 text-xs font-bold text-[var(--oc-text)]">
          Regresaron (estaban fuera de escuela): {r.regresaron.map((a) => a.nombre).join(", ")}. Avisa a Administración para quitar la marca.
        </p>
      )}
      {estado.otrosGrupos.length > 0 && (
        <p className="text-xs font-bold text-[var(--oc-muted)]">Se leyeron {estado.otrosGrupos.length} credenciales de otro grupo: no se registran.</p>
      )}
      <p className="text-[11px] font-extrabold uppercase tracking-wide text-[var(--oc-muted)]">Faltan ({r.faltantes.length})</p>
      <ul className="flex flex-col gap-2">
        {r.faltantes.map((a) => (
          <li key={a.clave} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--oc-border)] bg-[var(--oc-surface)] px-3 py-2">
            <span className="min-w-0 truncate text-sm font-bold text-[var(--oc-text)]">{a.nombre}</span>
            <select className="rounded-lg border border-[var(--oc-border)] bg-[var(--oc-input)] px-2 py-1 text-xs font-bold text-[var(--oc-text)]"
              value={decisiones.get(a.clave) ?? "falta"}
              onChange={(e) => setDecisiones((d) => new Map(d).set(a.clave, e.target.value as DecisionFaltante))}>
              <option value="falta">Falta</option>
              <option value="fuera">Fuera de escuela</option>
              <option value="presente">Presente (sin credencial)</option>
            </select>
          </li>
        ))}
      </ul>
      {r.fueraDeEscuela.length > 0 && (
        <details className="rounded-xl bg-[var(--oc-surface)] px-3 py-2 text-xs font-bold text-[var(--oc-muted)]">
          <summary>Fuera de escuela, no cuentan ({r.fueraDeEscuela.length})</summary>
          <ul className="mt-1">{r.fueraDeEscuela.map((a) => <li key={a.clave}>{a.nombre}</li>)}</ul>
        </details>
      )}
      <div className="flex gap-2">
        <button type="button" className={BOTON} onClick={() => setFase("escaneando")} disabled={subiendo}>Seguir escaneando</button>
        <button type="button" className={BOTON_PRINCIPAL} onClick={() => void subir()} disabled={subiendo}>
          {subiendo ? "Subiendo…" : "Subir asistencia"}
        </button>
      </div>
    </div>
  );
}
