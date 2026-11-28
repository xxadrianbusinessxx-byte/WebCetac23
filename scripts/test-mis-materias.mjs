// test-mis-materias.mjs — suite del módulo puro de «Mis materias» (PROMPT AE, Parte C).
//
// QUÉ MIDE: de quién es una materia vista por un profesor, qué botones le tocan
//   (tomar solo sin dueño, soltar solo la suya, pedir cambio de una ajena o
//   propia, pasar lista solo en la suya), los mensajes de error y el motivo de
//   la solicitud al técnico.
// QUÉ ESCRIBE: nada.
// CÓMO SE EJECUTA: node scripts/test-mis-materias.mjs
import {
  MOTIVO_SOLICITUD_MAX,
  accionesMateria,
  errorAccionMateria,
  estadoMateriaParaProfesor,
  validarMotivoSolicitud,
} from "../lib/escolar/catalogo/mis-materias-puro.ts";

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
const YO = 19;
const OTRO = 7;

seccion("Estado de la materia");
ok(estadoMateriaParaProfesor(null, YO) === "sin_dueno", "sin asignación activa → sin dueño");
ok(estadoMateriaParaProfesor(undefined, YO) === "sin_dueno", "undefined → sin dueño");
ok(estadoMateriaParaProfesor(YO, YO) === "mia", "dueño = yo → mía");
ok(estadoMateriaParaProfesor(OTRO, YO) === "de_otro", "dueño = otro → de otro");

seccion("Acciones por estado");
const sin = accionesMateria("sin_dueno");
ok(sin.tomar && !sin.soltar && !sin.pedirCambio && !sin.pasarLista, "sin dueño: solo tomar");
const mia = accionesMateria("mia");
ok(!mia.tomar && mia.soltar && mia.pedirCambio && mia.pasarLista, "mía: soltar, pedir cambio y pasar lista");
const ajena = accionesMateria("de_otro");
ok(!ajena.tomar && !ajena.soltar && ajena.pedirCambio && !ajena.pasarLista, "de otro: solo pedir cambio");
ok(!accionesMateria("de_otro", true).pedirCambio, "con solicitud pendiente no se vuelve a pedir");
ok(!accionesMateria("mia", true).pedirCambio && accionesMateria("mia", true).pasarLista, "pendiente en la mía: sigue pasando lista");

seccion("El profesor nunca quita una materia a otro");
ok(errorAccionMateria("tomar", "de_otro")?.includes("técnico"), "tomar una ajena → pide el cambio al técnico");
ok(errorAccionMateria("tomar", "mia") !== null, "tomar la propia → ya es tuya");
ok(errorAccionMateria("tomar", "sin_dueno") === null, "tomar una sin dueño → permitido");
ok(errorAccionMateria("soltar", "de_otro") !== null, "soltar una ajena → rechazado");
ok(errorAccionMateria("soltar", "sin_dueno") !== null, "soltar una sin dueño → rechazado");
ok(errorAccionMateria("soltar", "mia") === null, "soltar la propia → permitido");

seccion("Motivo de la solicitud");
ok(!validarMotivoSolicitud("").ok, "vacío → rechazado");
ok(!validarMotivoSolicitud("   ").ok, "solo espacios → rechazado");
ok(!validarMotivoSolicitud(null).ok, "no texto → rechazado");
const m = validarMotivoSolicitud("  La   tomé por error \n ");
ok(m.ok && m.motivo === "La tomé por error", "se recorta y se compactan espacios");
ok(!validarMotivoSolicitud("x".repeat(MOTIVO_SOLICITUD_MAX + 1)).ok, "más del tope → rechazado");
ok(validarMotivoSolicitud("x".repeat(MOTIVO_SOLICITUD_MAX)).ok, "justo el tope → permitido");

console.log(`\nResultado: ${pasos} pasadas, ${fallos} fallidas`);
if (fallos > 0) process.exit(1);
