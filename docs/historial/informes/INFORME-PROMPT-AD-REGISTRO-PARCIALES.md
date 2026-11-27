# INFORME — PROMPT AD (registro de calificaciones por parcial)

Fecha: 2026-11-26. Base: `67501ee`. Sin commit todavía (lo decide el responsable). Prompt:
`docs/historial/prompts/PROMPT_AD_REGISTRO_PARCIALES.md`, con su retroalimentación al final.

## 1. Qué se hizo

Dirección sube el libro `REGISTRO_DE_CALIFICACIONES_<ciclo>.xlsx`, el que va a SISEMS, en
**Grupos/Boleta › Boleta › Registro de parciales**. El libro trae una hoja por grupo, la CURP
de cada alumno y, por materia, las columnas PARCIAL 1/2/3.

**Cómo se sube.** El navegador lee el archivo y manda solo la cuadrícula de valores. El
servidor analiza el libro y lo enseña hoja por hoja con un semáforo (✓ / ⚠ / ✗). Cada hoja se
carga aparte, confirmando, y abajo queda el recibo con la última carga de cada grupo.

**Cómo se activa.** En la pantalla de **Activación** hay un campo nuevo, **Documento**:
Boleta o Registro de calificaciones. Cada documento tiene su propia activación vigente por
alcance.

**Quién lo ve.** El alumno y su tutor ven el registro **debajo de la boleta**, en Perfil ›
Boleta, solo si dirección lo activó y hasta el parcial activado. El personal (Consultar boleta
de alumno y Administración › Alumnos › Boleta) lo ve completo, con la marca de si la familia ya
lo ve.

**Las reglas son las del responsable (2026-11-26):**
- Las materias normales llevan del 5 al 10, sin NA ni AC.
- Socioemocional lleva AC o NA, va aparte y no promedia.
- Los nombres se muestran tal cual el libro.
- El promedio se calcula en vivo y no se guarda.
- Una celda vacía no borra nada.

| Parte | Archivo | Capa | Qué |
|---|---|---|---|
| A | `supabase/crear-registro-parciales.sql` | esquema | Tablas `registro_parciales` (materia como texto, sin `grupo_materia_id`; CHECK 5–10 / AC-NA; única por parcial, grupo, CURP y materia) y `registro_parciales_cargas` (el recibo). RPC transaccional `cargar_registro_parciales`. RLS sin políticas; RPC solo para `service_role`. |
| A | `supabase/agregar-documento-boletas-activacion.sql` | esquema | `boletas_activacion.documento` (default `'boleta'`, CHECK). El índice de la vigente se recrea con `documento`. RPC `activar_documento` nueva; `activar_boleta` conserva su firma y delega en ella. |
| A | `lib/auth/capacidades.ts` · `permisos.ts` · `MATRIZ-PERMISOS.md` §4 · `test-permisos.mjs` | auth | `registro_parciales.cargar`, solo directivo |
| A | `lib/escolar/tables.ts` · `materia/tablas-sistema.ts` | dominio | Las dos tablas, clasificadas (C15) |
| A | `lib/escolar/administracion/boleta-puro.ts` · `boleta.ts` | dominio | `documento` en las activaciones (`DOCUMENTOS_ACTIVABLES`, `leerDocumentoActivable`, `activacionesDe`). La boleta mira solo las suyas. Tolera la columna ausente. |
| B | `lib/escolar/administracion/registro-parciales-puro.ts` | dominio puro | Grupo de cada hoja, encabezados, celdas, CURPs, `analizarHoja`/`analizarLibro`, parciales visibles, promedios y `armarRegistro` |
| B | `lib/escolar/administracion/registro-parciales.ts` | dominio I/O | Contexto del análisis (inscripciones en UNA consulta paginada), previsualizar, cargar (re-analiza y llama a la RPC), recibo y registro de un alumno |
| B | `lib/validacion/esquemas-puro.ts` | validación | `esquemaLibroRegistro`, `esquemaHojaRegistro`, `esquemaRegistroAlumno` y `documento` en `esquemaActivarBoleta` |
| B | `app/actions/registro-parciales.ts` · `boletas.ts` | action | 4 actions nuevas; activar pasa el documento |
| B | `app/components/registro-parciales-panel.tsx` · `boleta-vista.tsx` · `boletas-activacion-panel.tsx` | cliente | Subida y recibo; `HojaRegistro` y `RegistroParcialesAlumno` (comparten encabezado y datos del alumno con la boleta: `EncabezadoDocumento`, `DatosAlumnoDocumento`); campo Documento y tercer modo |
| B | `lib/navegacion/mapa-navegacion.ts` · `contenido-directivo.ts` · `test-rediseno-oceano.mjs` | navegación | Modo «Registro de parciales» → `vistaBoletas` = `"registro"` |
| B | `scripts/test-registro-parciales.mjs` · `diag-registro-parciales.mjs` · `README.md` | suite y diag | Suite pura con libro sintético; diag `LEE(red)` |
| — | `docs/sistema/pendientes.json` · `RUMBO.md` · `ESTADO-ACTUAL.md` | docs | Pendiente `sql-registro-parciales`; RUMBO regenerado; una frase en ESTADO |

## 2. Quién lo ejecutó y qué pudo y no pudo hacer

El usuario pidió «las dos partes», así que lo implementó Claude entero, sin Cline y sin
auditor independiente.

**Lo que no pudo hacer:**
- **Aplicar el SQL.** Es DDL en producción y, según `sql-lo-aplica-la-persona`, lo aplica la
  persona o Claude con `apply_migration` si se le pide expresamente.
- **Probar con sesión.** Solo hay cuentas reales.

**Lo que sí comprobó:**
- Corrió el libro real por el análisis, sin base y sin escribir nada.
- Dibujó `HojaRegistro`, el componente real, a HTML y lo vio en el navegador del panel.

## 3. Cómo se ejecutó y se midió (antes → después)

- **CI antes de tocar nada:** `npm run test:ci` en verde, con 68/68 suites y 880
  verificaciones de permisos.
- **`diag-registro-parciales.mjs` antes:** `2026-2027` · 3 parciales · sin tablas · sin columna
  `documento` · 1 boleta vigente (plantel) · 0 registro · 367 inscritos en 11 grupos.
  Después: idéntico, porque no se aplicó ningún SQL ni se escribió nada.
- **El libro real**, leído como lo lee el navegador (SheetJS, `header: 1`, recorte hasta la
  última CURP) y analizado con los 24 grupos y 3 parciales reales del ciclo:
  - **10 hojas ✓**, con 362 alumnos, 0 avisos y 0 errores.
  - **El payload pesa 81 KB**, frente al límite de 1 MB de la action.
  - Con notas simuladas **en memoria**: **9 900 notas**, que son justo las celdas de parcial
    que tiene el libro.
  - El documento de 3RHB hasta el P2 sale con los promedios y el general esperados, y con la
    socioemocional aparte.
  - Que las 362 CURPs están inscritas en el grupo de su hoja se midió el mismo día con SQL de
    solo lectura (350 de 362), y quedó en 362 de 362 tras los cambios de inscripción que
    autorizó el usuario.
- **Suites:** `test-registro-parciales` 89/89, `test-boleta` 98/98 (antes 92; +6 del
  documento) y `test-rediseno-oceano` 547/547. **El CI completo después** va en §7.

## 4. Qué normas respetó (CONTRATO §2)

| Norma | Cómo |
|---|---|
| Capas | La decisión vive en `registro-parciales-puro.ts`, con suite; el I/O en `registro-parciales.ts`; las actions solo hacen exigir → `leerEntrada` → delegar, sin `.from()` (C8) |
| Aditivo | Tablas nuevas; una columna con default que describe las filas existentes; ningún dato tocado. El único `DROP` es el del índice que se recrea (va explicado en el `.sql`) |
| Previsualizar → confirmar | Previsualizar no escribe. Cargar re-analiza la hoja en el servidor y pide confirmación en la pantalla |
| UPSERT | `on conflict (evaluacion_id, grupo_id, curp, materia)`, la UNIQUE declarada en el `.sql` |
| Identidad | Ciclo por `periodos.id`; parcial por `periodos_evaluacion.id`; grupo por `grupos.id`; alumno por CURP; quién carga por `PROFESORES.ID`. **Excepción documentada al modelo B:** sin `grupo_materia_id`, porque la materia es la del libro de SISEMS |
| RLS | Tablas sin políticas (C20); RPCs con `revoke … from public, anon, authenticated` |
| Alumno → grupo | Por `inscripciones_alumno`, en una sola consulta para todo el libro |

## 5. Veredicto frente a la filosofía y la arquitectura

- **¿Una segunda fuente de verdad (R6)?** No. Es otro concepto con otro dueño: lo que sube
  cada profesor (`calificaciones`, la boleta) frente al registro oficial que sube dirección.
  Va escrito en el comentario de la tabla y en el `.sql`.
- **La activación no se duplicó.** `boletas_activacion` ganó una dimensión, `documento`, y la
  precedencia grupo > grado > plantel es la misma función para los dos documentos.
- **Las dos hojas comparten el encabezado y los datos del alumno.** No hay una segunda copia
  del documento (C11).
- **La boleta queda exactamente como estaba.** Su lectura filtra `documento = 'boleta'`, y sin
  el SQL nuevo todo se lee como boleta.

## 6. Desviaciones y decisiones propias

1. **La activación no cambia de firma:** se creó `activar_documento` y `activar_boleta`
   delega en ella. El prompt original pedía un séptimo parámetro con default, pero eso
   creaba una sobrecarga ambigua. El prompt se corrigió antes de ejecutar.
2. **El tope del parcial.** El parcial activado es «hasta dónde se ve»: con el P2 activado se
   ven P1 y P2. La línea del documento lo dice («hasta Parcial 2»).
3. **El recorte de la hoja lo hace el navegador**, hasta la última CURP y la última columna
   con algo. Las hojas reales traen formato hasta la fila ~1000; sin el recorte no pasarían
   la cota de 120 filas. Es transporte, no decisión: el servidor revalida todo.
4. **Una hoja vacía es ✓ pero no se carga**, porque no tiene nada que escribir. El botón se
   deshabilita con su motivo.
5. **Dos hojas del mismo grupo salen ✗ las dos** en la previsualización. Al cargar se analiza
   solo la hoja enviada: el chequeo entre hojas protege la revisión, no la escritura.
6. **Para la familia, sin notas visibles, el registro sale «aún no está disponible»** en vez
   de una hoja vacía.
7. **El libro real se corrigió antes**, en `DOCUMENTOS CETAC23\Calificaciones\`:
   - quitar PROMEDIO;
   - columnas a Socioemocional con AC/NA;
   - 3RHB en TERCERO;
   - NA fuera de las materias normales.

   El original sigue intacto en `.claude\uploads`.

## 7. Lo no verificado

- **El SQL sin aplicar.** Por eso no hubo ninguna carga real, ni una activación del registro,
  ni una lectura de `registro_parciales`. El código tolera la ausencia: revisar funciona,
  cargar avisa qué archivo falta, el registro no se puede activar y la boleta sigue igual.
- **Ninguna sesión real** de directivo, alumno o tutor. La pantalla de subida y la de
  Activación no se vieron en el navegador; solo la hoja del registro, renderizada sin sesión.
- **El contexto del análisis con la base**, es decir `contextoAnalisis` con la consulta
  paginada de inscripciones, no se ejecutó contra la base. El análisis se probó con el
  contexto armado aparte y las inscripciones medidas con SQL.
- **El CI completo después:** `npm run test:ci` en verde. Pasan tsc, lint (0 errores; los 2 avisos son de antes, en `roster.ts` y `gen-panel.mjs`), las 69/69 suites, las 890 verificaciones de permisos y las 222 actions auditadas. También pasan la matriz, las invariantes y RUMBO al día. `verificar:estado` pasa después de subir el número de suites de 68 a 69. `verificar:docs` pasa con el arranque en 10 495 de 10 500 tokens, tras compactar la línea de ESTADO. El build compila..

## 8. SQL aplicado (2026-11-26, después del informe)

El usuario pidió «aplícalos». Claude aplicó los dos `.sql` con `apply_migration`, en orden. Verificado con SQL de solo lectura y con `diag-registro-parciales` por REST:
- Las tablas tienen RLS activa y 0 políticas, con las restricciones y el índice esperados.
- `activar_documento` y `cargar_registro_parciales` solo los ejecuta `service_role`.
- Un documento inventado y un grupo ajeno se rechazan sin escribir: siguen 0 cargas y 4 activaciones.
- `activar_boleta` conserva una sola firma.
- La boleta vigente (Parcial 2, todo el plantel) sigue igual.
- La medición del diag: 0 filas · 0 cargas · 1 boleta vigente · 0 registro · 367 inscritos.

Queda la prueba con sesión real (pendiente `sql-registro-parciales`).
