# PROMPT AD — Registro de calificaciones por parcial: dirección sube el libro, el alumno lo ve activado

Lo redactó Claude el 2026-11-26. Dominio: calificaciones → boleta. El peso lo calculó
`node scripts/diag-peso-cambio.mjs` sobre cada parte:

| Parte | Quién | Qué | Peso |
|---|---|---|---|
| **A** | Claude | El SQL `crear-registro-parciales.sql` y `agregar-documento-boletas-activacion.sql`, la capacidad `registro_parciales.cargar`, la clasificación de las tablas y el filtro `documento = 'boleta'` en `boleta.ts` | **8/14 → Claude** (ESQUEMA + IDENTIDAD) |
| **B** | Cline | Módulo puro, I/O, actions, pantallas, navegación, suite y diagnóstico | **3/14 → Cline** |

**Este prompt es la Parte B.** La Parte A tiene que estar en `main` y su SQL aplicado; lo
comprueba el paso 1 de MEDICIÓN. Si `registro_parciales.cargar` no existe en
`lib/auth/capacidades.ts`, o `registro_parciales` responde 404, **para y avisa**.

---

## OBJETIVO

1. El **directivo** sube en **Grupos/Boleta › Boleta › Registro de parciales** el libro
   `REGISTRO_DE_CALIFICACIONES_<ciclo>.xlsx`. Es un libro con una hoja por grupo, la CURP
   de cada alumno y, por materia, las columnas PARCIAL 1/2/3. Antes de escribir nada ve una
   **previsualización por hoja** con semáforo, y confirma **hoja por hoja**.
2. El directivo **activa el registro** por parcial, para todo el plantel, un grado o un
   grupo. Usa la misma pantalla de **Activación** que la boleta, pero **la activación es
   independiente**: activar o desactivar una no toca la otra.
3. Con el registro activado, el **alumno** y el **tutor** ven en **Perfil › Boleta**, debajo
   de la boleta, un segundo documento: el **registro de calificaciones**. Muestra todos los
   parciales cargados hasta el parcial activado, con el promedio calculado en vivo.
4. El directivo, en **Consultar boleta de alumno**, y **Administración escolar**, en
   **Alumnos › Boleta**, ven ese documento aunque no esté activado.

## CONTEXTO (presupuesto acotado: no leer nada más)

El paquete se generó con `node scripts/gen-contexto.mjs --tarea=crear lib/escolar/administracion app/actions app/components lib/navegacion lib/validacion`:

- **Cualquier cambio** → `AGENTS.md` · `ESTADO-ACTUAL.md` · `RUMBO.md` · `docs/normativo/REGLAS_NO_HACER.md` · `docs/normativo/INVARIANTES.md` · `docs/normativo/GLOSARIO.md`
- **Crear archivo, función o script** → + `docs/normativo/ORDEN.md`
- **Server Action nueva** → + `docs/sistema/MATRIZ-PERMISOS.md` (§3 y la entrada de §5)
- **Pieza visual** → + `docs/sistema/MATRIZ-UX.md` §3

El molde es el PROMPT X (`docs/historial/prompts/PROMPT_X_BOLETA_GENERADA.md`): **copiar el
patrón, no el archivo**. Términos del glosario: `periodos.id`, `periodos_evaluacion`,
`inscripciones_alumno`, `grupos.id`, `PROFESORES.ID`, «ciclo operativo».

## ESTADO ACTUAL (lo verificó Claude el 2026-11-26: no re-investigar)

**El libro.** Está en `Desktop\DOCUMENTOS CETAC23\Calificaciones\REGISTRO_DE_CALIFICACIONES_AGO_2026_ENE_2027.xlsx`,
**fuera del repo, y no se copia al repo**: trae CURP y nombres. Tiene 10 hojas (`1A 1B 1C 1D
3RHA 3RHB 3MCA 5RHB 5RHA 5MCA`) y la misma forma en todas:
- `A2:B2` dice «SEMESTRE:» y `C2` trae PRIMERO, TERCERO o QUINTO.
- `C3` trae la carrera: vacía en 1º, «RECURSOS HUMANOS» o «MECATRÓNICA».
- `C4` trae la letra del grupo.
- **Fila 5**: el nombre de la materia, combinado sobre sus 3 columnas a partir de `D`.
- **Fila 6**: `PARCIAL 1 | PARCIAL 2 | PARCIAL 3`. No hay columna PROMEDIO.
- **Fila 7 en adelante**: `A` No. · `B` NOMBRE · `C` CURP.
- Las materias normales tienen la lista desplegable `5,6,7,8,9,10`. La socioemocional (su
  nombre contiene «socioemocional»: «Formación Socioemocional» o «Socioemocionales») tiene
  `AC,NA`.
- Pesa **1,3 MB por el logo**. Next limita el cuerpo de una Server Action a **1 MB** y
  `next.config.ts` no lo cambia. Por eso **el archivo no viaja al servidor** (decisión 2).
- Hoy está vacío (0 notas). Tiene 362 alumnos, y **los 362 tienen inscripción activa en el
  grupo de su hoja**, medido contra `inscripciones_alumno` el 2026-11-26.

**Los nombres de materia del libro no coinciden con la base, y no tienen por qué.** El
libro dice «Conciencia Histórica II» donde la base dice III, y «Submódulo I» donde la base
dice «Módulo II. Submódulo I. Dibuja planos mecánicos». Los del libro son los que se suben a
SISEMS: **se guardan y se muestran tal cual** (decisión 1). No se mapean contra
`grupo_materias`.

**Grupos del ciclo.** Los da `listarGruposPeriodoAdmin(supabase, periodoId)`
(`lib/escolar/catalogo/inscripciones-borrador.ts:38`) → `{ id, grado, grupo, carreraClave,
activo }`. Los grados van de `1RO` a `6TO`. `carreraClave` vale `RH`, `MECATRONICA` o null
en 1º. **La letra se repite entre carreras**: «3RO A» existe en RH y en MECATRÓNICA. Los
alumnos de un grupo salen de `obtenerCurpsInscritasGrupo` (`asistencia/asistencia-configuracion.ts:193`)
más `nombresDeAlumnos` (`administracion/constancia.ts:52`).

**Parciales.** `resolverOperativoConParciales(supabase)` (`lib/escolar/ciclo/evaluaciones.ts:439`)
da P1 del 31-ago al 25-sep, P2 del 28-sep al 6-nov y P3 del 9-nov al 11-dic de 2026, cada
uno con su `numero`.

**Boleta (PROMPT X), que se reutiliza sin copiarla.**
- `lib/escolar/administracion/boleta-puro.ts` trae `redondearBoleta`, `activacionQueAplica`
  (gana grupo, luego grado, luego plantel), `validarActivacion`, `etiquetaGrupoBoleta`,
  `alcanceVistaBoleta` y las constantes de texto.
- `lib/escolar/administracion/boleta.ts` trae `leerActivacionesVigentes`, `activarBoleta`
  (RPC), `desactivarBoleta` y `contextoActivacionBoletas`.
- `app/actions/boletas.ts` trae las 5 actions de la boleta.
- `app/components/boleta-vista.tsx` trae `HojaBoleta` (unidades `cqw`, `SEPLogo.png`) y
  `BoletaAlumnoPanel`.
- `app/components/boletas-activacion-panel.tsx` trae la Activación y Consultar boleta.
- `app/components/ui/visor-con-zoom.tsx` es el visor.
- `app/components/ui/selector-archivo.tsx` es **el único** selector de archivo del portal.
- La navegación vive en `mapa-navegacion.ts:230`
  (`act("boleta", "Boleta", ["Activación", "Consultar boleta de alumno"])`) y en
  `contenido-directivo.ts:112-118` (`MODO_*`, `vistaBoletas`).

**Parte A (la deja Claude en `main` antes de empezar):**

```
registro_parciales(
  id uuid pk, periodo_id uuid → periodos, evaluacion_id uuid → periodos_evaluacion,
  grupo_id uuid → grupos, curp text, materia text (tal cual el libro), orden smallint
  (posición de la materia en la hoja), socioemocional bool,
  valor smallint null CHECK 5..10, texto text null CHECK in ('AC','NA'),
  carga_id uuid → registro_parciales_cargas, actualizado_en timestamptz)
  CHECK: socioemocional ⇒ texto no nulo y valor nulo · si no ⇒ valor no nulo y texto nulo
  UNIQUE (evaluacion_id, grupo_id, curp, materia)
registro_parciales_cargas(id uuid pk, periodo_id, grupo_id, archivo text, hoja text,
  cargada_por bigint (PROFESORES.ID), cargada_en timestamptz, alumnos int, notas int)
cargar_registro_parciales(p_periodo uuid, p_grupo uuid, p_por bigint, p_archivo text,
  p_hoja text, p_alumnos int, p_filas jsonb) → uuid de la carga
  -- en UNA transacción: inserta la carga y hace upsert de cada fila
  -- (evaluacion_id, curp, materia, orden, socioemocional, valor, texto).
  -- Valida que grupo y parciales pertenecen a p_periodo. Lo que no viene, no se toca.
boletas_activacion.documento text not null default 'boleta'
  CHECK in ('boleta','registro_parciales'); el índice único de la vigente lo incluye.
activar_boleta(6 args, misma firma): ahora cierra solo la vigente con documento 'boleta'.
activar_documento(p_documento, p_periodo, p_evaluacion, p_alcance, p_grado, p_grupo, p_por)
  → uuid: lo mismo para cualquier documento de la lista blanca. activarBoleta (TS) llama a
  activar_documento con el documento elegido.
lib/auth/capacidades.ts: "registro_parciales.cargar" (solo directivo, en permisos.ts).
lib/escolar/tables.ts: TABLA_REGISTRO_PARCIALES, TABLA_REGISTRO_PARCIALES_CARGAS;
  ambas clasificadas en tablas-sistema.ts (C15). RLS activa y sin políticas (C20).
boleta.ts: leerActivacionesVigentes filtra documento = 'boleta' (la boleta no cambia).
```

## DECISIONES TOMADAS (no las reabras)

1. **El libro manda en los nombres.** La materia se guarda como el texto de la fila 5,
   recortado y con los espacios repetidos colapsados, **sin cambiar mayúsculas ni
   acentos**. Se muestra igual, en el orden de la hoja (`orden`). Las materias que la base
   tiene y el libro no, como los talleres que no van a SISEMS, **no se mencionan**. Por eso
   `registro_parciales` **no lleva `grupo_materia_id`**. Es la excepción documentada al
   modelo B (CONTRATO §2, «Identidad»): esto es el registro que va a SISEMS, no las notas del
   profesor, y su dueño es dirección.
2. **El archivo se lee en el navegador.** `SelectorArchivo` con `accept=".xlsx"` y
   `await import("xlsx")` solo en ese panel. El navegador manda a la action, por hoja,
   `{ nombre, celdas }`, donde `celdas` es la cuadrícula de valores (texto o número) desde la
   fila 1 hasta la última fila con CURP y desde la columna A hasta la última no vacía. No se
   mandan fórmulas, estilos ni imágenes. Límites del esquema: 30 hojas, 120 filas y 60
   columnas por hoja; si se pasa, se rechaza con su motivo. **El navegador no decide nada**:
   el análisis entero lo hace el servidor, y otra vez al confirmar (decisión 5).
3. **De qué grupo es cada hoja.** Se decide por el **contenido**, no por el nombre de la hoja:
   - `C2` da el semestre: PRIMERO→`1RO`, SEGUNDO→`2DO`, … SEXTO→`6TO`.
   - `C3` da la carrera: vacía→sin carrera, «RECURSOS HUMANOS»→`RH`, «MECATRÓNICA» o
     «MECATRONICA»→`MECATRONICA`. Se compara normalizada, sin acentos y en mayúsculas.
   - `C4` da la letra.

   Tiene que resolver a **exactamente un** grupo del ciclo operativo. Si no hay ninguno o
   hay más de uno, la hoja sale ✗ con el motivo: «3RHB: no hay grupo 3RO B RH en el ciclo».
   La tabla de carreras vive en el puro, como una constante.
4. **Cómo se lee cada celda.**
   - **Parcial:** el número de «PARCIAL n» de la fila 6 se empareja con el
     `periodos_evaluacion.numero` del ciclo operativo. Si un número no existe, la hoja sale ✗.
   - **Materia de cada columna:** la última fila 5 no vacía a su izquierda, desde `D`.
   - **Materia normal:** solo **enteros del 5 al 10**. Se aceptan `8`, `"8"` y `8.0`. Una
     celda con `NA`, `AC`, `4`, `11`, `7.5` o texto hace que la hoja salga ✗, con cada
     celda nombrada: «3RHA E12: “NA” no vale en Inglés III (solo 5 a 10)».
   - **Socioemocional:** solo `AC` o `NA`, en mayúsculas o minúsculas y sin espacios. Una
     celda con otra cosa también saca la hoja ✗, igual que arriba.
   - **Celda vacía:** no se escribe. **Lo que ya había se queda.** La última nota que entra
     manda; una subida con P3 vacío no borra el P3 anterior.
5. **El alumno se identifica por la CURP de la columna C**, leída con `curpCanonica(celda)`
   (`lib/escolar/materia/calificaciones-puro.ts:78`, la misma de la subida del profesor:
   reutilizar, no copiar). Una celda que no da CURP saca la hoja ✗. Y **siempre por CURP**:
   el nombre solo se enseña.
   - Una CURP que no está inscrita activa en **ese** grupo (`inscripciones_alumno`) no
     bloquea: la hoja sale ⚠ y esa fila no se escribe. El aviso dice «fila 12, GARCÍA …:
     su CURP no está inscrita en 3RO A RH».
   - Una CURP repetida en la hoja saca la hoja ✗.
6. **Previsualizar → confirmar** (CONTRATO §2, «Datos»).
   - La previsualización **no escribe**. Muestra una fila por hoja con su semáforo, el grupo
     resuelto (`etiquetaGrupoBoleta`), los alumnos, las materias (con la socioemocional
     marcada), los parciales que traen datos, las notas que se escribirían y la lista
     desplegable de avisos y errores.
   - Cada hoja ✓ o ⚠ tiene su botón **«Cargar esta hoja»**. Una hoja ✗ no se puede cargar.
   - Al confirmar, la action **vuelve a analizar** la hoja que mandó el navegador. Si el
     resultado no es ✓ o ⚠, no escribe. Escribe con **una sola** llamada a
     `cargar_registro_parciales` (RPC de la Parte A, transaccional).
7. **El recibo.** Debajo de la subida va una lista por grupo de la **última carga**:
   «3RO A RH · cargado el 26/11/2026 por {nombre} · 31 alumnos · 248 notas». Sale de
   `registro_parciales_cargas`. Para reemplazar, se sube otra vez el libro.
8. **Qué se calcula, en el puro y en vivo** (nada de esto se guarda):
   - **Promedio de una materia normal:** la media de los parciales **visibles** con nota,
     redondeada con `redondearBoleta` a `DECIMALES_PROMEDIO_REGISTRO = 0`, una constante
     propia del módulo. Sin ninguna nota: «—».
   - **Promedio general:** la media de los promedios de materia que existen, redondeada
     igual. **La socioemocional no entra en ningún promedio.**
   - **Socioemocional:** va en su propio renglón, debajo de la tabla, con AC o NA por
     parcial. Equivale a 10 (AC) o 5 (NA). La equivalencia es una constante del puro, por
     si algún día se pide, **pero no se muestra ni se promedia**.
9. **Qué ve cada quien.** `exigir("calificacion.ver")` más el alcance, con
   `alcanceVistaBoleta(modo)`. Como en la boleta, es una lista blanca.
   - **Alumno y tutor:** pasan por `resolverAccesoAlumno`. Solo ven el registro si hay una
     activación con `documento = 'registro_parciales'` que les aplica (`activacionQueAplica`,
     la misma precedencia que la boleta). El parcial de esa activación es **«hasta dónde se
     ve»**: con el P2 activado se ven las columnas P1 y P2, aunque el P3 ya esté cargado. Sin
     activación, ven «El registro de calificaciones aún no está disponible.» El cliente nunca
     manda el parcial.
   - **Directivo y administración:** ven todos los parciales cargados, sin activación. Ven
     además la marca «Activado para este alumno: sí, hasta {Parcial n} / no».
   - **Cualquier otro rol:** nada.
10. **Subir.** Pide `exigir("registro_parciales.cargar")`. El servidor pone `periodoId` con
    `resolverOperativoConParciales` y `p_por = Number(sesion.profesorId)`. El cliente
    **nunca** manda `periodoId`, `grupoId` ni `evaluacionId`: salen del análisis.
11. **Activar.** Es la misma pantalla de Activación con un campo más, **Documento**: «Boleta»
    o «Registro de calificaciones». Las vigentes muestran su documento («Registro · Parcial 2
    · Todo el plantel · desde 26/11/2026»). `activarBoleta` y `desactivarBoleta` reciben el
    documento. `validarActivacion` valida el documento con una lista blanca de dos valores,
    y el aviso «sustituye a la vigente» solo compara con las vigentes del **mismo**
    documento.
12. **La hoja del registro.** Sigue el molde de `HojaBoleta`, como componente hermano en el
    mismo archivo o en `registro-parciales-vista.tsx`. No es una copia: lo común (encabezado
    con logo, plantel, C.C.T. y datos del alumno) se extrae a una pieza compartida si hace
    falta, sin cambiar la boleta. Orden de la hoja:
    - El título «REGISTRO DE CALIFICACIONES».
    - Una línea con «Ciclo {periodos.nombre} · hasta {Parcial n}». El personal no tiene
      tope y ve «todos los parciales cargados».
    - Los mismos datos del alumno que la boleta.
    - La tabla **Materia | P1 | P2 | P3 | Promedio**, solo con las columnas visibles. Una
      celda sin nota lleva «—».
    - La fila **Promedio general**.
    - Debajo, el renglón **Socioemocional** («{nombre tal cual} · P1 AC · P2 NA»).
    - La leyenda «Documento informativo, sin validez oficial.».

    Va dentro de `visor-con-zoom` y solo se ve en pantalla, sin botón de imprimir, igual que
    la boleta.
13. **Navegación.**
    - **Directivo:** `act("boleta", "Boleta", ["Activación", "Consultar boleta de alumno",
      "Registro de parciales"])`. Lleva `MODO_REGISTRO_PARCIALES` y `vistaBoletas` devuelve
      `"registro"` por IGUALDAD.
    - **Alumno, tutor y administración:** **no cambia ninguna ruta.** La pieza
      `perfil-boleta` pinta debajo de la boleta `RegistroParcialesAlumno({ curp })`, que llama
      a su propia action al montarse.

## ARCHIVOS

| Archivo | Qué |
|---|---|
| `lib/escolar/administracion/registro-parciales-puro.ts` (nuevo) | **Puro.** `resolverGrupoDeHoja`, `leerEncabezados`, `leerCelda`, `analizarHoja(hoja, ctx)` → `{ estado: "ok"\|"aviso"\|"error", grupo, alumnos, materias, parciales, filas, avisos, errores }`, `analizarLibro`, `promedioMateria`, `promedioGeneralRegistro`, `parcialesVisibles(activacion, parciales)`, `armarRegistro(datos)` → `RegistroArmado`, y las constantes de las decisiones 3, 8 y 12. Importa de `./boleta-puro.ts` y de `./constancia-puro.ts`, sin copiar. |
| `lib/escolar/administracion/registro-parciales.ts` (nuevo) | I/O. `contextoAnalisis(supabase)`, que trae grupos, parciales y CURPs inscritas por grupo **en pocas consultas** (no una por alumno). Además `cargarHoja` (RPC), `ultimasCargas` y `registroDeAlumno(supabase, curp, { alcance })`. |
| `lib/escolar/administracion/boleta.ts` · `boleta-puro.ts` | Llevan `documento` en activar, desactivar, vigentes y validación (decisión 11). La boleta se sigue viendo igual. |
| `lib/validacion/esquemas-puro.ts` | `esquemaLibroRegistro`, `esquemaHojaRegistro`, `esquemaRegistroAlumno` y `documento` en los esquemas de activación. |
| `app/actions/registro-parciales.ts` (nuevo) | `"use server"`: `actionPrevisualizarRegistro`, `actionCargarHojaRegistro`, `actionUltimasCargasRegistro` y `actionRegistroAlumno`. El orden es exigir → `leerEntrada` → delegar. Sin `.from()` (C14). |
| `app/actions/boletas.ts` | Pasa `documento` a activar y desactivar. |
| `app/components/registro-parciales-panel.tsx` (nuevo) | `"use client"`. La subida, la previsualización, cargar por hoja y el recibo (decisiones 2, 6 y 7). Usa `SelectorArchivo` y tokens `var(--oc-*)`. |
| `app/components/registro-parciales-vista.tsx` (nuevo, o hermano dentro de `boleta-vista.tsx`) | `HojaRegistro` y `RegistroParcialesAlumno({ curp })`. |
| `app/components/boletas-activacion-panel.tsx` | El campo Documento (decisión 11) y, en Consultar, la hoja del registro debajo de la boleta. |
| `app/components/boleta-vista.tsx` | `BoletaAlumnoPanel` pinta `RegistroParcialesAlumno` debajo de la boleta. |
| `lib/navegacion/mapa-navegacion.ts` · `contenido-directivo.ts` · `contenido-directivo-oceano.tsx` | Decisión 13. |
| `scripts/test-registro-parciales.mjs` (nuevo) | La suite del puro, con **un libro sintético** con la forma del real y CURPs inventadas con formato válido. **Nunca** con el libro real. |
| `scripts/test-boleta.mjs` · `scripts/test-rediseno-oceano.mjs` | Solo lo que cambia por `documento` y por el modo nuevo. Ningún invariante se afloja. |
| `scripts/diag-registro-parciales.mjs` (nuevo) | **LEE**, solo GET. Da: filas de `registro_parciales` por parcial, cargas por grupo, activaciones vigentes por documento y alcance, y alumnos inscritos por grupo del operativo. Sin CURPs ni nombres. Lleva su fila en `scripts/README.md` con `LEE(red)`. |
| `docs/sistema/MATRIZ-PERMISOS.md` | `npm run gen:matriz`. |
| `ESTADO-ACTUAL.md` | Una línea: registro por parcial, subido por dirección y con activación propia. |

## MEDICIÓN

1. **Precondición.** `registro_parciales.cargar` está en `lib/auth/capacidades.ts`. `GET
   /rest/v1/registro_parciales?select=id&limit=1` y `GET /rest/v1/boletas_activacion?select=documento&limit=1`
   responden 200. Si no, para.
2. Corre `npm run test:ci` **antes de tocar nada** y pega el resultado. Así una roja previa
   no se confunde con el cambio (lección del PROMPT X).
3. Crea `scripts/diag-registro-parciales.mjs`, que es lo único que se escribe antes de
   medir, córrelo y pega la salida. Debe dar: 0 filas · 0 cargas · 1 activación vigente de
   `boleta` (Parcial 2) · 0 de `registro_parciales` · 367 inscritos en 11 grupos.
4. **Prueba con el libro real, sin escribir.** Corre `analizarLibro` con el libro real
   (ruta del ESTADO ACTUAL) y el contexto real, con `node --conditions=react-server`. Pega
   **solo los conteos**: debe dar 10 hojas ✓, 362 alumnos, 0 avisos, 0 errores y 0 notas.
   No copies el libro al repo ni pegues CURPs o nombres.
5. Al terminar, corre otra vez el diag: **cifras idénticas**. No cargues hojas ni actives
   el registro contra la base: la prueba con sesión la hace el responsable.

## RESULTADO ESPERADO

- **Directivo:** en Boleta aparece el modo «Registro de parciales» con subida,
  previsualización, cargar por hoja y recibo. En Activación aparece el campo Documento.
- **Alumno y tutor:** sin activación del registro, ven la boleta como hoy y debajo el aviso.
  Con activación, la hoja del registro hasta el parcial activado.
- **Administración y Consultar:** el registro completo, con la marca de activación.
- **La boleta actual no cambia en nada.** Activar o desactivar el registro no toca la
  vigente de la boleta, y al revés. Hay una prueba que lo fija.
- **La suite cubre como mínimo:**
  - Resolución de grupo: 3RHB→3RO B RH, 3MCA→3RO A MECATRONICA y 1º sin carrera; un
    grupo inexistente y uno ambiguo salen ✗.
  - Materia de cada columna con celdas combinadas.
  - «PARCIAL 4» sale ✗.
  - Celdas: `8`, `"8"` y `8.0` → 8; `NA`, `AC`, `4`, `11` y `7.5` en una materia normal
    → ✗ con la celda nombrada; `ac` y ` NA ` en socioemocional valen; `B` en
    socioemocional sale ✗.
  - Una celda vacía no genera fila.
  - CURP no inscrita → ⚠ y la fila no se escribe; CURP repetida → ✗.
  - Promedio [8, 9, —] → 9; sin notas → «—».
  - El general ignora la socioemocional.
  - `parcialesVisibles` con P2 activado → P1 y P2.
  - Precedencia de activación grupo > grado > plantel, **por documento**.
  - `validarActivacion` rechaza un documento desconocido.

## REGLAS / SEGURIDAD / RENDIMIENTO

- El cliente **nunca** manda `periodoId`, `grupoId`, `evaluacionId` ni el parcial del
  alumno. Al confirmar, el servidor re-analiza todo.
- Una CURP ajena en `actionRegistroAlumno` con sesión de alumno no recibe nada. Lo decide
  `resolverAccesoAlumno`.
- `contextoAnalisis` cuesta 3 o 4 consultas para todo el libro, no una por hoja ni por
  alumno. `registroDeAlumno` lee las filas del alumno en **una** consulta. Las lecturas
  independientes van en `Promise.all`.
- `xlsx` se importa con `import()` dinámico solo en el panel de subida. No entra en el
  bundle del alumno.
- Ningún log imprime CURPs, nombres ni notas.

## ALCANCE

**SÍ:** lo de la tabla ARCHIVOS.
**NO:**
- `supabase/` y `lib/auth/`, que son de la Parte A.
- `calificaciones`, `calificaciones-normalizadas.ts`, la subida del profesor y
  `promediosDeAlumno`. **La boleta sigue saliendo de lo que sube el profesor.**
- `grupo_materias` y los alias.
- El apartado «Grupo».
- Los manuales de `things/`.
- El libro real: ni copiarlo, ni editarlo, ni guardarlo como fixture.

## VALIDACIÓN

```bash
node scripts/test-registro-parciales.mjs
node scripts/test-boleta.mjs
node scripts/test-rediseno-oceano.mjs
node scripts/test-permisos.mjs
node scripts/test-orden.mjs
npm run test:ci
```

## INFORME

Las 7 secciones de `ORDEN.md` §6.10:
- qué se hizo;
- quién lo ejecutó y qué pudo y no pudo hacer;
- cómo se ejecutó y se midió (antes → después);
- qué normas respetó (CONTRATO §2);
- el veredicto frente a la filosofía y la arquitectura;
- las desviaciones y decisiones propias;
- lo no verificado. Como mínimo: ninguna carga real, ninguna activación del registro y
  ninguna sesión de directivo, alumno o tutor.

## CONTRATO

```
CONTRATO (obligatorio):
1. Antes de tocar nada: correr el diagnóstico de solo lectura que aplique
   (scripts/README.md, columna LEE) y pegar la medición inicial.
2. La decisión va en un módulo puro y probable sin base de datos. La action
   solo valida sesión y delega. La lógica no vive en app/actions/.
3. Cambio aditivo. Nada destructivo, nada de borrar legacy, ninguna migración
   de datos sin autorización explícita en este mismo prompt.
4. No crear un camino paralelo a una fuente única existente
   (periodos para ciclo, inscripciones_alumno para alumno→grupo).
5. Validar: npm run test:ci (el CI completo) + la suite del módulo.
6. Volver a correr el diagnóstico del paso 1 y mostrar antes/después.
7. Entregar: qué archivos tocaste, por qué, y qué NO tocaste pudiendo hacerlo.
```

---

## NOTAS DE CLAUDE PARA LA PARTE A (no son para Cline)

- **¿Por qué una tabla propia y no `calificaciones` con `evaluacion_id`, como se propuso el
  19-nov?** Porque el usuario decidió el 26-nov que los nombres del libro mandan y no se
  mapean contra `grupo_materias`. `calificaciones` exige `grupo_materia_id`. Además, este
  registro es el documento que va a SISEMS, que es **otra** fuente de verdad, a propósito,
  distinta de lo que sube cada profesor. No es la R6: no duplica un concepto existente, es
  un concepto distinto con otro dueño (dirección). Va anotado en el comentario de la tabla.
- **`documento` es `not null default 'boleta'`.** Las filas que ya existen son boletas, así
  que el default las describe bien; no es un NOT NULL retroactivo que rompa nada.
- **El único `DROP` es el del índice** `ux_boletas_activacion_vigente`, que se recrea con
  `documento`. Sin él, una boleta y un registro vigentes del mismo alcance chocarían. No se
  pierde ningún dato.
- **`activar_boleta` NO cambia de firma.** Agregar un séptimo parámetro con default crearía
  una **segunda sobrecarga**, y cualquier llamada con 6 argumentos quedaría ambigua. Hoy hay
  una sola, `activar_boleta(uuid,uuid,text,text,uuid,bigint)`, medido el 2026-11-26. Se
  reemplaza su cuerpo (filtra `documento = 'boleta'`) y se crea `activar_documento` aparte.
  Así no hace falta ningún `DROP FUNCTION`.
- **RLS:** está medido el 2026-11-26. `boletas_activacion` tiene RLS activa y 0 políticas
  (ya la cerró `rls-cerrar-anon`). Las tablas nuevas van igual (C20). Las RPC llevan
  `revoke execute … from public, anon, authenticated` y `grant … to service_role`.
- **Aplicar:** lo aplica la persona en el SQL Editor, o Claude con `apply_migration` **si la
  persona lo pide expresamente**.

---

## EJECUCIÓN Y RETROALIMENTACIÓN (2026-11-26)

No lo ejecutó Cline. El usuario pidió «las dos partes» y lo implementó Claude entero, sin
commit. Informe: `docs/historial/informes/INFORME-PROMPT-AD-REGISTRO-PARCIALES.md`.

Correcciones que la ejecución le hizo a este prompt, para el siguiente que se redacte:

1. **`registro_parciales_cargas` lleva también `hoja`**, para que el recibo diga de qué hoja
   del libro vino cada carga. El prompt solo pedía `archivo`.
2. **El navegador recorta cada hoja** hasta la última CURP y la última columna con algo. Las
   hojas reales traen formato hasta la fila ~1000, y sin recortar no pasan la cota de 120
   filas. Es transporte, no decisión.
3. **`leerActivacionesVigentes` lee TODOS los documentos** y quien lo usa filtra con
   `activacionesDe`. Es una sola lectura para la boleta y el registro, y tolera la columna
   `documento` ausente (42703): sin ella, todo es boleta.
4. **Medir la red de pruebas cuenta como ESTADO.** Una suite nueva sube el número de
   `ESTADO-ACTUAL.md` (68 → 69), y `verificar:estado` lo exige en el mismo cambio. El prompt
   no lo pedía.
5. **La prueba del libro real no pudo usar la clave de servicio desde un script propio**: el
   clasificador lo bloqueó. Se hizo en dos mitades:
   - el puro con el libro real y el ciclo real (24 grupos, 3 parciales);
   - las inscripciones medidas aparte con SQL de solo lectura por el conector.
6. **La hoja se verificó sin sesión.** `boleta-vista.tsx` se transpiló con `typescript`,
   `HojaRegistro` se renderizó con `react-dom/server` y el HTML se sirvió con una
   configuración temporal en el `launch.json` de `web/`, que no está en git y ya se retiró.
7. **La línea de ESTADO también paga arranque.** La primera versión pasó el techo:
   10 612 tokens contra 10 500. Se dejó en una frase corta y se compactó la de la boleta
   (fuera la fecha y el `.sql` ya aplicado), y quedó en 10 495. El prompt pedía «una
   línea» sin decir cuánto cabe: cabe poco más de una frase.
