/**
 * credencial-qr-puro.ts — MÓDULO PURO. La clave que lleva el QR de la credencial
 * del alumno (PROMPT AE, decisión 2).
 *
 * Forma: `C23-` + 8 caracteres de base32 de Crockford + 1 dígito verificador
 * del mismo alfabeto. Ejemplo: `C23-7KQ2M9XA4`.
 *
 * ── Por qué así ──────────────────────────────────────────────────────────────
 *   · OPACA: no lleva la CURP. Una CURP en un QR impreso es un dato personal que
 *     cualquiera fotografía, y se puede adivinar. La clave se resuelve a CURP solo
 *     en el servidor (`credencial-qr.ts`).
 *   · CORTA y en mayúsculas: el QR usa el modo alfanumérico, versión 1 (21×21).
 *     Menos módulos = módulos más grandes = se lee desde más lejos y varios a la vez.
 *   · Crockford quita I, L, O y U: al capturarla a mano no hay 0/O ni 1/I/L que
 *     confundir (y si alguien los escribe, `normalizarClave` los corrige).
 *   · VERIFICADOR Luhn mod 32: detecta cualquier error de un solo carácter y
 *     cualquier transposición de dos vecinos. Una lectura parcial o una clave mal
 *     tecleada se rechaza aquí, sin ir a la base.
 *
 * Sin I/O: la aleatoriedad llega de fuera (`claveDesdeValores`), así que se
 * puede probar con valores fijos (`scripts/test-credencial-qr.mjs`).
 */

/** Alfabeto base32 de Crockford: sin I, L, O ni U. */
export const ALFABETO_CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export const PREFIJO_CLAVE = "C23-";

/** Caracteres aleatorios del cuerpo (sin prefijo ni verificador). 32^8 ≈ 1.1 billones. */
export const LARGO_CUERPO = 8;

/** Patrón completo, el mismo del CHECK de `alumno_credenciales.clave`. */
export const PATRON_CLAVE = /^C23-[0-9A-HJKMNP-TV-Z]{9}$/;

const N = ALFABETO_CROCKFORD.length;

/** Dígito verificador Luhn mod N sobre el cuerpo. */
export function calcularVerificador(cuerpo: string): string {
  let factor = 2;
  let suma = 0;
  for (let i = cuerpo.length - 1; i >= 0; i--) {
    const punto = ALFABETO_CROCKFORD.indexOf(cuerpo[i]!);
    if (punto < 0) throw new Error(`Carácter fuera del alfabeto: ${cuerpo[i]}`);
    let sumando = factor * punto;
    factor = factor === 2 ? 1 : 2;
    sumando = Math.floor(sumando / N) + (sumando % N);
    suma += sumando;
  }
  const resto = suma % N;
  return ALFABETO_CROCKFORD[(N - resto) % N]!;
}

/**
 * Arma una clave a partir de 8 valores aleatorios (cualquier entero ≥ 0; se usa
 * su residuo mod 32). Quien llama pone la aleatoriedad: `crypto.getRandomValues`.
 */
export function claveDesdeValores(valores: ArrayLike<number>): string {
  if (valores.length < LARGO_CUERPO) {
    throw new Error(`Se necesitan ${LARGO_CUERPO} valores aleatorios.`);
  }
  let cuerpo = "";
  for (let i = 0; i < LARGO_CUERPO; i++) {
    cuerpo += ALFABETO_CROCKFORD[Math.abs(Math.trunc(valores[i]!)) % N];
  }
  return `${PREFIJO_CLAVE}${cuerpo}${calcularVerificador(cuerpo)}`;
}

/**
 * Lo que llegue —del escáner o tecleado— a la forma canónica, o `null` si no es
 * una clave válida. Acepta minúsculas, espacios, sin guion o sin prefijo, y
 * corrige O→0, I/L→1 (regla de Crockford). Comprueba el verificador.
 */
export function normalizarClave(entrada: string): string | null {
  if (typeof entrada !== "string") return null;
  let t = entrada.toUpperCase().replace(/[\s\-_.]/g, "");
  if (t.startsWith("C23")) t = t.slice(3);
  t = t.replace(/O/g, "0").replace(/[IL]/g, "1");
  if (t.length !== LARGO_CUERPO + 1) return null;
  for (const ch of t) {
    if (!ALFABETO_CROCKFORD.includes(ch)) return null;
  }
  const cuerpo = t.slice(0, LARGO_CUERPO);
  if (calcularVerificador(cuerpo) !== t[LARGO_CUERPO]) return null;
  return `${PREFIJO_CLAVE}${t}`;
}

/** ¿Es una clave canónica válida (forma + verificador)? */
export function validarClave(clave: string): boolean {
  return PATRON_CLAVE.test(clave) && normalizarClave(clave) === clave;
}

/**
 * Plan de credenciales que faltan: por cada CURP sin credencial activa, una clave
 * nueva que no choque con las existentes ni entre sí. `generar` produce una clave
 * candidata (en producción, `claveDesdeValores` con `crypto.getRandomValues`).
 */
export function planCredencialesFaltantes(
  curps: readonly string[],
  conCredencial: ReadonlySet<string>,
  clavesExistentes: ReadonlySet<string>,
  generar: () => string,
): { curp: string; clave: string }[] {
  const usadas = new Set(clavesExistentes);
  const vistas = new Set<string>();
  const plan: { curp: string; clave: string }[] = [];
  for (const bruta of curps) {
    const curp = bruta.trim().toUpperCase();
    if (!curp || conCredencial.has(curp) || vistas.has(curp)) continue;
    vistas.add(curp);
    let clave = generar();
    // Colisión astronómicamente rara (32^8); se reintenta sin límite práctico.
    for (let intento = 0; usadas.has(clave) && intento < 20; intento++) clave = generar();
    usadas.add(clave);
    plan.push({ curp, clave });
  }
  return plan;
}

/** Texto de grado y grupo para la credencial: «1RO A · RH». */
export function rotuloGrupoCredencial(
  grado: string | null,
  grupo: string | null,
  carrera: string | null,
): string {
  const base = [grado, grupo].map((x) => (x ?? "").trim()).filter(Boolean).join(" ");
  const c = (carrera ?? "").trim();
  return c ? `${base} · ${c}` : base;
}
