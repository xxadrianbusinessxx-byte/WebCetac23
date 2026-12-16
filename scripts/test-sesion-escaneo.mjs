// test-sesion-escaneo.mjs — suite del módulo puro de la sesión de escaneo (PROMPT AE, Parte E2).
//
// QUÉ MIDE: la clasificación de cada QR (nuevo, repetido, de otro grupo, un
//   fuera de escuela que regresa, desconocido), el resumen al terminar
//   (faltantes y fuera de escuela aparte), lo que se sube (solo claves) y el
//   selector de días y bloques; «Continuar escaneo» (con quiénes arranca un
//   pase que ya tenía lista, qué lote de la cola sustituye) y el escaneo sin
//   terminar que se puede retomar.
// QUÉ ESCRIBE: nada.
// CÓMO SE EJECUTA: node scripts/test-sesion-escaneo.mjs
import { claveDesdeValores } from "../lib/escolar/alumno/credencial-qr-puro.ts";
import {
  ESTADO_INICIAL,
  bloquesConLista,
  bloquesDeFecha,
  borradorVigente,
  cargaDeSubida,
  estadoContinuando,
  fechasDisponibles,
  indicePorClave,
  lotesReemplazados,
  paqueteConSubida,
  presentesPrevios,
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

seccion("Continuar escaneo: con quiénes arranca");
const PPB = { [`gm1|2026-11-26|1`]: [A.clave, X.clave], [`gm1|2026-11-26|2`]: [] };
const lote = (id, bloque, presentes, creadoEn) => ({ loteId: id, grupoMateriaId: "gm1", fecha: "2026-11-26", bloque, presentes, creadoEn });
let pv = presentesPrevios(PPB, [], "gm1", "2026-11-26", 1);
ok(pv.fuente === "servidor" && pv.claves.length === 2, "sin cola: los presentes del servidor");
pv = presentesPrevios(PPB, [lote("l1", 1, [B.clave], "2026-11-26T08:00"), lote("l2", 1, [A.clave, B.clave], "2026-11-26T09:00")], "gm1", "2026-11-26", 1);
ok(pv.fuente === "pendiente" && pv.claves.join() === [A.clave, B.clave].join(), "el lote pendiente más nuevo manda sobre el servidor");
ok(presentesPrevios(undefined, [], "gm1", "2026-11-26", 1).fuente === "ninguna", "paquete viejo sin presentesPorBloque → ninguna");
ok(presentesPrevios(PPB, [], "gm1", "2026-11-26", 2).claves.length === 0, "lista con todos ausentes → 0 presentes");
ok(presentesPrevios(PPB, [lote("l3", 2, [A.clave], "x")], "gm1", "2026-11-26", 1).fuente === "servidor", "un lote de otro bloque no cuenta");

const ec = estadoContinuando([A.clave, X.clave, A.clave.toLowerCase(), "basura"], IDX, "g1");
ok(ec.presentes.join() === A.clave && ec.deAntes.join() === A.clave, "arranca con Ana; Xavi (otro grupo), repetidos y basura fuera");
r = registrarLectura(ec, A.clave, IDX, "g1");
ok(r.lectura.tipo === "ya_estaba" && r.estado === ec, "Ana otra vez → ya estaba, sin cambiar el estado");
r = registrarLectura(ec, B.clave, IDX, "g1");
ok(r.lectura.tipo === "nuevo" && r.estado.presentes.length === 2 && r.estado.deAntes.length === 1, "Beto → nuevo; ya van 2, 1 de antes");
const r2 = registrarLectura(r.estado, B.clave, IDX, "g1");
ok(r2.lectura.tipo === "repetido", "Beto otra vez → repetido (no «ya estaba»)");
const sc = resumenEscaneo(r.estado, ALUMNOS, "g1");
ok(sc.presentes.length === 2 && sc.faltantes.map((a) => a.nombre).join() === "Dani", "al revisar faltan solo los que de verdad faltan");
const cc = cargaDeSubida(r.estado, new Map());
ok(cc.presentes.includes(A.clave) && cc.presentes.includes(B.clave), "lo que se sube lleva a los de antes y a los nuevos");

seccion("Bloques con lista y cola");
ok(bloquesConLista({ "gm1|2026-11-26": [2] }, [lote("l1", 1, [], "x")], "gm1", "2026-11-26").join() === "1,2", "subidos y en cola cuentan como lista");
const cola = [lote("l1", 1, [], "a"), lote("l2", 2, [], "b"), { ...lote("l3", 1, [], "c"), fecha: "2026-11-27" }];
ok(lotesReemplazados(cola, lote("nuevo", 1, [], "d")).join() === "l1", "un pase nuevo sustituye solo al del mismo bloque y día");
ok(lotesReemplazados(cola, cola[0]).length === 0, "un lote no se sustituye a sí mismo");
const paq = { registrados: { "gm1|2026-11-26": [2] } };
const paq2 = paqueteConSubida(paq, lote("l9", 1, [A.clave], "x"));
ok(paq2.registrados["gm1|2026-11-26"].join() === "1,2" && paq2.presentesPorBloque["gm1|2026-11-26|1"].join() === A.clave, "tras subir, el paquete guardado sabe quién vino");
ok(paq.registrados["gm1|2026-11-26"].length === 1 && !paq.presentesPorBloque, "no muta el paquete original");

seccion("Retomar un escaneo sin terminar");
const MATS = [{ grupoMateriaId: "gm1", bloquesPorDia: BPD }];
const BOR = {
  grupoMateriaId: "gm1", fecha: "2026-11-26", bloque: 2, fase: "escaneando",
  estado: { presentes: [A.clave], otrosGrupos: [], desconocidos: 0, deAntes: [] },
  decisiones: [[B.clave, "fuera"], [D.clave, "inventada"]], guardadoEn: "2026-11-26T09:20:00Z",
};
const bv = borradorVigente(BOR, MATS, DIAS, "2026-11-27");
ok(bv && bv.estado.presentes.join() === A.clave && bv.decisiones.length === 1, "borrador válido; decisiones inventadas fuera");
ok(borradorVigente({ ...BOR, estado: { ...BOR.estado, deAntes: undefined } }, MATS, DIAS, "2026-11-27")?.estado.deAntes.length === 0, "sin deAntes (versión vieja) → []");
ok(borradorVigente({ ...BOR, grupoMateriaId: "otra" }, MATS, DIAS, "2026-11-27") === null, "materia que ya no es suya → se descarta");
ok(borradorVigente({ ...BOR, fecha: "2026-11-25" }, MATS, DIAS, "2026-11-27") === null, "día sin esa clase → se descarta");
ok(borradorVigente({ ...BOR, bloque: 3 }, MATS, DIAS, "2026-11-27") === null, "bloque que ese día no existe → se descarta");
ok(borradorVigente(BOR, MATS, ["2026-12-03"], "2026-12-04") === null, "día fuera del parcial activo → se descarta");
ok(borradorVigente(null, MATS, DIAS, "2026-11-27") === null && borradorVigente({ x: 1 }, MATS, DIAS, "2026-11-27") === null, "basura → null");

console.log(`\nResultado: ${pasos} pasadas, ${fallos} fallidas`);
if (fallos > 0) process.exit(1);
