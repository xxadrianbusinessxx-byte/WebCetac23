"use client";

/**
 * inspector.tsx — el inspector del bloque elegido (decisión 10): posición
 * (hoja) o ancho (panel), el estilo de la lista cerrada (decisión 12) y las
 * opciones de su tipo. En un bloque `texto`: área de texto + menú «Insertar
 * campo» con el catálogo de la vista. En una tabla que no cabe (decisión 11),
 * avisa cuánto bajó la letra.
 */
import {
  CAMPOS_DE_VISTA,
  IMAGENES_PLANTILLA,
  TOKENS_COLOR_PANEL,
  estiloDeBloque,
  tamanoQueCabe,
  type Alcance,
  type Bloque,
  type Caja,
  type EstiloBloque,
  type Superficie,
  type Vista,
} from "@/lib/escolar/plantilla/plantilla-vista-puro";

const CLASE_IN =
  "w-full rounded-xl border border-[var(--oc-border)] bg-[var(--oc-input)] px-2 py-1.5 text-[11px] font-semibold text-[var(--oc-text)]";
const ETIQUETA = "text-[10px] font-extrabold uppercase tracking-wide text-[var(--oc-muted)]";

const TAMAÑOS = ["xs", "sm", "md", "lg", "xl", "2xl"] as const;
const PESOS = ["normal", "semibold", "bold", "extrabold"] as const;
const ALINEACIONES = ["izquierda", "centro", "derecha"] as const;
const BORDES = ["ninguno", "fino", "grueso"] as const;
const RELLENOS = ["ninguno", "chico", "mediano", "grande"] as const;
const TAMAÑO_CQW: Record<string, number> = { xs: 0.9, sm: 1.15, md: 1.3, lg: 1.6, xl: 2, "2xl": 2.6 };

export type PropsInspector = {
  vista: Vista;
  superficie: Superficie;
  /** El alcance de la edición: cambia qué se puede mover (la hoja se mueve
   *  libre; el panel solo reordena). */
  alcance: Alcance;
  bloque: Bloque;
  /** Filas reales de los datos (para el aviso de la tabla que no cabe). */
  filasTabla?: number;
  onCaja?: (caja: Caja) => void;
  onColumnas?: (columnas: 12 | 8 | 6 | 4) => void;
  onEstilo: (estilo: EstiloBloque) => void;
  onOpciones: (opciones: Record<string, unknown>) => void;
};

function Fila({ children }: { children: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-2">{children}</div>;
}

function CampoInspector({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-0.5">
      <span className={ETIQUETA}>{etiqueta}</span>
      {children}
    </label>
  );
}

export function Inspector(p: PropsInspector) {
  const b = p.bloque;
  const o = b.opciones;
  const esHoja = p.superficie === "hoja";

  const estilo = (cambios: Partial<EstiloBloque>) => p.onEstilo({ ...b.estilo, ...cambios });
  const opciones = (cambios: Record<string, unknown>) => p.onOpciones({ ...o, ...cambios });
  const textoDe = (clave: string): string => (typeof o[clave] === "string" ? (o[clave] as string) : "");
  const bandera = (clave: string, def: boolean): boolean =>
    typeof o[clave] === "boolean" ? (o[clave] as boolean) : def;

  // Decisión 11: si las filas no caben, la letra baja; el inspector lo dice.
  let avisoTabla: string | null = null;
  if (p.superficie === "hoja" && b.caja && p.filasTabla !== undefined && p.filasTabla > 0) {
    const pedido = TAMAÑO_CQW[b.estilo?.tamano ?? "md"];
    const cabe = tamanoQueCabe({ altoCaja: b.caja.alto, filas: p.filasTabla, tamanoPedido: pedido });
    if (cabe < pedido) {
      avisoTabla = `Con ${p.filasTabla} filas la letra baja a ${cabe}`;
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto">
      <p className="text-[10px] font-extrabold uppercase tracking-widest text-[var(--oc-muted)]">
        Inspector · {b.tipo} <span className="font-normal">#{b.id}</span>
      </p>

      {/* Posición (hoja) o ancho (panel). */}
      {esHoja && b.caja && p.onCaja && (
        <div className="grid grid-cols-2 gap-2">
          <CampoInspector etiqueta="X (%)">
            <input
              type="number"
              min={0}
              max={98}
              value={b.caja.x}
              className={CLASE_IN}
              onChange={(e) => p.onCaja!({ ...b.caja!, x: Number(e.target.value) })}
            />
          </CampoInspector>
          <CampoInspector etiqueta="Y (%)">
            <input
              type="number"
              min={0}
              max={98}
              value={b.caja.y}
              className={CLASE_IN}
              onChange={(e) => p.onCaja!({ ...b.caja!, y: Number(e.target.value) })}
            />
          </CampoInspector>
          <CampoInspector etiqueta="Ancho (%)">
            <input
              type="number"
              min={2}
              max={100}
              value={b.caja.ancho}
              className={CLASE_IN}
              onChange={(e) => p.onCaja!({ ...b.caja!, ancho: Number(e.target.value) })}
            />
          </CampoInspector>
          <CampoInspector etiqueta="Alto (%)">
            <input
              type="number"
              min={2}
              max={100}
              value={b.caja.alto}
              className={CLASE_IN}
              onChange={(e) => p.onCaja!({ ...b.caja!, alto: Number(e.target.value) })}
            />
          </CampoInspector>
        </div>
      )}
      {!esHoja && b.columnas !== undefined && p.onColumnas && (
        <Fila>
          <span className={ETIQUETA}>Ancho</span>
          <div className="flex gap-1">
            {([12, 8, 6, 4] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => p.onColumnas!(c)}
                aria-pressed={b.columnas === c}
                className={`rounded-lg border px-2 py-1 text-[10px] font-extrabold ${
                  b.columnas === c
                    ? "border-[var(--oc-border-active)] bg-[var(--oc-input)] text-[var(--oc-text)]"
                    : "border-[var(--oc-border)] text-[var(--oc-muted)]"
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </Fila>
      )}

      {/* Estilo (decisión 12): lista cerrada. */}
      <div className="flex flex-col gap-2 border-t border-[var(--oc-border)] pt-2">
        <CampoInspector etiqueta="Tamaño">
          <select
            value={b.estilo.tamano ?? "md"}
            className={CLASE_IN}
            onChange={(e) => estilo({ tamano: e.target.value as EstiloBloque["tamano"] })}
          >
            {TAMAÑOS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </CampoInspector>
        <CampoInspector etiqueta="Peso">
          <select
            value={b.estilo.peso ?? "normal"}
            className={CLASE_IN}
            onChange={(e) => estilo({ peso: e.target.value as EstiloBloque["peso"] })}
          >
            {PESOS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </CampoInspector>
        <CampoInspector etiqueta="Alineación">
          <select
            value={b.estilo.alineacion ?? "izquierda"}
            className={CLASE_IN}
            onChange={(e) => estilo({ alineacion: e.target.value as EstiloBloque["alineacion"] })}
          >
            {ALINEACIONES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </CampoInspector>
        <Fila>
          <label className="flex items-center gap-1 text-[11px] font-bold text-[var(--oc-text)]">
            <input
              type="checkbox"
              checked={Boolean(b.estilo.mayusculas)}
              onChange={(e) => estilo({ mayusculas: e.target.checked })}
            />
            Mayúsculas
          </label>
          <label className="flex items-center gap-1 text-[11px] font-bold text-[var(--oc-text)]">
            <input
              type="checkbox"
              checked={Boolean(b.estilo.italica)}
              onChange={(e) => estilo({ italica: e.target.checked })}
            />
            Itálica
          </label>
        </Fila>
        <CampoInspector etiqueta={esHoja ? "Color (#rrggbb)" : "Color"}>
          {esHoja ? (
            <input
              type="text"
              placeholder="#1a2b3c"
              value={b.estilo.color ?? ""}
              className={CLASE_IN}
              onChange={(e) => {
                const v = e.target.value.trim();
                estilo({ color: v === "" ? undefined : v });
              }}
            />
          ) : (
            <select
              value={b.estilo.color ?? ""}
              className={CLASE_IN}
              onChange={(e) => estilo({ color: e.target.value === "" ? undefined : e.target.value })}
            >
              <option value="">—</option>
              {TOKENS_COLOR_PANEL.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          )}
        </CampoInspector>
        <CampoInspector etiqueta={esHoja ? "Fondo (#rrggbb)" : "Fondo"}>
          {esHoja ? (
            <input
              type="text"
              placeholder="#ffffff"
              value={b.estilo.fondo ?? ""}
              className={CLASE_IN}
              onChange={(e) => {
                const v = e.target.value.trim();
                estilo({ fondo: v === "" ? undefined : v });
              }}
            />
          ) : (
            <select
              value={b.estilo.fondo ?? ""}
              className={CLASE_IN}
              onChange={(e) => estilo({ fondo: e.target.value === "" ? undefined : e.target.value })}
            >
              <option value="">—</option>
              {TOKENS_COLOR_PANEL.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          )}
        </CampoInspector>
        <CampoInspector etiqueta="Borde">
          <select
            value={b.estilo.borde ?? "ninguno"}
            className={CLASE_IN}
            onChange={(e) => estilo({ borde: e.target.value as EstiloBloque["borde"] })}
          >
            {BORDES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </CampoInspector>
        <CampoInspector etiqueta="Relleno">
          <select
            value={b.estilo.relleno ?? "ninguno"}
            className={CLASE_IN}
            onChange={(e) => estilo({ relleno: e.target.value as EstiloBloque["relleno"] })}
          >
            {RELLENOS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </CampoInspector>
        {esHoja && (
          <CampoInspector etiqueta="Fuente">
            <select
              value={b.estilo.fuente ?? "sans"}
              className={CLASE_IN}
              onChange={(e) => estilo({ fuente: e.target.value as EstiloBloque["fuente"] })}
            >
              <option value="sans">sans (Arial)</option>
              <option value="serif">serif (Georgia)</option>
              <option value="mono">mono (Courier New)</option>
            </select>
          </CampoInspector>
        )}
        {/* Vista previa del estilo tal como se dibuja (mismo `estiloDeBloque`). */}
        <div
          className="rounded-xl border border-[var(--oc-border)] p-2"
          style={estiloDeBloque({ ...b.estilo, fondo: b.estilo.fondo }, p.superficie) as React.CSSProperties}
        >
          <span>Texto de ejemplo</span>
        </div>
      </div>

      {/* Opciones por tipo de bloque. */}
      <div className="flex flex-col gap-2 border-t border-[var(--oc-border)] pt-2">
        {(b.tipo === "texto" || b.tipo === "aviso_sin_notas") && (
          <>
            <CampoInspector etiqueta="Texto">
              <textarea
                rows={4}
                maxLength={600}
                value={textoDe("texto")}
                className={CLASE_IN}
                onChange={(e) => opciones({ texto: e.target.value })}
              />
            </CampoInspector>
            <CampoInspector etiqueta="Insertar campo">
              <select
                value=""
                className={CLASE_IN}
                onChange={(e) => {
                  const campo = e.target.value;
                  if (campo) opciones({ texto: `${textoDe("texto")}{${campo}}` });
                }}
              >
                <option value="">—</option>
                {CAMPOS_DE_VISTA[p.vista].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </CampoInspector>
          </>
        )}

        {b.tipo === "imagen" && (
          <>
            <CampoInspector etiqueta="Imagen">
              <select
                value={textoDe("archivo")}
                className={CLASE_IN}
                onChange={(e) => opciones({ archivo: e.target.value })}
              >
                {IMAGENES_PLANTILLA.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </CampoInspector>
            <CampoInspector etiqueta="Ajuste">
              <select
                value={textoDe("ajuste") || "contener"}
                className={CLASE_IN}
                onChange={(e) => opciones({ ajuste: e.target.value })}
              >
                <option value="contener">contener</option>
                <option value="cubrir">cubrir</option>
              </select>
            </CampoInspector>
          </>
        )}

        {b.tipo === "linea" && (
          <CampoInspector etiqueta="Orientación">
            <select
              value={textoDe("orientacion") || "horizontal"}
              className={CLASE_IN}
              onChange={(e) => opciones({ orientacion: e.target.value })}
            >
              <option value="horizontal">horizontal</option>
              {esHoja && <option value="vertical">vertical</option>}
            </select>
          </CampoInspector>
        )}

        {b.tipo === "datos_alumno" && (
          <>
            <CampoInspector etiqueta="Columnas">
              <select
                value={o.columnas === 1 ? "1" : "2"}
                className={CLASE_IN}
                onChange={(e) => opciones({ columnas: Number(e.target.value) })}
              >
                <option value="2">2</option>
                <option value="1">1</option>
              </select>
            </CampoInspector>
            {(["nombre", "numeroControl", "curp", "gradoGrupo", "carrera"] as const).map((c) => (
              <CampoInspector key={c} etiqueta={`Rótulo de ${c}`}>
                <input
                  type="text"
                  maxLength={40}
                  value={
                    o.rotulos && typeof o.rotulos === "object" && typeof (o.rotulos as Record<string, unknown>)[c] === "string"
                      ? ((o.rotulos as Record<string, string>)[c] ?? "")
                      : ""
                  }
                  className={CLASE_IN}
                  onChange={(e) => {
                    const prev = o.rotulos && typeof o.rotulos === "object" ? { ...(o.rotulos as Record<string, string>) } : {};
                    if (e.target.value === "") delete prev[c];
                    else prev[c] = e.target.value;
                    opciones({ rotulos: prev });
                  }}
                />
              </CampoInspector>
            ))}
          </>
        )}

        {b.tipo === "tabla_materias" && (
          <>
            {(
              [
                ["rotuloMateria", "Rótulo de materia"],
                ["rotuloCalificacion", "Rótulo de calificación"],
                ["rotuloPromedio", "Rótulo del promedio"],
                ["rotuloAsistencia", "Rótulo de asistencia"],
                ["textoSinMaterias", "Texto sin materias"],
              ] as const
            ).map(([clave, etiqueta]) => (
              <CampoInspector key={clave} etiqueta={etiqueta}>
                <input
                  type="text"
                  maxLength={60}
                  value={textoDe(clave)}
                  className={CLASE_IN}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === "") {
                      const copia = { ...o };
                      delete copia[clave];
                      p.onOpciones(copia);
                    } else opciones({ [clave]: v });
                  }}
                />
              </CampoInspector>
            ))}
            <label className="flex items-center gap-1 text-[11px] font-bold text-[var(--oc-text)]">
              <input
                type="checkbox"
                checked={bandera("mostrarPromedio", true)}
                onChange={(e) => opciones({ mostrarPromedio: e.target.checked })}
              />
              Promedio general
            </label>
            <label className="flex items-center gap-1 text-[11px] font-bold text-[var(--oc-text)]">
              <input
                type="checkbox"
                checked={bandera("mostrarAsistencia", true)}
                onChange={(e) => opciones({ mostrarAsistencia: e.target.checked })}
              />
              Asistencia
            </label>
            {avisoTabla && (
              <p className="text-[10px] font-semibold text-[var(--oc-warn-text)]" role="status">
                {avisoTabla}
              </p>
            )}
          </>
        )}

        {b.tipo === "tabla_registro" && (
          <>
            {(
              [
                ["rotuloMateria", "Rótulo de materia"],
                ["rotuloPromedio", "Rótulo del promedio"],
                ["rotuloPromedioGeneral", "Rótulo del promedio general"],
                ["textoSinNotas", "Texto sin notas"],
              ] as const
            ).map(([clave, etiqueta]) => (
              <CampoInspector key={clave} etiqueta={etiqueta}>
                <input
                  type="text"
                  maxLength={60}
                  value={textoDe(clave)}
                  className={CLASE_IN}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === "") {
                      const copia = { ...o };
                      delete copia[clave];
                      p.onOpciones(copia);
                    } else opciones({ [clave]: v });
                  }}
                />
              </CampoInspector>
            ))}
            <label className="flex items-center gap-1 text-[11px] font-bold text-[var(--oc-text)]">
              <input
                type="checkbox"
                checked={bandera("mostrarPromedioGeneral", true)}
                onChange={(e) => opciones({ mostrarPromedioGeneral: e.target.checked })}
              />
              Promedio general
            </label>
            {avisoTabla && (
              <p className="text-[10px] font-semibold text-[var(--oc-warn-text)]" role="status">
                {avisoTabla}
              </p>
            )}
          </>
        )}

        {b.tipo === "tabla_socioemocional" && (
          <label className="flex items-center gap-1 text-[11px] font-bold text-[var(--oc-text)]">
            <input
              type="checkbox"
              checked={bandera("mostrarMarca", true)}
              onChange={(e) => opciones({ mostrarMarca: e.target.checked })}
            />
            Marca «(no promedia)»
          </label>
        )}

        {(b.tipo === "actividades" || b.tipo === "evaluaciones" || b.tipo === "resultado") && (
          <>
            <CampoInspector etiqueta="Título">
              <input
                type="text"
                maxLength={60}
                value={textoDe("titulo")}
                className={CLASE_IN}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === "") {
                    const copia = { ...o };
                    delete copia.titulo;
                    p.onOpciones(copia);
                  } else opciones({ titulo: v });
                }}
              />
            </CampoInspector>
            <CampoInspector etiqueta="Presentación">
              <select
                value={textoDe("presentacion") || "tarjetas"}
                className={CLASE_IN}
                onChange={(e) => opciones({ presentacion: e.target.value })}
              >
                <option value="tarjetas">tarjetas</option>
                <option value="lista">lista</option>
                <option value="tabla">tabla</option>
              </select>
            </CampoInspector>
            {b.tipo === "resultado" && (
              <>
                <label className="flex items-center gap-1 text-[11px] font-bold text-[var(--oc-text)]">
                  <input
                    type="checkbox"
                    checked={bandera("mostrarPromedio", true)}
                    onChange={(e) => opciones({ mostrarPromedio: e.target.checked })}
                  />
                  Mostrar promedio
                </label>
                <label className="flex items-center gap-1 text-[11px] font-bold text-[var(--oc-text)]">
                  <input
                    type="checkbox"
                    checked={bandera("mostrarFinal", true)}
                    onChange={(e) => opciones({ mostrarFinal: e.target.checked })}
                  />
                  Mostrar final
                </label>
              </>
            )}
          </>
        )}

        {b.tipo === "promedio_calculado" && (
          <>
            <CampoInspector etiqueta="Título">
              <input
                type="text"
                maxLength={60}
                value={textoDe("titulo")}
                className={CLASE_IN}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === "") {
                    const copia = { ...o };
                    delete copia.titulo;
                    p.onOpciones(copia);
                  } else opciones({ titulo: v });
                }}
              />
            </CampoInspector>
            <CampoInspector etiqueta="Nota (texto, con {campo})">
              <input
                type="text"
                maxLength={60}
                value={textoDe("nota")}
                className={CLASE_IN}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === "") {
                    const copia = { ...o };
                    delete copia.nota;
                    p.onOpciones(copia);
                  } else opciones({ nota: v });
                }}
              />
            </CampoInspector>
          </>
        )}

        {(b.tipo === "resumen" || b.tipo === "desglose_parciales" || b.tipo === "detalle_dia") && (
          <>
            <CampoInspector etiqueta="Título">
              <input
                type="text"
                maxLength={60}
                value={textoDe("titulo")}
                className={CLASE_IN}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === "") {
                    const copia = { ...o };
                    delete copia.titulo;
                    p.onOpciones(copia);
                  } else opciones({ titulo: v });
                }}
              />
            </CampoInspector>
            {b.tipo === "resumen" && (
              <label className="flex items-center gap-1 text-[11px] font-bold text-[var(--oc-text)]">
                <input
                  type="checkbox"
                  checked={bandera("mostrarConteos", true)}
                  onChange={(e) => opciones({ mostrarConteos: e.target.checked })}
                />
                Mostrar conteos por color
              </label>
            )}
          </>
        )}

        {b.tipo === "espacio" && (
          <p className="text-[11px] font-semibold text-[var(--oc-muted)]">
            Este bloque no tiene opciones: reserva espacio.
          </p>
        )}
        {(b.tipo === "leyenda" || b.tipo === "leyenda_colores" || b.tipo === "calendario_mensual") && (
          <p className="text-[11px] font-semibold text-[var(--oc-muted)]">
            Este bloque no se edita: sus textos y colores los pone la vista.
          </p>
        )}
      </div>
    </div>
  );
}
