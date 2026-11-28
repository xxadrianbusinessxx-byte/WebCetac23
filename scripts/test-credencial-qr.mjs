// test-credencial-qr.mjs — suite del módulo puro de la clave del QR (PROMPT AE, Parte B).
//
// QUÉ MIDE: forma de la clave, dígito verificador (un error de un carácter y una
//   transposición de vecinos se detectan), normalización de lo tecleado, el plan
//   de credenciales faltantes y la unicidad de 10 000 claves aleatorias.
// QUÉ ESCRIBE: nada.
// CÓMO SE EJECUTA: node scripts/test-credencial-qr.mjs
import { webcrypto } from "node:crypto";
import {
  ALFABETO_CROCKFORD,
  PATRON_CLAVE,
  calcularVerificador,
  claveDesdeValores,
  normalizarClave,
  planCredencialesFaltantes,
  rotuloGrupoCredencial,
  validarClave,
} from "../lib/escolar/alumno/credencial-qr-puro.ts";

let pasos = 0;
let fallos = 0;
function ok(cond, msg) {
  if (cond) {
    pasos++;
    console.log(`  OK ${msg}`);
  } else {
    fallos++;
    console.log(`  FALLO ${msg}`);
  }
}
const seccion = (t) => console.log(`\n${t}`);

seccion("Forma de la clave");
const k = claveDesdeValores([7, 19, 23, 2, 20, 9, 29, 10]);
ok(PATRON_CLAVE.test(k), `la clave cumple el patrón del CHECK (${k})`);
ok(k.length === 13, "13 caracteres: C23- + 8 + verificador");
ok(validarClave(k), "validarClave la acepta");
ok(claveDesdeValores([7, 19, 23, 2, 20, 9, 29, 10]) === k, "mismos valores, misma clave (determinista)");
ok(!/[ILOU]/.test(k.slice(4)), "sin I, L, O ni U");
ok(ALFABETO_CROCKFORD.length === 32, "alfabeto de 32 símbolos");

seccion("Dígito verificador");
const cuerpo = k.slice(4, 12);
let detectaUno = true;
for (let i = 0; i < cuerpo.length; i++) {
  for (const ch of ALFABETO_CROCKFORD) {
    if (ch === cuerpo[i]) continue;
    const malo = cuerpo.slice(0, i) + ch + cuerpo.slice(i + 1);
    if (calcularVerificador(malo) === k[12]) detectaUno = false;
  }
}
ok(detectaUno, "cambiar cualquier carácter cambia el verificador");
let detectaTrans = true;
for (let i = 0; i < cuerpo.length - 1; i++) {
  if (cuerpo[i] === cuerpo[i + 1]) continue;
  const t = cuerpo.slice(0, i) + cuerpo[i + 1] + cuerpo[i] + cuerpo.slice(i + 2);
  if (calcularVerificador(t) === k[12]) detectaTrans = false;
}
ok(detectaTrans, "intercambiar dos vecinos cambia el verificador");
ok(normalizarClave(`${k.slice(0, 12)}${k[12] === "0" ? "1" : "0"}`) === null, "verificador equivocado → null");

seccion("Normalización de lo tecleado o escaneado");
ok(normalizarClave(k) === k, "la canónica queda igual");
ok(normalizarClave(k.toLowerCase()) === k, "minúsculas");
ok(normalizarClave(` ${k} \n`) === k, "espacios y saltos de línea");
ok(normalizarClave(k.replace("-", "")) === k, "sin guion");
ok(normalizarClave(k.slice(4)) === k, "sin prefijo");
ok(normalizarClave(k.slice(4, 8) + " " + k.slice(8)) === k, "con espacio en medio");
const conCero = claveDesdeValores([0, 1, 0, 1, 0, 1, 0, 1]);
ok(normalizarClave(conCero.replace(/0/g, "O").replace(/1/g, "I")) === conCero, "O→0 e I→1");
ok(normalizarClave(conCero.replace(/1/g, "l")) === conCero, "l→1");
ok(normalizarClave("") === null, "vacío → null");
ok(normalizarClave("C23-1234") === null, "demasiado corta → null");
ok(normalizarClave("https://ejemplo.com") === null, "un QR ajeno → null");
ok(normalizarClave("GOAJ850101HDFRRN09") === null, "una CURP → null");
ok(normalizarClave(null) === null, "no texto → null");

seccion("Plan de credenciales faltantes");
let n = 0;
const fijas = ["C23-AAAAAAAA", "C23-BBBBBBBB", "C23-CCCCCCCC"].map((p) => p + calcularVerificador(p.slice(4)));
const gen = () => fijas[n++ % fijas.length];
const plan = planCredencialesFaltantes(
  ["curp1", "CURP2", "CURP2", " curp3 ", ""],
  new Set(["CURP3"]),
  new Set([fijas[0]]),
  gen,
);
ok(plan.length === 2, "solo los que no tienen: CURP1 y CURP2 (sin duplicados, sin vacío)");
ok(plan.every((p) => p.curp === p.curp.toUpperCase()), "CURP en mayúsculas");
ok(!plan.some((p) => p.clave === fijas[0]), "no reutiliza una clave existente");
ok(new Set(plan.map((p) => p.clave)).size === plan.length, "claves distintas entre sí");

seccion("Unicidad con aleatoriedad real");
const muchas = new Set();
const buf = new Uint8Array(8);
for (let i = 0; i < 10000; i++) {
  webcrypto.getRandomValues(buf);
  muchas.add(claveDesdeValores(buf));
}
ok(muchas.size === 10000, "10 000 claves aleatorias, 10 000 distintas");
ok([...muchas].every((c) => validarClave(c)), "las 10 000 son válidas");

seccion("Rótulo del grupo");
ok(rotuloGrupoCredencial("1RO", "A", "RH") === "1RO A · RH", "con carrera");
ok(rotuloGrupoCredencial("1RO", "A", null) === "1RO A", "sin carrera");
ok(rotuloGrupoCredencial(null, null, null) === "", "sin nada");

console.log(`\nResultado: ${pasos} pasadas, ${fallos} fallidas`);
if (fallos > 0) process.exit(1);
