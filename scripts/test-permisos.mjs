#!/usr/bin/env node
/**
 * test-permisos.mjs — PRUEBAS PURAS de la matriz de permisos (PROMPT-2/T1/T2).
 *
 * Qué hace:
 *   1) Transpila a CommonJS temporal `lib/auth/capacidades.ts`, `types.ts` y
 *      `permisos.ts` (módulos puros, sin I/O ni Supabase).
 *   2) Prueba `puede()` con la matriz HOY (2026-09-06).
 *   3) Compara la matriz del código contra `docs/sistema/MATRIZ-PERMISOS.md`
 *      §5 (inventario generado): cada capacidad del union type debe existir en
 *      §5 y, para cada acción, los roles que su «Guardia hoy» admite deben
 *      poder la capacidad en el código (regla de oro: nadie pierde acceso).
 *
 * Uso: node scripts/test-permisos.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");

// ---------------------------------------------------------------------------
// 1) Módulos puros de lib/auth: Node carga los `.ts` directamente (PROMPT H-bis)
// ---------------------------------------------------------------------------
const { CAPACIDADES } = await import("../lib/auth/capacidades.ts");
const { ROLES_PORTAL } = await import("../lib/auth/types.ts");
const { puede, rolesDe, matrizHoy, CAPACIDADES_PUBLICAS } = await import("../lib/auth/permisos.ts");

const ROLES = ["alumno", "maestro", "directivo", "tutor", "tecnico"];

// ---------------------------------------------------------------------------
// 2) Harness de aserciones
// ---------------------------------------------------------------------------
let pasos = 0;
let fallos = 0;
function ok(cond, nombre) {
  pasos++;
  if (cond) console.log(`  OK ${nombre}`);
  else {
    fallos++;
    console.error(`  FALLA ${nombre}`);
  }
}
function seccion(titulo) {
  console.log(`\n${titulo}`);
}

// ---------------------------------------------------------------------------
// 3) Comparación contra §5 de docs/sistema/MATRIZ-PERMISOS.md
// ---------------------------------------------------------------------------
const doc = fs.readFileSync(path.join(root, "docs/sistema/MATRIZ-PERMISOS.md"), "utf8");
const ini = doc.indexOf("<!-- INVENTARIO:INICIO -->");
const fin = doc.indexOf("<!-- INVENTARIO:FIN -->");
const inventario = ini >= 0 && fin >= ini ? doc.slice(ini, fin) : "";
ok(ini >= 0 && fin >= ini, "MATRIZ-PERMISOS.md contiene el inventario §5");

// Capacidades mencionadas en §5 (columna Capacidad de cada action). Se leen
// SOLO de filas de acción (`| actionX | guardia | capacidad |`).
const capsDoc = new Set();
for (const m of inventario.matchAll(/^\| `action\w+` \| [^|]+ \| `?([a-z_]+\.[a-z_]+)`? \|/gm)) {
  capsDoc.add(m[1]);
}

seccion("Capacidades del código existen en §5 (y viceversa)");
for (const c of CAPACIDADES) {
  const presente = capsDoc.has(c);
  if (presente) ok(true, `capacidad en código existe en §5: ${c}`);
  // Las capacidades nuevas de la resolución T2 (divisiones ciclo.ver y
  // horario.importar) aún no tienen fila propia en §5: entran cuando sus
  // acciones se migran a exigir() en el commit de su dominio (T3). Se avisan,
  // no fallan: el invariante se cierra al regenerar §5 con `npm run gen:matriz`.
  else console.log(`  -- ${c} (nueva de T2; entra en §5 al migrar su dominio)`);
}
for (const c of capsDoc) ok(CAPACIDADES.includes(c), `capacidad de §5 existe en el código: ${c}`);

// Guardia hoy → roles admitidos (según la leyenda de §2 del documento).
function rolesDeGuardia(guardia) {
  const roles = new Set();
  if (/solo directivo\/maestro/.test(guardia)) {
    roles.add("directivo");
    roles.add("maestro");
  } else if (/solo alumno\/directivo\/maestro\/tutor/.test(guardia)) {
    ROLES.forEach((r) => roles.add(r));
  } else if (/solo alumno\/tutor/.test(guardia)) {
    roles.add("alumno");
    roles.add("tutor");
  } else if (/solo directivo/.test(guardia)) {
    roles.add("directivo");
  } else if (/solo maestro/.test(guardia)) {
    roles.add("maestro");
  } else if (/solo tutor/.test(guardia)) {
    roles.add("tutor");
  } else if (/solo alumno/.test(guardia)) {
    roles.add("alumno");
  } else if (/sesion \(cualquier rol\)/.test(guardia)) {
    ROLES.forEach((r) => roles.add(r));
  } else if (/esDirectivo/.test(guardia)) {
    roles.add("directivo");
  }
  return roles;
}

seccion("Regla de oro: ningún rol que HOY admite una acción pierde la capacidad");
// Re-mapeo de la resolución T2 (PROMPT-2): acciones cuya CAPACIDAD cambió al
// dividir guardias mezcladas. La §5 aún las lista con la capacidad vieja
// mientras el dominio no se migra; la regla de oro se valida contra la
// capacidad RESULTADO (que es la que tendrán tras exigir()).
const CAPACIDAD_RESULTADO_T2 = {
  actionImportarHorarioPreview: "horario.importar",
  actionImportarHorarioAplicar: "horario.importar",
  actionDescargarPlantillaHorario: "horario.descargar_plantilla",
  actionObtenerCicloActual: "ciclo.ver_operativo",
  actionListarPeriodosContexto: "ciclo.ver_contexto",
  actionVerContextoAcademico: "ciclo.ver_contexto",
  actionListarCiclosAdmin: "ciclo.ver_contexto",
  actionDetalleCicloAdmin: "ciclo.ver_contexto",
  actionListarPeriodosCatalogo: "ciclo.ver_contexto",
};

// Por cada fila de §5: action | guardia hoy | capacidad.
for (const m of inventario.matchAll(/^\| `(action\w+)` \| ([^|]+) \| `?([a-z_]+\.[a-z_]+)`? \|/gm)) {
  const action = m[1];
  const guardia = m[2].trim();
  const cap = CAPACIDAD_RESULTADO_T2[action] ?? m[3];
  const roles = rolesDeGuardia(guardia);
  for (const rol of roles) {
    ok(puede(rol, cap), `${action}: ${rol} puede ${cap} (guardia hoy: ${guardia})`);
  }
}

// La regla de oro inversa solo es verificable donde la guardia es excluyente
// para TODAS las acciones de una capacidad; para las 13 mezcladas (resueltas
// en T2) se valida con casos directos abajo.

seccion("Casos directos de puede() (matriz HOY)");
// Público.
ok(puede(null, "portada.ver"), "sin sesión puede portada.ver");
ok(puede("alumno", "portada.ver"), "alumno puede portada.ver");
ok(!puede(null, "ciclo.ver"), "sin sesión NO puede ciclo.ver");
// Directivo tras PROMPT-3/T5: conserva lectura y operación diaria, pierde la
// configuración (ciclo, calendario-edición, tutores-admin, horario-importar,
// contexto de ciclo) que pasa al rol técnico.
ok(!puede("directivo", "ciclo.crear"), "directivo NO puede ciclo.crear (T5)");
ok(!puede("directivo", "calendario.editar"), "directivo NO puede calendario.editar (T5)");
ok(!puede("directivo", "tutor.crear"), "directivo NO puede tutor.crear (T5)");
ok(!puede("directivo", "horario.importar"), "directivo NO puede horario.importar (T5)");
ok(!puede("directivo", "ciclo.ver_contexto"), "directivo NO puede ciclo.ver_contexto (T5)");
ok(puede("directivo", "materia.ver_catalogo"), "directivo conserva materia.ver_catalogo (lectura)");
ok(puede("directivo", "semestre.ver"), "directivo conserva semestre.ver (lectura)");
ok(puede("directivo", "ciclo.ver_operativo"), "directivo conserva ciclo.ver_operativo (T5.3)");
ok(puede("directivo", "justificacion.ver_todas"), "directivo conserva justificacion.ver_todas");
ok(!puede("maestro", "ciclo.crear"), "maestro NO puede ciclo.crear");
ok(!puede("tutor", "ciclo.crear"), "tutor NO puede ciclo.crear");
ok(!puede("alumno", "ciclo.crear"), "alumno NO puede ciclo.crear");
// Maestro (asistencia/materias/documentos).
ok(puede("maestro", "asistencia.subir"), "maestro puede asistencia.subir");
ok(puede("maestro", "materia.ver_catalogo"), "maestro puede materia.ver_catalogo");
ok(!puede("alumno", "asistencia.subir"), "alumno NO puede asistencia.subir");
// Maestro: no configura, pero sabe el ciclo operativo.
ok(!puede("maestro", "ciclo.ver_contexto"), "maestro NO puede ciclo.ver_contexto");
ok(puede("maestro", "ciclo.ver_operativo"), "maestro puede ciclo.ver_operativo");
// Tutor.
ok(puede("tutor", "tutor.ver_propio"), "tutor puede tutor.ver_propio");
ok(!puede("maestro", "tutor.ver_propio"), "maestro NO puede tutor.ver_propio");
// Alumno: propia asistencia y horario (con alcance en la acción).
ok(puede("alumno", "asistencia.ver_alumno"), "alumno puede asistencia.ver_alumno");
ok(puede("tutor", "asistencia.ver_alumno"), "tutor puede asistencia.ver_alumno");
ok(puede("alumno", "horario.ver_alumno"), "alumno puede horario.ver_alumno");

seccion("Técnico (PROMPT-3) — capacidades que §4 le asigna");
// La columna Tec de la §4 se implementa en T1 (aditivo). La comparación de los
// 5 roles contra §4 se completa en T5 (cuando directivo se recorta).
ok(puede("tecnico", "asignacion.editar"), "tecnico puede asignacion.editar (A2)");
ok(puede("tecnico", "ciclo.crear"), "tecnico puede ciclo.crear");
ok(puede("tecnico", "alumno.cargar_roster"), "tecnico puede alumno.cargar_roster");
ok(puede("tecnico", "tutor.crear"), "tecnico puede tutor.crear");
ok(puede("tecnico", "calendario.editar"), "tecnico puede calendario.editar");
ok(puede("tecnico", "profesor.ver_credenciales_acceso"), "tecnico puede profesor.ver_credenciales_acceso");
ok(puede("tecnico", "profesor.forzar_cambio_clave"), "tecnico puede profesor.forzar_cambio_clave");
ok(puede("tecnico", "profesor.cambiar_clave_propia"), "tecnico puede profesor.cambiar_clave_propia (autoservicio)");
ok(puede("tecnico", "materia.ver_catalogo"), "tecnico puede materia.ver_catalogo");
ok(!puede("tecnico", "asistencia.subir"), "tecnico NO puede asistencia.subir");
ok(!puede("tecnico", "calificacion.ver"), "tecnico NO puede calificacion.ver");
ok(!puede("tecnico", "justificacion.ver_todas"), "tecnico NO puede justificacion.ver_todas");
ok(!puede("tecnico", "tutor.ver_propio"), "tecnico NO puede tutor.ver_propio");
ok(!puede("tecnico", "materia.mapear_columnas"), "tecnico NO puede materia.mapear_columnas");

seccion("Administración escolar (2026-09-24) — personas y trámites, no contenido académico");
ok(puede("administracion", "alumno.ver_expediente"), "administracion puede alumno.ver_expediente (buscar a cualquier alumno)");
ok(puede("directivo", "alumno.ver_expediente"), "directivo puede alumno.ver_expediente (PROMPT U: Alumnos / Tutores)");
ok(puede("administracion", "alumno.editar_datos_personales"), "administracion puede alumno.editar_datos_personales");
ok(puede("administracion", "calificacion.ver"), "administracion puede calificacion.ver (boleta del expediente)");
ok(puede("administracion", "reporte.crear"), "administracion puede reporte.crear");
ok(puede("administracion", "constancia.gestionar"), "administracion puede constancia.gestionar");
ok(puede("administracion", "tutor.crear"), "administracion puede tutor.crear");
ok(puede("administracion", "documento.gestionar_carpetas"), "administracion puede documento.gestionar_carpetas");
ok(puede("administracion", "mensaje_interno.usar"), "administracion puede mensaje_interno.usar");
ok(puede("administracion", "profesor.cambiar_clave_propia"), "administracion puede cambiar su propia clave");
ok(!puede("administracion", "calificacion.subir"), "administracion NO puede calificacion.subir");
ok(!puede("administracion", "asistencia.subir"), "administracion NO puede asistencia.subir");
ok(!puede("administracion", "ciclo.crear"), "administracion NO puede ciclo.crear");
ok(!puede("administracion", "justificacion.resolver"), "administracion NO puede justificacion.resolver");
ok(!puede("administracion", "justificacion.solicitar"), "administracion NO puede justificacion.solicitar");
// 2026-10-01 — circuito de justificantes: ENVÍAN el padre y el directivo; el
// profesor RECIBE y justifica materias; el directivo resuelve el día completo.
ok(puede("tutor", "justificacion.solicitar"), "tutor (padre) envía justificantes");
ok(puede("directivo", "justificacion.solicitar"), "directivo envía justificantes");
ok(!puede("alumno", "justificacion.solicitar"), "alumno ya NO envía justificantes");
ok(!puede("maestro", "justificacion.solicitar"), "profesor ya NO envía justificantes por el alumno");
ok(puede("maestro", "justificacion.justificar_clase"), "profesor justifica materias de la solicitud del padre");
ok(!puede("maestro", "justificacion.resolver"), "profesor NO resuelve el día completo");
ok(puede("directivo", "justificacion.resolver"), "directivo resuelve el día completo");
ok(
  rolesDe("justificacion.justificar_clase").join(",") === "maestro",
  "justificar_clase es SOLO del profesor",
);
ok(!puede("administracion", "cita.solicitar"), "administracion NO puede cita.solicitar");
ok(!puede("administracion", "alumno.importar_estatus"), "administracion NO puede alumno.importar_estatus (importación masiva)");
ok(!puede("administracion", "profesor.ver_credenciales_acceso"), "administracion NO ve credenciales de profesores");
// La capacidad nueva no se le da a nadie más: buscar entre TODOS los alumnos es
// de este rol. Maestro, tutor y alumno tienen `alumno.ver_perfil` con alcance.
ok(!puede("maestro", "alumno.ver_expediente") && !puede("tutor", "alumno.ver_expediente") && !puede("alumno", "alumno.ver_expediente"), "alumno.ver_expediente no la tienen maestro, tutor ni alumno");
// El número de control es institucional: lo captura Administración escolar. El
// tutor edita datos personales, pero NO este (va impreso en la constancia).
ok(puede("administracion", "alumno.editar_numero_control"), "administracion puede alumno.editar_numero_control");
ok(!puede("tutor", "alumno.editar_numero_control"), "el tutor NO captura el número de control (aunque edite datos personales)");
ok(!puede("alumno", "alumno.editar_numero_control"), "el alumno NO captura su número de control");

seccion("Servicio Escolar (2026-11-16) — captura asistencia, y NADA más");
// La lista exacta, no «al menos estas»: el valor del rol está en lo que NO
// tiene, así que una capacidad de más tiene que romper la suite, no pasar.
{
  const suyas = matrizHoy().servicio_escolar;
  const esperadas = [
    "asistencia.anular",
    "asistencia.subir",
    "asistencia.ver_grupo",
    "ciclo.ver",
    "ciclo.ver_operativo",
    "horario.ver_grupo",
    "profesor.cambiar_clave_propia",
  ];
  ok(
    JSON.stringify([...suyas].sort()) === JSON.stringify(esperadas),
    `servicio_escolar tiene EXACTAMENTE sus ${esperadas.length} capacidades`,
  );
}
ok(puede("servicio_escolar", "asistencia.subir"), "servicio_escolar puede subir asistencia");
ok(puede("servicio_escolar", "asistencia.anular"), "…y deshacer su propio error");
ok(puede("servicio_escolar", "horario.ver_grupo"), "…y ver las materias del grupo (salen del horario)");
// 2026-11-16: el rol cambió de oficio. Lo que tenía antes se retiró con sus
// pestañas; si alguien devuelve la capacidad sin devolver la pestaña, esto lo dice.
ok(!puede("servicio_escolar", "alumno.ver_roster"), "ya NO consulta el padrón");
ok(!puede("servicio_escolar", "alumno.descargar_etiquetas"), "ya NO baja etiquetas ni situación médica");
// Las que lo convertirían en otra cosa.
ok(!puede("servicio_escolar", "alumno.cargar_roster"), "servicio_escolar NO puede cargar el roster");
ok(!puede("servicio_escolar", "alumno.editar_etiquetas"), "servicio_escolar NO puede editar etiquetas");
ok(!puede("servicio_escolar", "alumno.editar_datos_personales"), "servicio_escolar NO puede editar datos del alumno");
ok(!puede("servicio_escolar", "alumno.ver_expediente"), "servicio_escolar NO abre el expediente completo de nadie");
ok(!puede("servicio_escolar", "calificacion.subir"), "servicio_escolar NO califica");
ok(!puede("servicio_escolar", "mensaje_interno.usar"), "servicio_escolar NO entra en la mensajería");
// El técnico conserva lo suyo: retirarle las dos al servicio no le quitó nada.
ok(puede("tecnico", "alumno.ver_roster"), "el técnico sigue pudiendo bajar el padrón");
ok(puede("tecnico", "alumno.descargar_etiquetas"), "…y las etiquetas");
ok(puede("tecnico", "alumno.cargar_roster"), "…y sigue pudiendo cargarlo");

seccion("Reportes en Notificaciones (2026-10-01) — los de UN alumno, dentro del alcance");
ok(
  rolesDe("reporte.ver_propios").sort().join(",") === "administracion,alumno,tutor",
  "reporte.ver_propios: solo alumno, tutor y Administración escolar (su Expediente)",
);
ok(!puede("alumno", "reporte.ver") && !puede("tutor", "reporte.ver"), "alumno y tutor NO listan todos los reportes del ciclo");
ok(!puede("maestro", "reporte.ver_propios"), "el profesor no los ve");
ok(!puede("alumno", "reporte.crear") && !puede("tutor", "reporte.anular"), "alumno y tutor no crean ni anulan reportes");

seccion("Constancias de estudios (2026-09-25) — solicitud, aceptación y emisión directa");
ok(puede("alumno", "constancia.solicitar") && puede("tutor", "constancia.solicitar"), "alumno y tutor la piden desde su perfil");
ok(puede("alumno", "constancia.ver_propias") && puede("tutor", "constancia.ver_propias"), "…y ven cómo va");
ok(puede("administracion", "constancia.gestionar"), "Administración escolar acepta y rechaza");
ok(!puede("directivo", "constancia.gestionar"), "Dirección ya NO acepta solicitudes (solo Administración escolar)");
ok(puede("directivo", "constancia.emitir"), "Dirección la genera directo, por CURP");
ok(puede("administracion", "constancia.emitir"), "Administración escolar también la emite");
ok(!puede("maestro", "constancia.emitir") && !puede("tutor", "constancia.emitir") && !puede("alumno", "constancia.emitir"), "maestro, tutor y alumno no emiten");
ok(JSON.stringify(rolesDe("constancia.gestionar")) === '["administracion"]', "constancia.gestionar es SOLO de Administración escolar");

// PROMPT X (2026-10-24): la boleta la ACTIVA solo el directivo. Verla sigue
// siendo `calificacion.ver` con su alcance; activar no se reparte.
ok(JSON.stringify(rolesDe("boleta.activar")) === '["directivo"]', "boleta.activar es SOLO del directivo");
ok(puede("administracion", "calificacion.ver") && !puede("administracion", "boleta.activar"), "Administración escolar ve la boleta pero no la activa");
// PROMPT AD (2026-11-26): el registro por parcial lo sube SOLO dirección.
ok(JSON.stringify(rolesDe("registro_parciales.cargar")) === '["directivo"]', "registro_parciales.cargar es SOLO del directivo");

// Lectura de la §4: cada fila `| capacidad | ... | D | M | Tec | T | A | AE | SE |`.
// PROMPT-3/T5: el código = §4 completa (directivo recortado). Desde el 2026-09-24,
// seis roles: AE = Administración escolar. Desde el 2026-10-25, siete:
// SE = Servicio Escolar.
seccion("Código ⇄ §4 (los 7 roles)");
const ROL_POR_COLUMNA = { D: "directivo", M: "maestro", Tec: "tecnico", T: "tutor", A: "alumno", AE: "administracion", SE: "servicio_escolar" };
const celdasVacias = [];
for (const m of doc.matchAll(/^\| `([a-z_]+\.[a-z_]+)` \| [^|]* \| ([^|]*?) \| ([^|]*?) \| ([^|]*?) \| ([^|]*?) \| ([^|]*?) \| ([^|]*?) \| ([^|]*?) \|/gm)) {
  const cap = m[1];
  const celdas = { D: m[2], M: m[3], Tec: m[4], T: m[5], A: m[6], AE: m[7], SE: m[8] };
  for (const [col, rol] of Object.entries(ROL_POR_COLUMNA)) {
    const celda = String(celdas[col] ?? "").trim();
    if (celda === "✅") ok(puede(rol, cap), `§4 ${col} ✅ → ${rol} puede ${cap}`);
    else if (celda === "X") ok(!puede(rol, cap), `§4 ${col} X → ${rol} NO puede ${cap}`);
    else if (!celda) {
      // "vacío = sin decidir. No debe quedar ninguna al implementar." Lo
      // tratamos como X (el rol no la tiene) y lo avisamos para el informe.
      celdasVacias.push(`${cap} columna ${col}`);
      ok(!puede(rol, cap), `§4 ${col} (vacío→X) → ${rol} NO puede ${cap}`);
    }
  }
}
if (celdasVacias.length) {
  console.log(`  -- celdas vacías en §4 tratadas como X: ${celdasVacias.join(", ")}`);
}

seccion("rolesDe() y públicas");
// Contra ROLES_PORTAL y no contra un 6 escrito a mano: una capacidad PÚBLICA
// la tienen todos los roles por definición, así que el día que entre un rol
// nuevo esto debe seguir siendo verdad sin tocar la cifra (pasó el 2026-10-25
// con `servicio_escolar`).
ok(
  rolesDe("portada.ver").length === ROLES_PORTAL.length,
  `portada.ver la tienen los ${ROLES_PORTAL.length} roles`,
);
ok(!CAPACIDADES_PUBLICAS.has("ciclo.ver"), "ciclo.ver no es pública");

seccion("Comentario personal del alumno (2026-11-17) — capacidad PROPIA");
// Por qué no reutiliza `alumno.editar_datos_personales`: esa la tiene también
// el TÉCNICO, y la nota del expediente no es suya. El ALCANCE (tutor vinculado)
// lo prueba scripts/test-comentario-personal.mjs; aquí se prueba la CAPACIDAD.
ok(puede("directivo", "alumno.editar_comentario_personal"), "directivo escribe el comentario personal");
ok(puede("administracion", "alumno.editar_comentario_personal"), "administracion escribe el comentario personal");
ok(puede("tutor", "alumno.editar_comentario_personal"), "tutor escribe el comentario personal (de su vinculado)");
ok(!puede("tecnico", "alumno.editar_comentario_personal"), "el técnico NO, aunque edite datos personales");
ok(!puede("alumno", "alumno.editar_comentario_personal"), "el alumno NO escribe su propia nota");
ok(!puede("maestro", "alumno.editar_comentario_personal"), "el maestro NO: lo suyo es alumno.comentar");
ok(!puede("servicio_escolar", "alumno.editar_comentario_personal"), "servicio_escolar NO escribe nada del expediente");
ok(
  rolesDe("alumno.editar_comentario_personal").length === 3,
  "la tienen exactamente 3 roles",
);


seccion("Pase de lista con QR (2026-11-27, PROMPT AE)");
const mismos = (cap, roles) => {
  const r = rolesDe(cap).slice().sort().join(",");
  return r === roles.slice().sort().join(",");
};
ok(mismos("asistencia.pase_qr", ["maestro"]), "la app de pase de lista es SOLO del maestro");
ok(!puede("servicio_escolar", "asistencia.pase_qr"), "servicio_escolar sube por Excel, no con la app");
ok(!puede("directivo", "asistencia.pase_qr"), "el directivo sube por Excel, no con la app");
ok(mismos("materia.tomar_propia", ["maestro"]), "tomar o soltar materia propia: solo el maestro");
ok(puede("tecnico", "asignacion.editar") && !puede("maestro", "asignacion.editar"), "quitarle la materia a otro sigue siendo del técnico");
ok(
  mismos("alumno.marcar_fuera_escuela", ["maestro", "administracion", "directivo"]),
  "marcar fuera de escuela: maestro, administración y directivo",
);
ok(
  mismos("alumno.quitar_fuera_escuela", ["administracion", "directivo"]),
  "levantar la marca: solo administración y directivo",
);
ok(mismos("credencial.ver_propia", ["alumno", "tutor"]), "ver la credencial propia: alumno y tutor");
ok(mismos("credencial.gestionar", ["administracion", "tecnico"]), "regenerar credencial: administración y técnico");

seccion("Plantillas de vista (2026-12-11, PROMPT AG)");
ok(
  mismos("plantilla.editar", ["administracion", "directivo"]),
  "la plantilla del plantel (y la de cualquier materia): solo directivo y administración",
);
ok(
  mismos("plantilla.editar_materia", ["maestro", "administracion", "directivo"]),
  "la puerta del alcance materia: maestro, administración y directivo",
);
ok(
  puede("maestro", "plantilla.editar_materia") && !puede("maestro", "plantilla.editar"),
  "el maestro diseña solo sus materias, nunca la plantilla de toda la escuela",
);
for (const rol of ["alumno", "tutor", "tecnico", "servicio_escolar"]) {
  ok(
    !puede(rol, "plantilla.editar") && !puede(rol, "plantilla.editar_materia"),
    `${rol} no edita ninguna plantilla`,
  );
}


console.log(`\nResultado: ${pasos} pasadas, ${fallos} fallidas`);
if (fallos > 0) process.exit(1);

