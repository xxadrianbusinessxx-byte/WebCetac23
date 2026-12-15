# PROMPT AH — Plantillas Excel: boleta, registro, calificaciones y asistencia tal cual su Excel

Lo redactó Claude el 2026-12-15 a partir de las respuestas del responsable (misma fecha).
**Sustituye al PROMPT AG**, que el responsable rechazó porque el editor de bloques no era lo
que pidió: «la edición es de un excel literal como el que tenemos de plantilla, y la
producción es la conversión o el resultado a partir del excel editado». El PR #6 se cerró sin
unir. La rama `prompt-ag-plantillas-vista` queda solo como referencia y **no se reusa su
código**.

| Parte | Quién | Qué | Depende de |
|---|---|---|---|
| **A** | Claude | SQL `crear-plantillas-excel.sql`, bucket privado, capacidades, diagnóstico y pendientes | — |
| **B** | implementador | Modelo puro de la hoja (leer, recortar y estilos), lector ExcelJS, I/O, actions y suite | A |
| **C** | implementador | La pieza `HojaExcel` y las cuatro vistas del alumno dibujadas desde su Excel; **sin Excel publicado se ven igual que hoy** | B |
| **D** | implementador | Plantillas de la escuela y del profesor (bajar, subir y restablecer), y las subidas actuales guardando su archivo | B, C |

«Implementador» es el taller NVIDIA (`Desktop/web/implementador`) o Cline. Claude revisa cada
parte. Va una parte por commit, cada una con `npm run test:ci` en verde y su medición antes y
después.

---

## OBJETIVO

1. **El Excel es la plantilla.** Las plantillas son los `.xlsx` que la escuela ya usa: la de
   calificaciones de una materia (CURP y NOMBRE, a la que el profesor agrega sus columnas,
   porcentajes y fórmulas), la de asistencia, y el libro de SISEMS
   (`REGISTRO_DE_CALIFICACIONES_<ciclo>.xlsx`), del que salen la boleta y el registro por
   parcial. Se editan **en Excel**: se bajan, se cambian y se suben. No hay editor dentro de
   la web (decisión del responsable).
2. **La producción es el Excel corrido.** El alumno y su tutor ven, en la web, el
   **encabezado del Excel y su propia fila**, con los valores que calculó Excel y con su
   formato: celdas combinadas, anchos, negritas, colores y bordes.
3. **Un profesor puede reemplazar la plantilla** de su materia con su propio Excel. Si no lo
   hace, se usa la plantilla de la escuela.
4. **Sin ningún Excel publicado, todo se ve exactamente como hoy.**

## CONTEXTO (presupuesto acotado: no leer nada más)

Paquete de `node scripts/gen-contexto.mjs --tarea=crear lib/escolar app/actions app/components lib/auth`:

- **Cualquier cambio** → `AGENTS.md` · `ESTADO-ACTUAL.md` · `RUMBO.md` · `docs/normativo/REGLAS_NO_HACER.md` · `docs/normativo/INVARIANTES.md` · `docs/normativo/GLOSARIO.md`
- **Crear archivo, función, script o SQL** → + `docs/normativo/ORDEN.md` · SQL: `filosofia.estructural` §9-§10
- **Server Action nueva** → + `docs/sistema/MATRIZ-PERMISOS.md` (§3 y la entrada de §5)
- **Pieza visual** → + `docs/sistema/MATRIZ-UX.md` §3

Moldes (**copiar el patrón, no el archivo**):
- **Leer en el navegador sin subir:** el asistente de columnas (`materia-mapeo-columnas.tsx`).
- **Un archivo por clave en Storage, con su fila de metadatos:** `lib/calificaciones/storage.ts`.
- **Tabla ausente tolerada:** PROMPT X (`docs/historial/prompts/PROMPT_X_BOLETA_GENERADA.md`).

Términos del glosario: `grupo_materia_id`, `PROFESORES.ID`, «dueño activo», `periodos.id`.

## ESTADO ACTUAL (lo verificó Claude el 2026-12-15: no re-investigar)

**Cómo entra hoy cada Excel.** Ninguna de las tres subidas guarda el archivo: se lee, se
convierte a filas y se descarta.

| Excel | Se genera | Se sube y se lee | Fuente de verdad que escribe |
|---|---|---|---|
| Calificaciones de materia | `generarPlantillaMateriaXlsx` (`lib/escolar/materia/materias.ts`): hoja «Alumnos» con `CURP \| NOMBRE` | `actionSubirCalificacionesArchivo` → `archivoCsvAFilas` → `matrizATablaDeEntrada` (`lib/escolar/excel-a-registros.ts`) + el mapeo de columnas del profesor | `calificaciones` (actividades y parciales) |
| Asistencia | `generarPlantillaAsistencia` (`lib/escolar/asistencia/asistencia-plantillas.ts`): `CURP \| NOMBRE \| <fechas>`, con las filas `CLASES` y `MATERIA` | `analizarPlantillaAsistencia` → `previsualizarAsistencias` → `confirmarAsistencias` | `asistencia_alumnos` |
| Libro de SISEMS | No lo genera la web: Dirección lo trae | `registro-parciales-panel.tsx` lo lee **en el navegador** y manda una hoja por vez a `cargar_registro_parciales` | `registro_parciales` |

- **Encabezado en la primera fila.** `matrizATablaDeEntrada` y `analizarPlantillaAsistencia`
  toman como encabezado **la primera fila no vacía**. Una plantilla con un título encima de
  los encabezados hoy rompe las dos lecturas.
- **El libro de SISEMS tiene posiciones fijas.** `POSICIONES` en `registro-parciales-puro.ts`
  fija la materia en la fila 5, el parcial en la 6 y el primer alumno en la 7, con el nombre
  en B y la CURP en C. El libro real tiene 10 hojas, 64 filas y 33 columnas.
- **El formato no se lee hoy.** La única librería de Excel es `xlsx` 0.18.5 (SheetJS, edición
  comunitaria). Lee valores, celdas combinadas (`!merges`) y anchos (`!cols`), pero **no**
  estilos: colores, bordes ni fuentes.
- **La tabla `plantillas_vista` ya existe en producción, vacía.** La aplicó Claude el
  2026-12-15 para el PROMPT AG. Tiene:
  - las columnas `vista`, `alcance`, `grupo_materia_id`, `estado`, `contenido jsonb`,
    `version_esquema`, `editado_por` y `actualizado_en`, más `clave`, que es generada;
  - `unique (clave, estado)`, es decir, como máximo un borrador y una publicada;
  - un CHECK que admite alcance `materia` **solo en `calificaciones`**;
  - las RPC `guardar_borrador_plantilla` y `publicar_plantilla`, solo para `service_role`;
  - RLS activa y sin políticas.

  **`main` no tiene su archivo SQL ni sus capacidades**: viven en la rama rechazada.
- Hay 16 materias con dueño activo (`asignaciones_profesor`, `activo = true`).

## DECISIONES TOMADAS

**1. El Excel manda en lo que se ve; las tablas, en los datos.** El archivo subido es la
**presentación**. Las notas, la asistencia, el promedio de la boleta y todo cálculo siguen
saliendo de `calificaciones`, `asistencia_alumnos` y `registro_parciales`, que se escriben
como hoy desde **la misma subida**. No se crea una segunda fuente de verdad (CONTRATO §4).
Si la importación falla, el archivo **no** se guarda. Así, lo que se ve nunca contradice lo
que se importó.

**2. El alumno se identifica por CURP, nunca por nombre.** Una hoja vale si tiene una celda
cuyo texto normalizado es `CURP`. Esa celda fija **la fila de encabezado** y **la columna de
CURP**. Lo que está arriba y esa fila es el **encabezado**; lo que está abajo son las filas
de alumnos. Una hoja sin `CURP` se rechaza con este aviso: «Esta hoja no tiene una columna
CURP: así no se sabe de qué alumno es cada fila.» En el libro de SISEMS, la fila de
encabezado es la del parcial (`POSICIONES.filaParcial`) y la CURP va en `POSICIONES.columnaCurp`.

**3. Cada alumno recibe solo su fila.** El servidor recorta: encabezado + la fila cuya CURP
es la del alumno. Las filas de los demás **nunca salen del servidor**. Tampoco salen las
hojas de otros grupos, las celdas ocultas (columnas o filas con `hidden`) ni los comentarios.
Si la CURP no aparece, el alumno ve la vista de hoy, no un Excel vacío.

**4. Valores: los que guardó Excel.** No se recalculan fórmulas. Se muestra el resultado
guardado de cada celda (`result` en ExcelJS). Si una fórmula no tiene resultado guardado
(el archivo no se guardó en Excel), la celda se ve «—». Al subir, si **alguna** celda del
recorte de algún alumno no tiene resultado, se avisa: «Abre el archivo en Excel, guárdalo y
vuelve a subirlo: hay fórmulas sin calcular.» No se bloquea la subida.

**5. Dependencia nueva: `exceljs`, solo en el servidor.** El responsable aprobó el diseño con
esta librería el 2026-12-15. Es la única forma razonable de leer estilos, y su licencia es
MIT. Reglas:
- Solo la importan archivos con `import "server-only"`.
- Nunca entra en el bundle del navegador. Lo comprueba la suite (decisión 12).
- `xlsx` (SheetJS) se queda para todo lo que ya hace. No se migra nada a ExcelJS.

**6. Lista cerrada de formato.** De cada celda se lee solo lo siguiente:
- texto mostrado: el valor con su `numFmt` aplicado a lo básico (entero, decimales, `%` y
  fecha `dd/mm/aaaa`); cualquier otro formato sale como el valor tal cual;
- negrita, cursiva, tamaño de fuente (en pt, recortado a 6–28) y color de fuente;
- relleno sólido;
- alineación horizontal y vertical, y ajuste de texto;
- bordes finos o gruesos por lado.

Además: celdas combinadas, ancho de cada columna y alto de cada fila. Los colores se
aceptan solo como `#rrggbb`; los de tema o indexados se traducen con una tabla fija y, si
no hay traducción, se ignoran. **Nunca se muestran** imágenes, gráficas, hipervínculos,
validaciones ni formato condicional. Todo lo que no está en la lista se ignora.

**7. Dibujo.** `HojaExcel` dibuja una `<table>` con `colSpan` y `rowSpan` para las celdas
combinadas. El `style` de cada celda sale **solo** de `estiloDeCelda` (puro) y se dibuja como
texto de React, nunca con `dangerouslySetInnerHTML`. Con más columnas que pantalla, se
desplaza en horizontal dentro de `VisorConZoom`, como la boleta de hoy. En celular se ve
igual y se desplaza.

**8. Qué Excel ve cada vista.**

| Vista (lo que ve el alumno o tutor) | Excel | Clave |
|---|---|---|
| **Boleta** (Perfil › Boleta) | el libro de SISEMS del ciclo: hoja de su grupo, encabezado y su fila, **todas** las materias | `periodos.id` |
| **Registro por parcial** | el mismo libro, con las mismas reglas de activación de hoy (`documento`) | `periodos.id` |
| **Calificaciones de una materia** | el último Excel de calificaciones que subió el dueño de esa materia | `grupo_materia_id` |
| **Asistencia** (calendario) | el último Excel de asistencia de esa materia y ese parcial, **debajo** del calendario y no en su lugar | `grupo_materia_id` + `evaluacion_id` |

La boleta y el registro **siguen activándose como hoy** (`boleta.activar`, `documento`). El
Excel solo cambia **cómo** se ven, no **cuándo**. Por eso la boleta en Excel usa las notas
del libro, no `armarBoleta`: con el libro publicado y la boleta activada, el alumno ve el
libro; sin libro, ve la boleta de hoy.

En asistencia, el calendario se queda porque justificar y anular viven ahí. El Excel aparece
abajo, en una sección «Hoja de asistencia (parcial N)» plegada por defecto.

**9. Las plantillas que se bajan.** Hay dos niveles, que se guardan en `plantillas_vista`:

| Nivel | Quién | Vistas | Alcance |
|---|---|---|---|
| Escuela | directivo y Administración (`plantilla.editar`) | `calificaciones` y `asistencia` | `plantel` |
| Materia | el dueño activo (`plantilla.editar_materia`) | `calificaciones` y `asistencia` | `materia` |

- **Precedencia al bajar:** la de la materia, si no la de la escuela, y si no la generada de
  hoy (`generarPlantillaMateriaXlsx` / `generarPlantillaAsistencia`).
- **Al bajar, la web rellena la plantilla.** Toma el roster del grupo y lo escribe debajo de
  la fila de encabezado, en las columnas `CURP` y `NOMBRE`. En asistencia escribe además las
  fechas en la fila de encabezado, a partir de la columna siguiente a `NOMBRE`, y las filas
  `CLASES` y `MATERIA`, exactamente como hoy. **Lo demás de la plantilla queda intacto**:
  títulos, logos, colores, columnas extra y fórmulas. Si las fórmulas de la plantilla son
  más largas o más cortas que el roster, se avisa en la descarga. No se ajustan solas.
- **El libro de SISEMS no tiene plantilla para bajar**: Dirección lo trae ya hecho.
- **Borrador y publicada** se quedan como en la tabla: se sube como borrador, se revisa con
  la vista previa y se publica. **Restablecer** borra los dos y vuelve al nivel siguiente.

**10. Las lecturas aceptan títulos arriba del encabezado.** `matrizATablaDeEntrada` y
`analizarPlantillaAsistencia` dejan de tomar «la primera fila no vacía» y toman **la fila de
encabezado de la decisión 2** con la función pura `filaDeEncabezado(matriz)`. Si la primera
fila ya trae `CURP`, el resultado es **idéntico al de hoy**, y la suite lo fija con los
archivos de `things/archivos-prueba` y `things/pruebas-1D`. Ese es el único cambio en la
importación de datos.

**11. Dónde se guarda.**
- **Plantillas:** en `plantillas_vista` (decisión 13, Parte A), con `contenido` =
  `{ "ruta": "<ruta en Storage>", "nombre": "<nombre original>", "bytes": n, "sha256": "…" }`.
- **Excel publicados con datos:** en una tabla nueva, `excels_vista`, con una fila por clave
  (decisión 8) y reemplazo al subir otra vez. Columnas: `vista`, `periodo_id`,
  `grupo_materia_id`, `evaluacion_id`, `ruta`, `nombre`, `bytes`, `sha256`, `subido_por`
  (`PROFESORES.ID`) y `subido_en`.
- **Archivos:** en el bucket **privado** `excels-vista`. Solo los lee el servidor con
  `service_role`; el alumno nunca recibe una URL del archivo.
- **Recorte en caché:** el recorte por alumno se cachea con `conCacheReferencia("excels")`,
  con un TTL de 60 s y la clave `sha256 + curp`. Subir otro archivo cambia el `sha256`, y
  con eso la caché queda invalidada sola.

**12. Rendimiento.**
- **Alumno y tutor: 0 peticiones nuevas.** El recorte viaja dentro de la respuesta que ya
  pide cada vista, en `Promise.all` con sus datos. Ninguna vista hace un viaje aparte para
  el Excel.
- **Descarga del archivo:** se baja de Storage y se lee con ExcelJS **una vez por `sha256`**,
  y la hoja leída se cachea, no el archivo. Cota de lectura: 2 MB, 30 hojas, 300 filas y 80
  columnas; lo que pase de ahí se rechaza al subir.
- **ExcelJS fuera del navegador:** el informe pega el tamaño de la carga de `/oceano` de un
  alumno antes y después. Debe ser **el mismo**.

**13. Permisos.**
- **`plantilla.editar`** (directivo y Administración): subir, publicar y restablecer las
  plantillas de la escuela; también las de cualquier materia.
- **`plantilla.editar_materia`** (maestro, directivo y Administración): la de una materia. Al
  maestro se le exige además ser dueño activo (`duenoActivo`, en el servidor, en cada action).
- **Publicar el Excel con datos** no es una capacidad nueva. Ocurre dentro de las subidas que
  ya existen, con la capacidad que ya exigen: `calificacion.subir`, la de asistencia y la del
  libro.
- **Ver** no pide nada nuevo: quien ve la vista hoy, ve su recorte.

## MEDICIÓN

1. **Precondición (Parte B).** `plantilla.editar` y `plantilla.editar_materia` están en
   `lib/auth/capacidades.ts`. Además, `GET /rest/v1/excels_vista?select=id&limit=1` responde
   200. Si falta cualquiera, **para**.
2. Corre `npm run test:ci` **antes de tocar nada** y pega el resultado.
3. Corre `node scripts/diag-plantillas-excel.mjs` (lo crea la Parte A) y pega la salida.
   Debe dar: 0 plantillas · 0 Excel publicados · 16 materias con dueño activo · el bucket
   `excels-vista` existe y es privado.
4. **Parte B.** Lee con el lector nuevo los cuatro archivos de prueba (`things/archivos-prueba/*.xlsx`
   y `things/pruebas-1D/*.xlsx`) y el libro, y pega por cada uno: hojas, fila de
   encabezado, columna de CURP, alumnos encontrados y celdas sin resultado guardado. **No
   pegues CURPs, nombres ni notas.**
5. **Parte C, antes de tocar las vistas.** Anota, por vista, los textos que se ven hoy. La
   suite fija que **sin Excel publicado** se ven exactamente esos.
6. **Al terminar cada parte**: corre el diag otra vez. Las cifras deben ser **idénticas**:
   **no subas ni publiques nada contra la base**. La prueba con sesión la hace el
   responsable.

## RESULTADO ESPERADO

- **Sin Excel publicado:** las cuatro vistas se ven como hoy, para todos los roles.
- **Con el libro de SISEMS subido y la boleta activada:** el alumno ve en Perfil › Boleta el
  encabezado de la hoja de su grupo y su fila, con el formato del libro. El tutor ve lo mismo.
- **Con un Excel de calificaciones subido:** el alumno ve en Calificaciones › materia el
  encabezado y su fila, con los porcentajes y promedios que calculó Excel.
- **Profesor:** en Materias › Plantilla del alumno baja la plantilla de su materia (la suya,
  la de la escuela o la generada), la sube como borrador, la ve con un alumno de su grupo,
  la publica o la restablece. Solo ve materias con dueño activo = él.
- **Directivo y Administración:** en Administración › Plantillas hacen lo mismo con las de la
  escuela, y pueden entrar a la de cualquier materia.
- **Alumno, tutor, técnico y Servicio Escolar:** cualquier action de plantilla les responde
  «sin permiso».
- **La suite cubre como mínimo:**
  - `filaDeEncabezado`: `CURP` en la fila 1 da lo mismo que hoy; con 3 filas de título
    encima, encuentra la 4; sin `CURP`, error.
  - Las lecturas de calificaciones y asistencia dan **el mismo resultado que hoy** con los
    archivos de prueba.
  - Recorte: devuelve el encabezado y una sola fila; una CURP que no está da `null`; nunca
    hay otra CURP en la salida; omite filas y columnas ocultas.
  - Celdas combinadas que cruzan del encabezado a los datos: se recortan sin desbordar.
  - `estiloDeCelda`: solo produce propiedades de la lista cerrada; `"red"` o un color de tema
    sin traducción no producen `color`; el tamaño se recorta a 6–28 pt.
  - Fórmula sin resultado → «—» y el aviso de la decisión 4.
  - Cotas: 2 MB, 30 hojas, 300 filas y 80 columnas → error.
  - Rellenar la plantilla: el roster va debajo del encabezado; los títulos y las columnas
    extra quedan intactos; en asistencia, las fechas y las filas `CLASES` / `MATERIA` quedan
    como hoy.
  - `autorizarPlantillaExcel`: maestro dueño ✓, maestro no dueño ✗, maestro en la de la
    escuela ✗, directivo y Administración ✓ en todo, alumno, tutor, técnico y Servicio
    Escolar ✗.
  - Ningún archivo bajo `app/components/` importa `exceljs` ni un módulo que lo importe.

## REGLAS / SEGURIDAD / RENDIMIENTO

- **Nunca `dangerouslySetInnerHTML`.** El texto de las celdas se dibuja como texto de React.
- **El servidor valida todo al subir:** tipo (solo `.xlsx`; `.xls` y `.csv` no tienen
  formato), tamaño, cotas, `CURP` presente y, en las de materia, dueño activo.
- **Un profesor no toca la plantilla ni el Excel de una materia ajena**, ni pasando otro
  `grupoMateriaId`.
- **Ningún log** imprime CURPs, nombres, notas ni contenido de celdas.
- La boleta y el registro siguen siendo **solo pantalla**: sin imprimir ni exportar a PDF.
- Ningún archivo pasa de `LIMITE_LINEAS` (C9).
- `npm run lint` sin avisos nuevos.

## ALCANCE

**SÍ:** lo de ARCHIVOS, una parte por commit.

**NO:**
- `supabase/` y `lib/auth/` (son de la Parte A).
- Cómo se calculan notas, promedios, asistencia, la activación de boletas y el parser del
  libro (`registro-parciales-puro.ts`, salvo leer `POSICIONES`).
- El asistente de columnas: el mapeo sigue igual. Solo cambia de qué fila sale el encabezado
  (decisión 10).
- Un editor de hojas dentro de la web. Imprimir o exportar.
- Migrar a ExcelJS lo que ya hace SheetJS.
- Los manuales de `things/`.

## ARCHIVOS

### Parte A — Claude

| Archivo | Qué |
|---|---|
| `supabase/crear-plantillas-excel.sql` (nuevo) | Aditivo, idempotente y con fecha. Recoge `plantillas_vista` tal como existe (`create table if not exists`, para que C15 la vea) y amplía el CHECK de coherencia: alcance `materia` en `calificaciones` **y** `asistencia`. Crea `excels_vista` (unique por clave; RLS sin políticas), el bucket privado `excels-vista` y la RPC exclusiva `publicar_excel_vista` (reemplaza la fila de la clave y devuelve la ruta anterior para borrarla de Storage). |
| `lib/auth/capacidades.ts` · `lib/auth/permisos.ts` · `docs/sistema/MATRIZ-PERMISOS.md` §4 | `plantilla.editar` y `plantilla.editar_materia` (decisión 13). |
| `lib/escolar/tables.ts` | Clasifica `plantillas_vista` y `excels_vista`. |
| `scripts/diag-plantillas-excel.mjs` (nuevo, LEE) | Plantillas por nivel, Excel publicados por vista, claves repetidas, bucket privado, materias con dueño activo. Solo conteos. |
| `docs/sistema/pendientes.json` | `sql-plantillas-excel` (aplicar y verificar) y `plantillas-excel-sesion` (probar con sesión). Cierra `sql-plantillas-vista` como sustituido. |

### Parte B — modelo, lector, I/O y actions

| Archivo | Qué |
|---|---|
| `lib/escolar/excel-vista/hoja-excel-puro.ts` (nuevo) | Tipos (`HojaLeida`, `CeldaLeida`, `RecorteAlumno`), `filaDeEncabezado`, `columnaCurp`, `recortarParaAlumno`, `estiloDeCelda` (lista cerrada), `textoMostrado` (los `numFmt` de la decisión 6), cotas, `autorizarPlantillaExcel` y `rellenarRoster` (dónde va cada CURP y NOMBRE, y en asistencia las fechas, sin I/O). |
| `lib/escolar/excel-vista/leer-xlsx.ts` (nuevo, `server-only`) | ExcelJS → `HojaLeida[]`. Es lo **único** que importa `exceljs`, junto con `escribir-xlsx.ts`. |
| `lib/escolar/excel-vista/escribir-xlsx.ts` (nuevo, `server-only`) | Aplica `rellenarRoster` sobre la plantilla con ExcelJS y devuelve el `.xlsx`. |
| `lib/escolar/excel-vista/excel-vista.ts` (nuevo, I/O) | Storage + `plantillas_vista` + `excels_vista`: `plantillaParaBajar`, `subirPlantilla`, `publicarPlantilla`, `restablecerPlantilla`, `guardarExcelPublicado` y `recorteDeAlumno` (con caché). Tolera las tablas ausentes. |
| `lib/escolar/excel-a-registros.ts` · `lib/escolar/asistencia/asistencia-plantillas.ts` | Usan `filaDeEncabezado` (decisión 10). Nada más. |
| `lib/escolar/cache-referencia.ts` | Espacio `excels`, con TTL de 60 000 ms. |
| `lib/validacion/esquemas-puro.ts` | Las entradas de las actions. |
| `app/actions/plantillas-excel.ts` (nuevo) | `actionBajarPlantilla`, `actionSubirPlantilla`, `actionPublicarPlantilla`, `actionRestablecerPlantilla`, `actionVistaPreviaPlantilla` y `actionPlantillasDeMisMaterias`. El orden es exigir → `leerEntrada` → autorizar (puro + `duenoActivo`) → delegar. |
| `package.json` | `exceljs`. Es la **única** dependencia nueva. |
| `scripts/test-plantillas-excel.mjs` (nuevo) | La suite (RESULTADO ESPERADO). |
| `docs/normativo/ORDEN.md` §1b · `scripts/README.md` | La familia `excel-vista/` y la fila de la suite. |

### Parte C — la pieza y las cuatro vistas

| Archivo | Qué |
|---|---|
| `app/components/hoja-excel.tsx` (nuevo) | `HojaExcel({ recorte })`: la tabla de la decisión 7. |
| `lib/escolar/administracion/boleta.ts` · `registro-parciales.ts` | `VistaBoleta` y `VistaRegistro` suman `excel: RecorteAlumno \| null`, leído en `Promise.all`. |
| `app/actions/calificaciones-normalizadas.ts` · `app/actions/asistencias.ts` | Lo mismo en `VistaCalificacionesAlumno` y en la respuesta `ok` de `actionObtenerEstadosAsistenciaAlumno`. Delegan, sin `.from()` nuevo. |
| `app/components/boleta-vista.tsx` · `oceano/contenido-alumno-oceano.tsx` · `calendario-asistencia-alumno.tsx` | Si llega `excel`, se dibuja `HojaExcel` (en asistencia, debajo y plegada); si no, lo de hoy. |

### Parte D — plantillas y subidas

| Archivo | Qué |
|---|---|
| `app/components/plantillas-excel-panel.tsx` (nuevo) | Por plantilla: estado (generada, de la escuela, propia, en borrador), **Bajar**, **Subir** (borrador), **Vista previa** (con el primer alumno del grupo, por CURP), **Publicar** y **Restablecer**. La usan el profesor (sus materias) y Administración (la escuela). |
| `lib/navegacion/contenido-docente.ts` · `mapa-navegacion.ts` · `oceano/contenido-docente-oceano.tsx` | `"materias/plantilla": "materia-plantilla"`, con el rótulo «Plantilla del alumno». |
| La pieza de Administración (la que diga `MATRIZ-UX.md` §3) | «Plantillas», con el mismo panel en alcance `plantel`. |
| `actionDescargarPlantillaAsistencia` · la descarga de plantilla de materia | Bajan la plantilla que corresponde (decisión 9) en lugar de la generada, si existe. |
| `actionSubirCalificacionesArchivo` · `actionConfirmarAsistencias` · `registro-parciales-panel.tsx` (+ su action) | Si la importación sale bien y el archivo es `.xlsx`, lo guardan con `guardarExcelPublicado`. El libro, que hoy se lee en el navegador, se manda **además** completo a una action nueva que solo lo guarda. Su lectura no cambia. |
| `ESTADO-ACTUAL.md` | Una línea. Si pasa el techo de arranque, se compacta historial; **el techo no se sube**. |

## VALIDACIÓN

```bash
node scripts/test-plantillas-excel.mjs
node scripts/test-boleta.mjs
node scripts/test-registro-parciales.mjs
node scripts/test-rediseno-oceano.mjs
node scripts/test-permisos.mjs
node scripts/test-orden.mjs
npm run test:ci
```

## INFORME

En `docs/historial/informes/INFORME-PROMPT-AH.md`, una sección por parte, con las 7
secciones de `ORDEN.md` §6.10:
- qué se hizo;
- quién lo ejecutó y qué pudo y no pudo hacer;
- cómo se ejecutó y se midió (antes → después);
- qué normas respetó (CONTRATO §2);
- el veredicto frente a la filosofía y la arquitectura;
- las desviaciones y decisiones propias;
- lo no verificado. Como mínimo: ningún Excel subido ni publicado contra la base, ninguna
  sesión real, y el tamaño de la carga de `/oceano` de un alumno antes y después.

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

## DECISIONES QUE CLAUDE TOMÓ Y EL RESPONSABLE NO HA REVISADO

1. **La boleta en Excel muestra todas las materias de la fila del libro** y no las cruza con
   `calificaciones`. Si el libro y la base difieren, el alumno ve lo del libro.
2. **El Excel de asistencia va debajo del calendario**, no en su lugar, porque justificar y
   anular viven en el calendario.
3. **Sin CURP no hay Excel.** Un libro de profesor que solo trae nombres (como «Lengua y
   comunicación 2 Evaluación 2») se rechaza para publicar. Sí puede subirse como plantilla
   si se le agrega la columna `CURP`.
4. **Solo `.xlsx`.** `.xls` y `.csv` se siguen importando como hoy, pero no se publican como
   Excel visible, porque no traen formato.
5. **El libro de SISEMS no tiene plantilla para bajar**: Dirección lo trae hecho.

---

**Ejecutado el 2026-12-15** por Claude (A `342c7d8`, B `98f5614`, C `f499652`, D `9ef8ef0`). Informe: `docs/historial/informes/INFORME-PROMPT-AH-PLANTILLAS-EXCEL.md`.
