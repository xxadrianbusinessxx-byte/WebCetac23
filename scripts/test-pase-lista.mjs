// test-pase-lista.mjs — suite del módulo puro del pase de lista con QR (PROMPT AE, Parte D).
//
// QUÉ MIDE: bloques de una materia por día y el sugerido por la hora, la
//   validación del día (futuro, fuera de parcial, no lectivo, sin clase, bloque
//   inválido), el conflicto con Excel y el PLAN: 2 bloques con presencia en uno
//   = 1/2, reenviar el mismo lote da lo mismo, un fuera de escuela no genera
//   fila salvo que escanee, el resumen del día suma todos los bloques.
// QUÉ ESCRIBE: nada.
// CÓMO SE EJECUTA: node scripts/test-pase-lista.mjs
import {
  bloqueEsDeMateria,
  bloquesDeMateriaEnDia,
  bloquesDeMateriaPorDia,
  diaSemanaDeFecha,
  hayConflictoConExcel,
  planPaseLista,
  sugerirBloque,
  validarDiaPaseLista,
} from "../lib/escolar/asistencia/pase-lista-puro.ts";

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

const MAT = { id: "m-cn1", clave: "CN1", nombre: "Ciencias Naturales I" };
const bloque = (dia, ini, fin, nombre = "CIENCIAS NATURALES I", materia_id = null) => ({
  dia_semana: dia,
  hora_inicio: `${ini}:00`,
  hora_fin: `${fin}:00`,
  materia_clave: "",
  materia_nombre: nombre,
  materia_id,
});
const HORARIO = [
  bloque("jueves", "09:10", "10:00"),
  bloque("jueves", "07:30", "08:20"),
  bloque("jueves", "08:20", "09:10", "MATEMATICAS I"),
  bloque("viernes", "11:00", "11:50", "OTRA", "m-cn1"),
];

seccion("Horario");
ok(diaSemanaDeFecha("2026-11-26") === "jueves", "2026-11-26 es jueves");
ok(diaSemanaDeFecha("2026-11-27") === "viernes", "2026-11-27 es viernes");
ok(bloqueEsDeMateria(HORARIO[0], MAT), "coincide por nombre normalizado");
ok(bloqueEsDeMateria(HORARIO[3], MAT), "coincide por materia_id aunque el nombre difiera");
ok(!bloqueEsDeMateria(HORARIO[2], MAT), "otra materia no coincide");
const jueves = bloquesDeMateriaEnDia(HORARIO, MAT, "2026-11-26");
ok(jueves.length === 2, "el jueves tiene 2 bloques de la materia");
ok(jueves[0].inicio === "07:30" && jueves[0].numero === 1 && jueves[1].numero === 2, "ordenados por hora y numerados desde 1");
ok(bloquesDeMateriaEnDia(HORARIO, MAT, "2026-11-25").length === 0, "el miércoles no tiene");
const porDia = bloquesDeMateriaPorDia(HORARIO, MAT);
ok(porDia.jueves?.length === 2 && porDia.viernes?.length === 1 && !porDia.miercoles, "por día de la semana, para el paquete");
ok(sugerirBloque(jueves, "07:45") === 1, "07:45 → bloque 1 (en curso)");
ok(sugerirBloque(jueves, "09:30") === 2, "09:30 → bloque 2 (en curso)");
ok(sugerirBloque(jueves, "06:50") === 1, "antes de clases → el siguiente");
ok(sugerirBloque(jueves, "08:40") === 2, "entre bloques → el siguiente");
ok(sugerirBloque(jueves, "14:00") === 2, "ya pasaron todos → el último");
ok(sugerirBloque([], "10:00") === 1, "sin bloques → 1");

seccion("Validación del día");
const P = [
  { fecha_inicio: "2026-09-28", fecha_fin: "2026-11-06", activo: true },
  { fecha_inicio: "2026-11-09", fecha_fin: "2026-12-11", activo: true },
  { fecha_inicio: "2026-08-31", fecha_fin: "2026-09-25", activo: false },
];
const dia = (o) => validarDiaPaseLista({ fecha: "2026-11-26", hoy: "2026-11-27", parciales: P, tipoDia: "clase", totalBloquesDia: 2, bloque: 1, ...o });
ok(dia({}).ok, "ayer, en parcial activo, día de clase, bloque 1 de 2 → ok");
ok(dia({ fecha: "2026-11-27" }).ok, "hoy → ok");
ok(!dia({ fecha: "2026-11-28" }).ok, "mañana → rechazado (futuro)");
ok(!dia({ fecha: "2026-09-10" }).ok, "parcial inactivo → rechazado");
ok(!dia({ fecha: "2026-11-07" }).ok, "fuera de todo parcial → rechazado");
ok(!dia({ tipoDia: "festivo" }).ok, "festivo → rechazado");
ok(!dia({ tipoDia: null }).ok, "día que el calendario no trae → rechazado");
ok(!dia({ totalBloquesDia: 0 }).ok, "la materia no tiene clase ese día → rechazado");
ok(!dia({ bloque: 3 }).ok, "bloque 3 de 2 → rechazado");
ok(!dia({ bloque: 0 }).ok, "bloque 0 → rechazado");
ok(!dia({ fecha: "26/11/2026" }).ok, "fecha mal formada → rechazado");

seccion("Conflicto con Excel");
ok(!hayConflictoConExcel([]), "sin resumen previo → sin conflicto");
ok(!hayConflictoConExcel(["qr", "qr"]), "todo de QR → sin conflicto (otro bloque del mismo día)");
ok(hayConflictoConExcel(["excel"]), "de Excel → conflicto");
ok(hayConflictoConExcel([null]), "legado (NULL) → conflicto");
ok(hayConflictoConExcel(["qr", "excel"]), "mezcla → conflicto");

seccion("Plan de un bloque");
const ins = (curp, nombre) => ({ curp, nombre, grado: "1RO", grupo: "A", carrera: "" });
const INS = [ins("A1", "Ana"), ins("B2", "Beto"), ins("C3", "Caro"), ins("D4", "Dani")];
const base = {
  grupoMateriaId: "gm-1",
  periodoId: "p-1",
  fecha: "2026-11-26",
  bloque: 1,
  totalBloquesDia: 2,
  profesorId: 19,
  loteId: "lote-1",
  inscritos: INS,
  fueraDeEscuela: new Set(["D4"]),
  presentes: new Set(["A1", "B2"]),
  previos: [],
};
const p1 = planPaseLista(base);
ok(p1.bloques.length === 3, "3 filas de bloque: el fuera de escuela no genera fila");
ok(!p1.bloques.some((b) => b.curp === "D4"), "D4 (fuera de escuela, no escaneó) no aparece");
ok(p1.bloques.find((b) => b.curp === "C3")?.presente === false, "C3 no escaneado → ausente en el bloque");
ok(p1.resumen.presentes === 2 && p1.resumen.faltas === 1 && p1.resumen.fueraDeEscuela === 1, "resumen 2 presentes · 1 falta · 1 fuera");
ok(p1.clases.length === 1 && p1.clases[0].clases === 1, "tras el bloque 1: 1 clase impartida");
ok(p1.asistencias.find((a) => a.curp === "A1")?.clases_asistidas === 1, "A1: 1/1");
ok(p1.asistencias.find((a) => a.curp === "C3")?.clases_asistidas === 0, "C3: 0/1");
ok(!p1.asistencias.some((a) => a.curp === "D4"), "D4 sin resumen: su día queda pendiente");
ok(p1.bloques.every((b) => b.lote_id === "lote-1" && b.profesor_id === 19 && b.periodo_id === "p-1"), "lote, profesor y periodo en cada fila");

const previos = p1.bloques.map((b) => ({ curp: b.curp, bloque: b.bloque, presente: b.presente }));
const p2 = planPaseLista({ ...base, bloque: 2, presentes: new Set(["B2", "C3"]), previos, loteId: "lote-2" });
ok(p2.clases[0].clases === 2, "tras el bloque 2: 2 clases impartidas");
ok(p2.asistencias.find((a) => a.curp === "A1")?.clases_asistidas === 1, "A1 vino a la 1.ª y faltó a la 2.ª → 1/2");
ok(p2.asistencias.find((a) => a.curp === "B2")?.clases_asistidas === 2, "B2 a las dos → 2/2");
ok(p2.asistencias.find((a) => a.curp === "C3")?.clases_asistidas === 1, "C3 faltó a la 1.ª y vino a la 2.ª → 1/2");

const p2bis = planPaseLista({ ...base, bloque: 2, presentes: new Set(["B2", "C3"]), previos: [...previos, ...p2.bloques.map((b) => ({ curp: b.curp, bloque: 2, presente: !b.presente }))], loteId: "lote-2" });
ok(JSON.stringify(p2bis.asistencias) === JSON.stringify(p2.asistencias), "reenviar el bloque 2 reemplaza sus filas previas: mismo resultado");
ok(JSON.stringify(planPaseLista(base)) === JSON.stringify(p1), "mismo lote, mismo plan (idempotente)");

const regreso = planPaseLista({ ...base, presentes: new Set(["A1", "D4"]) });
ok(regreso.bloques.find((b) => b.curp === "D4")?.presente === true, "el fuera de escuela que escanea queda presente");
ok(regreso.resumen.regresaron.includes("D4") && regreso.resumen.fueraDeEscuela === 0, "y se avisa que regresó");

const tope = planPaseLista({ ...base, totalBloquesDia: 1, bloque: 1, previos: [{ curp: "A1", bloque: 2, presente: true }] });
ok(tope.clases[0].clases === 1, "nunca más clases que las del horario");
ok(tope.asistencias.find((a) => a.curp === "A1")?.clases_asistidas === 1, "ni más asistidas que clases");

const ajeno = planPaseLista({ ...base, previos: [{ curp: "ZZ9", bloque: 2, presente: true }] });
ok(!ajeno.asistencias.some((a) => a.curp === "ZZ9"), "una fila previa de alguien que ya no está inscrito no genera resumen");
ok(planPaseLista({ ...base, inscritos: [] }).clases.length === 0, "sin inscritos no hay fila de clases");

console.log(`\nResultado: ${pasos} pasadas, ${fallos} fallidas`);
if (fallos > 0) process.exit(1);
