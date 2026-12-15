/**
 * metricas-puro.mjs — la lógica de las métricas de rendimiento (PROMPT AJ), sin I/O.
 *
 * QUÉ HACE: valida `docs/sistema/metricas.json` y las mediciones (`medicion/1`),
 *   convierte la salida de `fase11-perfil.mjs` / `fase11-carga.mjs` en una medición
 *   y compara la medición más reciente de cada métrica con su umbral.
 * QUÉ ESCRIBE: nada. No lee archivos, ni la red, ni el reloj: todo entra por
 *   argumento. Lo usan `gen-medicion.mjs` (escribe) y `verificar-metricas.mjs`
 *   (lee); lo prueba `test-metricas.mjs`.
 * CÓMO SE EJECUTA: no se ejecuta solo.
 *
 * Por qué un módulo aparte: el esquema de una medición lo conocen el que la escribe y
 * el que la juzga. Si cada uno lo validara a su manera habría dos definiciones de lo
 * mismo (R6) y la primera medición que una aceptara y la otra no rompería el CI.
 */

export const ESQUEMA = "medicion/1";
/** Un trinquete que mejora más que esto sobre su umbral pide que se apriete. */
export const MARGEN_APRETAR = 0.05;
/** Retraso del bucle de eventos por encima del cual la máquina de carga fue el cuello (lo dice `fase11-carga.mjs`). */
export const LAG_MAX_MS = 200;
/** `fase11-carga.mjs` detiene la escalera cuando un escalón pasa de este porcentaje de pasos fallidos. */
export const FRENO_TASA_FALLO = 0.05;
export const PATRON_ARCHIVO = /^(\d{4}-\d{2}-\d{2})_(\d{4})_([a-z]+)\.json$/;

const CALCULOS = { perfil: ["suma_viajes"], carga: ["capacidad", "pct_sesiones_completas"] };
const esObjeto = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const esNumero = (x) => typeof x === "number" && Number.isFinite(x);
const redondear1 = (x) => Math.round(x * 10) / 10;

// ── metricas.json ───────────────────────────────────────────────────────────

/** Valida la fuente única. Devuelve los errores (vacío = bien formada). */
export function validarMetricas(doc) {
  const errores = [];
  if (!esObjeto(doc)) return ["metricas.json no es un objeto"];
  const instrumentos = doc.instrumentos;
  if (!esObjeto(instrumentos) || Object.keys(instrumentos).length === 0) {
    errores.push("falta «instrumentos» (objeto con al menos uno)");
  } else {
    for (const [id, inst] of Object.entries(instrumentos)) {
      if (!/^[a-z]+$/.test(id)) errores.push(`instrumento «${id}»: el id va en minúsculas sin signos (da nombre al archivo)`);
      if (!esObjeto(inst)) { errores.push(`instrumento «${id}» no es un objeto`); continue; }
      if (!(inst.tipo in CALCULOS)) errores.push(`instrumento «${id}»: tipo debe ser perfil | carga`);
      if (typeof inst.comando !== "string" || !inst.comando.trim()) errores.push(`instrumento «${id}»: falta el comando`);
      if (!esObjeto(inst.exige)) errores.push(`instrumento «${id}»: «exige» debe ser un objeto`);
      if (inst.tipo === "carga") {
        const n = inst.niveles;
        const ok = Array.isArray(n) && n.length > 0 && n.every((x, i) => Number.isInteger(x) && x > 0 && (i === 0 || x > n[i - 1]));
        if (!ok) errores.push(`instrumento «${id}»: «niveles» debe ser una lista creciente de enteros positivos`);
      }
    }
  }
  if (!Array.isArray(doc.metricas) || doc.metricas.length === 0) {
    errores.push("falta «metricas» (lista con al menos una)");
    return errores;
  }
  const vistos = new Set();
  for (const m of doc.metricas) {
    const id = m?.id;
    if (typeof id !== "string" || !/^[a-z0-9_]+$/.test(id)) { errores.push(`métrica con id inválido: ${JSON.stringify(id)}`); continue; }
    if (vistos.has(id)) errores.push(`«${id}» está repetida`);
    vistos.add(id);
    for (const campo of ["titulo", "unidad", "referencia"]) {
      if (typeof m[campo] !== "string" || !m[campo].trim()) errores.push(`«${id}»: falta ${campo}`);
    }
    if (m.peor_si !== "sube" && m.peor_si !== "baja") errores.push(`«${id}»: peor_si debe ser sube | baja`);
    if (m.tipo !== "dura" && m.tipo !== "trinquete") errores.push(`«${id}»: tipo debe ser dura | trinquete`);
    if (m.umbral !== null && !esNumero(m.umbral)) errores.push(`«${id}»: umbral debe ser un número o null`);
    if (!Number.isInteger(m.vigencia_commits) || m.vigencia_commits <= 0) errores.push(`«${id}»: vigencia_commits debe ser un entero positivo`);
    const inst = esObjeto(instrumentos) ? instrumentos[m.instrumento] : undefined;
    if (!esObjeto(inst)) { errores.push(`«${id}»: el instrumento «${m.instrumento}» no está declarado`); continue; }
    if (!(CALCULOS[inst.tipo] ?? []).includes(m.calculo)) {
      errores.push(`«${id}»: el cálculo «${m.calculo}» no vale para un instrumento de tipo ${inst.tipo}`);
    }
    if (m.calculo === "suma_viajes") {
      const e = m.escenarios;
      if (!Array.isArray(e) || e.length === 0 || !e.every((x) => typeof x === "string" && x)) {
        errores.push(`«${id}»: suma_viajes necesita «escenarios» (lista de ids de fase11-escenarios.mjs)`);
      }
    }
  }
  return errores;
}

// ── Salida de un instrumento → medición ─────────────────────────────────────

/** Nombre del archivo de una medición: fecha UTC de la salida, no la de hoy. */
export function nombreMedicion(fechaIso, instrumento) {
  const d = new Date(fechaIso);
  if (typeof fechaIso !== "string" || Number.isNaN(d.getTime())) return null;
  const iso = d.toISOString();
  return `${iso.slice(0, 10)}_${iso.slice(11, 13)}${iso.slice(14, 16)}_${instrumento}.json`;
}

function errorDeExige(inst, salida) {
  for (const [k, v] of Object.entries(inst.exige)) {
    if (salida[k] !== v) return `el parámetro «${k}» vale ${JSON.stringify(salida[k])} y el instrumento exige ${JSON.stringify(v)}: no es comparable`;
  }
  return null;
}

function valoresPerfil(metricas, salida) {
  const valores = {};
  const detalle = {};
  for (const m of metricas) {
    let suma = 0;
    for (const esc of m.escenarios) {
      const filas = salida.escenarios?.[esc];
      if (!Array.isArray(filas) || filas.length === 0) return { error: `falta el escenario «${esc}» en la salida (¿se corrió con --solo distinto?)` };
      for (const f of filas) {
        const conError = Object.keys(f.resultados ?? {}).find((k) => k.startsWith("ERROR"));
        if (conError) return { error: `el paso «${f.paso}» dio «${conError}»: una medición con errores no es comparable` };
        if (!esNumero(f.viajesSupabase)) return { error: `el paso «${f.paso}» no trae viajesSupabase numérico` };
        suma += f.viajesSupabase;
        detalle[f.paso] = redondear1(f.viajesSupabase);
      }
    }
    valores[m.id] = redondear1(suma);
  }
  return { valores, detalle };
}

function valoresCarga(metricas, inst, salida) {
  const niveles = salida.niveles;
  if (!Array.isArray(niveles) || niveles.length === 0) return { error: "la salida no trae escalones («niveles»)" };
  if (niveles.length > inst.niveles.length) return { error: `la salida trae ${niveles.length} escalones y el instrumento prevé ${inst.niveles.length}` };
  for (const [i, n] of niveles.entries()) {
    if (n.usuarios !== inst.niveles[i]) return { error: `el escalón ${i + 1} es de ${n.usuarios} usuarios y el instrumento prevé ${inst.niveles[i]}` };
    for (const campo of ["sesiones", "sesionesConFallo", "pasosFallo", "tasaFallo", "lagP99MaxMs"]) {
      if (!esNumero(n[campo])) return { error: `el escalón de ${n.usuarios} no trae «${campo}» numérico` };
    }
    if (n.lagP99MaxMs > LAG_MAX_MS) {
      return { error: `en el escalón de ${n.usuarios} la máquina de carga saturó (retraso del bucle ${Math.round(n.lagP99MaxMs)} ms > ${LAG_MAX_MS}): cifras infladas` };
    }
  }
  const ultimo = niveles.at(-1);
  if (niveles.length < inst.niveles.length && ultimo.tasaFallo <= FRENO_TASA_FALLO) {
    return { error: `la carga terminó en ${ultimo.usuarios} sin frenarse por fallos: incompleta, no es comparable` };
  }
  const valores = {};
  for (const m of metricas) {
    if (m.calculo === "capacidad") {
      let cap = 0;
      for (const n of niveles) {
        if (n.pasosFallo === 0 && n.sesionesConFallo === 0) cap = n.usuarios;
        else break;
      }
      valores[m.id] = cap;
    } else if (m.calculo === "pct_sesiones_completas") {
      if (ultimo.sesiones <= 0) return { error: `el escalón de ${ultimo.usuarios} no completó ninguna sesión que contar` };
      valores[m.id] = redondear1(((ultimo.sesiones - ultimo.sesionesConFallo) / ultimo.sesiones) * 100);
    }
  }
  const detalle = niveles.map((n) => ({
    usuarios: n.usuarios,
    sesiones: n.sesiones,
    completas: n.sesiones - n.sesionesConFallo,
    pasosFallo: n.pasosFallo,
    lagP99MaxMs: Math.round(n.lagP99MaxMs),
  }));
  return { valores, detalle };
}

/**
 * Convierte la salida (`--salida=x.json`) de un instrumento en una medición.
 * `doc` ya validado con `validarMetricas`. Devuelve `{ error }` o `{ nombre, medicion }`.
 */
export function medicionDesdeSalida({ doc, instrumento, salida, origen }) {
  const inst = doc.instrumentos?.[instrumento];
  if (!esObjeto(inst)) return { error: `el instrumento «${instrumento}» no está en metricas.json` };
  if (!esObjeto(salida)) return { error: "la salida no es un objeto JSON" };
  const nombre = nombreMedicion(salida.fecha, instrumento);
  if (!nombre) return { error: "la salida no trae una «fecha» ISO válida" };
  const e = errorDeExige(inst, salida);
  if (e) return { error: e };
  const metricas = doc.metricas.filter((m) => m.instrumento === instrumento);
  if (metricas.length === 0) return { error: `ninguna métrica usa el instrumento «${instrumento}»` };

  const r = inst.tipo === "perfil" ? valoresPerfil(metricas, salida) : valoresCarga(metricas, inst, salida);
  if (r.error) return { error: r.error };

  const parametros = inst.tipo === "perfil"
    ? { sujetos: salida.sujetos, runs: salida.runs, escenarios: Object.keys(salida.escenarios ?? {}) }
    : {
        procesos: salida.procesos, rampa: salida.rampa, pausa: salida.pausa, timeoutMs: salida.timeoutMs,
        cloudinaryMs: salida.cloudinaryMs, niveles: salida.niveles.map((n) => n.usuarios),
      };
  return {
    nombre,
    medicion: {
      esquema: ESQUEMA,
      instrumento,
      fecha: new Date(salida.fecha).toISOString(),
      comando: inst.comando,
      origen,
      parametros,
      valores: r.valores,
      detalle: r.detalle,
    },
  };
}

// ── Mediciones guardadas ────────────────────────────────────────────────────

/** Errores de una medición guardada frente a la fuente única (vacío = válida). */
export function validarMedicion(nombre, med, doc) {
  const errores = [];
  const m = PATRON_ARCHIVO.exec(nombre);
  if (!m) errores.push(`${nombre}: el nombre debe ser AAAA-MM-DD_HHMM_<instrumento>.json`);
  if (!esObjeto(med)) return [...errores, `${nombre}: no es un objeto JSON`];
  if (med.esquema !== ESQUEMA) errores.push(`${nombre}: esquema ${JSON.stringify(med.esquema)}, se espera «${ESQUEMA}»`);
  if (typeof med.comando !== "string" || !med.comando.trim()) errores.push(`${nombre}: no dice qué comando la produjo`);
  if (!esObjeto(doc.instrumentos?.[med.instrumento])) errores.push(`${nombre}: el instrumento «${med.instrumento}» no está declarado`);
  if (m && m[3] !== med.instrumento) errores.push(`${nombre}: el nombre dice «${m[3]}» y el contenido «${med.instrumento}»`);
  if (typeof med.fecha !== "string" || Number.isNaN(new Date(med.fecha).getTime())) errores.push(`${nombre}: «fecha» no es ISO`);
  if (!esObjeto(med.valores) || Object.keys(med.valores).length === 0) {
    errores.push(`${nombre}: no trae «valores»`);
    return errores;
  }
  const porId = new Map(doc.metricas.map((x) => [x.id, x]));
  for (const [clave, valor] of Object.entries(med.valores)) {
    const metrica = porId.get(clave);
    if (!metrica) errores.push(`${nombre}: «${clave}» no está declarada en metricas.json`);
    else if (metrica.instrumento !== med.instrumento) errores.push(`${nombre}: «${clave}» se mide con «${metrica.instrumento}», no con «${med.instrumento}»`);
    if (!esNumero(valor)) errores.push(`${nombre}: «${clave}» no es un número`);
  }
  return errores;
}

export function viola(valor, umbral, peorSi) {
  return peorSi === "sube" ? valor > umbral : valor < umbral;
}

export function mejoroDeMas(valor, umbral, peorSi) {
  if (umbral === 0) return false;
  const cambio = peorSi === "sube" ? (umbral - valor) / Math.abs(umbral) : (valor - umbral) / Math.abs(umbral);
  return cambio > MARGEN_APRETAR;
}

/**
 * Compara la medición más reciente de cada métrica con su umbral.
 *   doc         metricas.json (si es inválido, M0 falla y no se juzga nada más)
 *   mediciones  [{ nombre, med }]: lo leído de docs/sistema/mediciones/ (med = null si no era JSON)
 *   vigencia    nombre → commits que tocan lib/ o app/ desde que se agregó (null = sin git)
 * Devuelve { filas: [{ id, titulo, estado: ok|aviso|falla, detalle, errores? }], fallos, avisos }.
 */
export function evaluar({ doc, mediciones, vigencia = () => null }) {
  const filas = [];
  const erroresDoc = validarMetricas(doc);
  const errores = [...erroresDoc];
  const validas = [];
  if (erroresDoc.length === 0) {
    for (const { nombre, med } of mediciones) {
      if (med === null) { errores.push(`${nombre}: no es JSON válido`); continue; }
      const e = validarMedicion(nombre, med, doc);
      if (e.length) errores.push(...e);
      else validas.push({ nombre, med });
    }
  }
  filas.push({
    id: "M0",
    titulo: "metricas.json bien formado y mediciones válidas",
    estado: errores.length ? "falla" : "ok",
    detalle: errores.length ? `${errores.length} error(es)` : `${doc?.metricas?.length ?? 0} métricas · ${validas.length} mediciones`,
    errores,
  });
  if (erroresDoc.length === 0) {
    validas.sort((a, b) => a.nombre.localeCompare(b.nombre));
    for (const m of doc.metricas) {
      const ultima = validas.filter((x) => m.id in x.med.valores).at(-1);
      const unidad = m.unidad ? ` ${m.unidad}` : "";
      let estado;
      let detalle;
      if (!ultima) {
        estado = "aviso";
        detalle = `sin medición en docs/sistema/mediciones/${m.umbral === null ? " ni umbral" : ` (umbral ${m.umbral}${unidad})`}; última cifra conocida: ${m.referencia}`;
      } else {
        const valor = ultima.med.valores[m.id];
        if (m.umbral === null) {
          estado = "aviso";
          detalle = `${valor}${unidad} (${ultima.nombre}); sin umbral: la persona fija la meta`;
        } else if (viola(valor, m.umbral, m.peor_si)) {
          estado = "falla";
          detalle = `${valor}${unidad} viola el umbral ${m.umbral} (peor si ${m.peor_si}) · ${ultima.nombre}`;
        } else if (m.tipo === "trinquete" && mejoroDeMas(valor, m.umbral, m.peor_si)) {
          estado = "aviso";
          detalle = `${valor}${unidad} mejoró más de ${MARGEN_APRETAR * 100} % sobre el umbral ${m.umbral}: apriétalo · ${ultima.nombre}`;
        } else {
          estado = "ok";
          detalle = `${valor}${unidad} · umbral ${m.umbral} · ${ultima.nombre}`;
        }
        const n = vigencia(ultima.nombre);
        if (n !== null && n > m.vigencia_commits) {
          if (estado === "ok") estado = "aviso";
          detalle += ` · medición vieja: ${n} commits en lib/ o app/ desde que se guardó (máximo ${m.vigencia_commits}); vuelve a medir`;
        }
      }
      filas.push({ id: m.id, titulo: m.titulo, estado, detalle });
    }
  }
  return {
    filas,
    fallos: filas.filter((f) => f.estado === "falla").length,
    avisos: filas.filter((f) => f.estado === "aviso").length,
  };
}
