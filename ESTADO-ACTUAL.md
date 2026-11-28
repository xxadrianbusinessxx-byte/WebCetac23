# ESTADO ACTUAL — qué es verdad hoy

Este archivo sustituye a `contexto.feliz` como lectura de arranque. El detalle
histórico —`contexto.feliz.md`, y todo `docs/historial/`— **no describe el presente**.

Regla de mantenimiento: **este archivo se actualiza en el mismo cambio que lo vuelve
falso.** Si crece más de ~150 líneas, lo que sobra es historial y va a `docs/historial/`.

- **Última revisión:** 2026-11-27 (PROMPT AE)

---

## 1. Qué es el proyecto

Portal escolar del CETAC 23, en **`/perfil`** (`/oceano` redirige ahí desde el 2026-10-25). Roles:
**alumno**, **profesor** (`maestro`), **directivo**, **tutor**, **técnico**, **administración escolar**
(la única que acepta constancias) y **servicio escolar** (2026-11-16: captura asistencia en materias SIN profesor).
Next.js 16.2.6 · React 19.2.4 · Supabase (PostgREST + Storage) · Cloudinary · SheetJS.
**`/pase-lista`**: pase de lista con QR (PROMPT AE).

La raíz `/` es una **portada pública** (no consulta la sesión) y administrable: carrusel, el video de cada carrera
(enlace de YouTube o TikTok, `portada_carreras`) con su texto, y contactos; en «Configuración → Video e imágenes»
(SQL pendiente: `sql-portada-carreras`).

**No hay REST API propia.** No existe `app/api/`. Todo el transporte navegador→servidor son Server Actions. Detalle completo en `docs/sistema/FLUJO-TECNICO.md`.

## 2. La raíz del sistema

Un ciclo escolar es una fila de **`periodos`** con un `uuid`. Todo lo académico cuelga
de `periodos.id`. La exclusividad de un solo ciclo operativo la impone PL/pgSQL
(`activar_ciclo_operativo`), no una convención de código.

Existe **un solo periodo**: `2026-2027` = `7cf5cca7` (`activo=true`,
`estado=operativo`). Los duplicados del P0 y `BORRADOR` los borró la RPC
`eliminar_ciclo`; el relato y las cifras, en
`docs/historial/informes/INFORME-PROMPT-1-ESQUEMA-Y-DATOS.md` §T4.

Fuentes únicas que **no** se duplican (regla R6):

| Concepto | Fuente única |
|---|---|
| Ciclo escolar | `periodos.id` |
| Alumno → grupo | `inscripciones_alumno` |
| Identidad de profesor | `PROFESORES.ID` |
| Identidad de materia | `grupo_materia_id` (modelo B); `idInterno` en el legado |
| Parciales | `periodos_evaluacion` |
| Boleta activada (qué parcial, para quién) | `boletas_activacion` — la boleta en sí no se guarda |

## 3. Deudas estructurales vivas

Son **tres**, y casi todo bug «nuevo» resulta ser una de ellas:

1. **Calendario con dos identidades** — `periodo_id` (correcta) conviviendo con la
   columna texto `ciclo_escolar`, conservada como legado (R8).
2. **Identidad del profesor** — varios comparten la CLAVE `4321`; `profesor_clave`
   queda como columna legacy.
3. **Una tabla física por materia** — nombres en texto, columnas creadas por RPC; en
   retirada: modelo B en calificaciones.

Manifestación, ubicación y cifras: `docs/sistema/MAPA-DEL-SISTEMA.md` §2a — que es
donde se mantienen, no aquí. Ninguna se cierra «de paso»: cada una necesita su
propia migración verificada (R8).

## 4. Seguridad — cómo está realmente

- Sesión: cookie httpOnly firmada con HMAC-SHA256, 7 días (`lib/auth/session.ts`).
- Tutores: scrypt + `timingSafeEqual`. Contraseña inicial derivada del CURP del hijo.
- **RLS no autoriza nada: solo cierra la puerta a `anon`.** El servidor usa `service_role` (`lib/supabase/server.ts`, C19); `supabase/crear-rls-cerrar-anon.sql` (**sin aplicar**, pendiente
  `rls-tablas-publicas`) deja RLS sin políticas en todo `public`. La autorización real vive en TypeScript. Desde el PROMPT-2, la decisión «qué puede un rol» está
  centralizada en `lib/auth/permisos.ts` (`exigir()` al inicio de cada Server Action);
  las decisiones de alcance «sobre quién» se conservan ortogonales
  (`resolverAccesoAlumno`, `nivelAccesoProfesor`). Es una decisión consciente, pero
  significa que **un bug de autorización en TS es un bug de seguridad sin red debajo**.
- **`directivo` es un supervisor global**: tiene `asistencia.subir`, `ciclo.ver` y
  `justificacion.solicitar` para operar sin depender de asignaciones (R-4). Consecuencia
  intencionada: puede **solicitar y aprobar** la misma justificación.
- **Propiedad de materias (2026-11-17)**: el dueño vive SOLO en `asignaciones_profesor` y lo asigna el técnico (un dueño activo por materia). Subir asistencia es **capturar**: no traspasa la materia; la fila guarda quién la capturó (`profesor_id` de sesión) contra la clave natural alumno + materia + día. El profesor **ve y anula** sus materias asignadas aunque las capture otro, más lo que él capturó (`alcance-profesor-puro.ts`, 2026-11-18).
- **Justificantes (2026-10-01)**: envían padre y directivo; el profesor justifica solo materias **asignadas** a él o sin dueño (`justificar_clase`), el directivo el día completo; efecto derivado al leer (`justificacion-dias.ts`).
- **Reportes, citas, historial médico (2026-10-01)**: reportes no anulados en Notificaciones (`reporte.ver_propios`); citas solo en la agenda del directivo (`agenda-citas-puro.ts`); el historial médico solo se añade. Dirección los consulta por alumno en Alumnos / Tutores (`alumno.ver_expediente`, PROMPT U).
- **Comentario personal del alumno (2026-11-17)**: lo escriben directivo, administración y tutor VINCULADO, con capacidad propia (`alumno.editar_comentario_personal`) y regla de alcance en `comentario-personal-puro.ts`; el técnico queda fuera aunque tenga `editar_datos_personales`. El alumno solo LEE; el maestro usa el tablón firmado (`alumno.comentar`).
- Todo `scripts/` corre con `service_role` y salta RLS. No hay entorno de staging.

## 5. Estado de datos — última medición conocida

> Cifras del **2026-09-06**. Antes de apoyarse en cualquiera, volver a correr el script
> que las produjo: son una foto, no un invariante.

- **Un solo periodo**: `2026-2027` (`7cf5cca7`), operativo.
- Grupos / materias activas / inscripciones activas / bloques de horario:
  **24 / 241 / 357 / 168**. **0 CURPs con más de una inscripción activa.**
- Calendario del operativo: **77 filas** por `periodo_id` (73 clase, 3 descanso, 1 festivo).
- `asistencia_alumnos` y `clases_impartidas`: **0 filas** — vaciadas el 2026-11-16 a petición (4 642 + 100 eran de prueba, sin copia; ninguna FK apuntaba a ellas).
- **PROFESORES**: **24** cuentas (2026-11-12): 21 **técnico**, 22 **administración escolar**, 23 **servicio
  escolar**, 24 **DIRECTIVO** genérica (clave aleatoria). `ALUMNOS.es_prueba`: la lee SOLO `alumnos-prueba.ts`; 0 marcados.

Lo que de aquí es un **pendiente** —68 filas sin `periodo_id`, claves compartidas,
`asignaciones_profesor` en 0— vive **solo** en
`docs/sistema/pendientes.json`, con su comando de verificación.

## 5b. Inscripciones y credenciales — decisiones cerradas

`inscripciones_alumno.decision_manual` congela la decisión humana por CURP y las
cuentas de profesor quedaron marcadas con `debe_cambiar_credenciales`. El **qué** está
en el GLOSARIO y en el código; el **relato** del cambio, en la BITACORA.
**Alta manual (2026-10-24, PROMPT W)**: Personas › Alumnos › Inscripciones da de alta a UN alumno
(`ALUMNOS` + inscripción en el operativo + tutor opcional) componiendo las escrituras que ya
existían (`alta-manual-alumno.ts`); capacidad `alumno.cargar_roster`, +`tutor.crear` si lleva tutor. **Carga del roster (2026-10-25)**: acepta `numero_control` (único: valida, completa y descarta con su motivo el repetido) y baja el roster del ciclo como `.xlsx` con grado, grupo y carrera — encabezados que la propia carga reconoce, para rellenar y volver a subir (`plantilla-roster-puro.ts`).
**Roster de tutores (2026-10-25)**: Personas › Tutores suma *Editar*, *Quitar tutor* y *Borrar roster* (`tutor.editar`/`.borrar`/`.borrar_roster`, **solo técnico**); «borrar» es siempre `activo = false` y vaciar pide una confirmación con el número de tutores dentro (`tutores-borrado-puro.ts`). Administración escolar estrena pestaña **Notificaciones**: a quién le falta CURP, nombre o número de control (`datos-incompletos-puro.ts`, solo lectura).
**Boleta generada (PROMPT X)**: el directivo activa la de un parcial (plantel, grado o grupo, `boleta.activar`); alumno/tutor la ven en Perfil › Boleta, armada al leer con la nota `promedio` actual (`boleta-puro.ts`). **Registro por parcial (PROMPT AD)**: dirección sube el libro de SISEMS (`registro_parciales`) y lo activa aparte (`documento`); pendiente `sql-registro-parciales`.

## 6. Pendiente humano (no lo puede hacer un agente)

**Fuente única: `docs/sistema/pendientes.json`** — la que lee y renderiza
`npm run panel`. Cada entrada lleva riesgo, quién y su comando `verificar`. Aquí no
se duplica (R6): el texto anterior de esta sección, con sus mediciones, se conserva
en `docs/historial/BITACORA-2026-09.md`. Antes de apoyarse en un pendiente, correr
su `verificar`.
## 7. Estructura del repositorio

Dónde va cada cosa: `docs/normativo/ORDEN.md`.

```
app/      actions/ · components/ (paneles) · components/ui/ (primitivas) · components/oceano/ (shell)
lib/      escolar/<9 familias> + transversales en la raíz · auth/ · supabase/
scripts/  vivos · _peligrosos/ (no ejecutar) · _archivo/ (no re-ejecutar)
docs/     normativo/ (obliga) · sistema/ (el presente) · historial/ (el pasado)
```

Red de pruebas: **74 suites** y un workflow de CI que las corre junto a tipos, lint,
permisos y build (`.github/workflows/verificacion.yml` es la lista viva).

**Dos de ellas no prueban un módulo: `test-orden` (el repo) y `test-gen-contexto` (el índice y el generador).** `scripts/test-orden.mjs` es la
mitad mecánica de `ORDEN.md` —capas, scripts, raíz, tamaño de archivo, composición de
UI, entrada validada, extensión explícita en `lib/`, exports de `"use server"`, qué
tablas son de sistema, la unicidad de `onConflict` y `test:ci` fiel al workflow— y
existe porque esas reglas eran prosa en un repo que tocan dos
agentes de IA. Correrlo dice en qué estado está cada regla; el histórico de lo que
cerró, en `MAPA-DEL-SISTEMA.md` §2b.

Desde el 2026-09-19 el CI también vigila **la documentación**, no solo el código:
`scripts/verificar-docs.mjs` falla si un documento del presente cita un archivo
retirado o si la lectura de arranque pasa de su techo de tokens. Misma razón que
las otras dos verificaciones: una regla que nada comprueba se degrada sola.

**Cómo se llegó hasta aquí → `docs/historial/BITACORA-2026-09.md`.**

## 8. Cómo se valida un cambio

Ver `AGENTS.md` §Antes de dar un cambio por bueno.
