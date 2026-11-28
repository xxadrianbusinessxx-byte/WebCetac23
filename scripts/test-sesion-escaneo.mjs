// test-sesion-escaneo.mjs — suite del módulo puro de la sesión de escaneo (PROMPT AE, Parte E2).
//
// QUÉ MIDE: la clasificación de cada QR (nuevo, repetido, de otro grupo, un
//   fuera de escuela que regresa, desconocido), el resumen al terminar
//   (faltantes y fuera de escuela aparte), lo que se sube (solo claves) y el
//   selector de días y bloques.
// QUÉ ESCRIBE: nada.
// CÓMO SE EJECUTA: node scripts/test-sesion-escaneo.mjs
import { claveDesdeValores } from "../lib/escolar/alumno/credencial-qr-puro.ts";
import {
  ESTADO_INICIAL,
  bloquesDeFecha,
  cargaDeSubida,
  fechasDisponibles,
  indicePorClave,
  registrarLectura,
  resumenEscaneo,
} from "../lib/escolar/asistencia/sesion-escaneo-puro.ts";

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

const k = (n) => claveDesdeValores([n, n + 1, n + 2, n + 3, n + 4, n + 5, n + 6, n + 7]);
const A = { clave: k(1), nombre: "Ana", grupoId: "g1", grupo: "1RO A", fueraDeEscuela: false };
const B = { clave: k(2), nombre: "Beto", grupoId: "g1", grupo: "1RO A", fueraDeEscuela: false };
const C = { clave: k(3), nombre: "Caro", grupoId: "g1", grupo: "1RO A", fueraDeEscuela: true };
const D = { clave: k(4), nombre: "Dani", grupoId: "g1", grupo: "1RO A", fueraDeEscuela: false };
const X = { clave: k(5), nombre: "Xavi", grupoId: "g2", grupo: "2DO B", fueraDeEscuela: false };
const ALUMNOS = [A, B, C, D, X];
const IDX = indicePorClave(ALUMNOS);

seccion("Clasificación de lecturas");
let e = ESTADO_INICIAL;
let r = registrarLectura(e, A.clave, IDX, "g1");
ok(r.lectura.tipo === "nuevo" && r.lectura.nombre === "Ana", "Ana por primera vez → nuevo, con nombre");
e = r.estado;
r = registrarLectura(e, A.clave.toLowerCase(), IDX, "g1");
ok(r.lectura.tipo === "repetido" && r.estado.presentes.length === 1, "Ana otra vez (en minúsculas) → repetido, no duplica");
r = registrarLectura(e, X.clave, IDX, "g1");
ok(r.lectura.tipo === "otro_grupo" && r.lectura.grupo === "2DO B", "Xavi → de otro grupo, dice cuál");
ok(!r.estado.presentes.includes(X.clave), "el de otro grupo no queda presente");
e = r.estado;
r = registrarLectura(e, C.clave, IDX, "g1");
ok(r.lectura.tipo === "regreso", "Caro (fuera de escuela) escanea → regresó");
e = r.estado;
r = registrarLectura(e, "https://cualquier.cosa", IDX, "g1");
ok(r.lectura.tipo === "desconocido" && r.estado.desconocidos === 1, "QR ajeno → desconocido");
r = registrarLectura(r.estado, k(9), IDX, "g1");
ok(r.lectura.tipo === "desconocido", "clave válida pero de nadie (revocada) → desconocido");
ok(e === e && ESTADO_INICIAL.presentes.length === 0, "no muta el estado inicial");

seccion("Resumen al terminar");
const s1 = resumenEscaneo(e, ALUMNOS, "g1");
ok(s1.presentes.map((a) => a.nombre).join() === "Ana,Caro", "presentes: Ana y Caro");
ok(s1.faltantes.map((a) => a.nombre).join() === "Beto,Dani", "faltantes: Beto y Dani (alfabético)");
ok(s1.fueraDeEscuela.length === 0, "Caro regresó: ya no está aparte");
ok(s1.regresaron.map((a) => a.nombre).join() === "Caro", "se avisa que Caro regresó");
ok(s1.totalGrupo === 4, "total del grupo 4 (Caro cuenta porque vino)");
const s0 = resumenEscaneo(ESTADO_INICIAL, ALUMNOS, "g1");
ok(s0.fueraDeEscuela.map((a) => a.nombre).join() === "Caro", "sin escanear, Caro va aparte");
ok(s0.faltantes.length === 3 && s0.totalGrupo === 3, "y no cuenta entre los que faltan");

seccion("Lo que se sube");
const dec = new Map([
  [B.clave, "presente"],
  [D.clave, "fuera"],
]);
const carga = cargaDeSubida(e, dec);
ok(carga.presentes.includes(A.clave) && carga.presentes.includes(B.clave) && carga.presentes.includes(C.clave), "presentes: escaneados + marcado a mano");
ok(carga.fueraDeEscuela.join() === D.clave, "Dani marcado fuera de escuela");
ok(!carga.presentes.includes(X.clave), "el de otro grupo no se sube");
ok(carga.presentes.every((c) => c.startsWith("C23-")), "solo claves, nunca CURPs");
ok(cargaDeSubida(e, new Map([[A.clave, "fuera"]])).fueraDeEscuela.length === 0, "un presente no se puede marcar fuera");

seccion("Selector de día y bloque");
const BPD = { jueves: [{ inicio: "07:30", fin: "08:20" }, { inicio: "09:10", fin: "10:00" }], viernes: [{ inicio: "11:00", fin: "11:50" }] };
const DIAS = ["2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-30", "2026-12-03"];
const fechas = fechasDisponibles(DIAS, BPD, "2026-11-27");
ok(fechas.join() === "2026-11-27,2026-11-26", "solo jueves/viernes, hasta hoy, del más reciente");
const hoyB = bloquesDeFecha(BPD, "2026-11-26", "09:20", "2026-11-26");
ok(hoyB.bloques.length === 2 && hoyB.sugerido === 2, "hoy a las 09:20 sugiere el bloque 2");
ok(bloquesDeFecha(BPD, "2026-11-26", "09:20", "2026-11-27").sugerido === 1, "un día anterior sugiere el 1");
ok(bloquesDeFecha(BPD, "2026-11-25", "09:20", "2026-11-27").bloques.length === 0, "miércoles sin bloques");

console.log(`\nResultado: ${pasos} pasadas, ${fallos} fallidas`);
if (fallos > 0) process.exit(1);
