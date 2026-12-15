# INFORME — PROMPT AH · Plantillas Excel (Excel literal, subir y bajar)

> Ejecutado el 2026-12-15 por Claude, sin Cline ni el implementador NVIDIA, a pedido del responsable:
> «termina todo tu». Prompt: `docs/historial/prompts/PROMPT_AH_PLANTILLAS_EXCEL.md`. Sustituye al
> PROMPT AG (editor de bloques), rechazado: «la edicion es de un excel literal como el que tenemos de
> plantilla, y la producción es la conversión o el resultado a partir del excel editado».
> Rama `prompt-ah-plantillas-excel` desde `main` `662216f`: `342c7d8` (A) · `98f5614` (B) · `f499652` (C)
> · `9ef8ef0` (D) · cierre. 48 archivos, +4 603 / −169.

## Resumen

La plantilla ya no se diseña en la web: **es el Excel**. Se baja, se cambia en Excel y se sube. El alumno
y el tutor ven **el Excel que subió el profesor o la dirección**, recortado en el servidor al encabezado y a
**su propia fila**, con su formato (colores, bordes, combinadas, anchos). Sin Excel publicado, cada vista
se ve exactamente como hoy. El SQL está aplicado y verificado; **nada se probó todavía con una sesión real**.

## 1. Qué se hizo

| Parte | Cambio | Archivos principales |
|---|---|---|
| A | Tabla `excels_vista` (una fila por clave: libro/periodo, calificaciones/materia, asistencia/materia+parcial), RPC `publicar_excel_vista` (service_role), bucket privado `excels-vista` (2 MB, solo xlsx); `plantillas_vista` admite alcance materia en calificaciones **y** asistencia. Capacidades `plantilla.editar` (directivo, administración) y `plantilla.editar_materia` (+ maestro, solo como dueño activo). Diagnóstico | `supabase/crear-plantillas-excel.sql`, `lib/auth/*`, `scripts/diag-plantillas-excel.mjs` |
| B | Lector (`leer-xlsx.ts`), escritor (`escribir-xlsx.ts`), recorte puro (`hoja-excel-puro.ts`: ubicar la CURP, recortar a la fila del alumno, estilos de lista cerrada, colores de tema e indexados, límites) y la capa de E/S (`excel-vista.ts`). La fila de encabezado se busca por «CURP» (`filaDeEncabezado`) en las dos importaciones existentes. Actions de plantillas | `lib/escolar/excel-vista/*`, `app/actions/plantillas-excel.ts` |
| C | `HojaExcel` (tabla de React, sin HTML crudo) en las cuatro vistas: boleta y registro (libro de SISEMS), calificaciones de una materia y, plegada bajo el calendario, la hoja de asistencia del último parcial de cada materia. Se lee a la par de lo que cada vista ya pedía: **0 viajes nuevos del navegador** | `app/components/hoja-excel.tsx`, `boleta-vista.tsx`, `contenido-alumno-oceano.tsx`, `calendario-asistencia-alumno.tsx` |
| D | Panel de plantillas (estado, bajar, subir como borrador, vista previa con alumno de ejemplo, publicar, restablecer) en Materias › Plantilla del alumno y en Carga por Excel › Plantillas. Las plantillas de asistencia y de materia se bajan de la publicada (materia → escuela → generada). Las subidas buenas publican su .xlsx. El libro de SISEMS se publica cuando todas sus hojas ya se cargaron | `plantillas-excel-panel.tsx`, `excel-subidas.ts`, `asistencias.ts`, `materias.ts`, `calificaciones-normalizadas.ts`, `registro-parciales.ts` |

## 2. Quién lo ejecutó y qué pudo y no pudo hacer

| Agente | Qué hizo | Qué no pudo |
|---|---|---|
| Claude | redactó el prompt, implementó A–D, aplicó el SQL con `apply_migration` (lo autorizó «termina todo tu», igual que «aplicalo tu» antes), lo probó en una transacción deshecha, midió con los Excel reales, dibujó `HojaExcel` con el libro de SISEMS (fila anonimizada) y corrió el CI en cada parte | probar con sesión real (solo hay cuentas reales) y subir o publicar contra la base de verdad |
| Implementador (OpenCode + GLM) / Cline | no intervinieron: la persona pidió que lo terminara Claude | — |
| Auditor independiente | no hubo; la revisión fue el CI, `test-orden` y la suite propia | — |

## 3. Cómo se ejecutó y se midió (antes → después)

| Medida | Antes | Después |
|---|---:|---|
| Suites de `test:ci` | 75 | **76** en verde, build OK (en A, B, C y D) |
| `test-plantillas-excel.mjs` | — | 90 puras + 24 de lector y escritor reales (`--conditions=react-server`) |
| `test-permisos.mjs` | 934 | 936 |
| Arranque (`verificar:docs`) | 10 480 | **10 481** / 10 500 (techo intacto; se compactaron dos líneas de ESTADO) |
| ExcelJS en `.next/static` | — | **0** apariciones |
| Libro de SISEMS real | ExcelJS 4.4 no lo abría | 10 hojas en ~1–1,4 s; CURP en f5/c3; 38–39 alumnos por hoja |
| Diagnóstico tras aplicar el SQL | — | 0 plantillas · 0 Excel publicados · 0 claves repetidas · bucket privado · 16 materias con dueño activo |
| Transacción deshecha (7 casos de la RPC y los CHECK) | — | 7/7 como se esperaba |
| `npm audit --omit=dev` | — | 16 (1 crítica de `next`, previa); `exceljs` trae `unzipper` (alta, Zip Slip), `archiver`/`glob`/`uuid` (moderadas) |

Sobre la auditoría: solo se usan `xlsx.load(buffer)` (JSZip) y `writeBuffer`. Ni el lector por flujo
(`unzipper`) ni el escritor por flujo (`archiver`) se ejecutan nunca, y no se escribe nada al disco.

## 4. Qué normas respetó (CONTRATO §2)

| Norma | Cumplimiento |
|---|---|
| La lógica va en `lib/`, la action valida y delega | sí: `excel-subidas.ts` y `excel-vista.ts`; `test-orden` C8 obligó a sacar `Buffer.from` de la action |
| Decisiones puras con suite | recorte, estilos, colores, límites y roster en `hoja-excel-puro.ts`, probados sin base |
| `exigir()` en cada action; matriz regenerada | sí; `gen-matriz-permisos --check` al día |
| Las tablas nuevas, en `tablas-sistema` (C15) | sí |
| Ningún SQL sin autorización | se aplicó bajo «termina todo tu» |
| Sin `dangerouslySetInnerHTML`; ExcelJS solo en el servidor | sí, y lo vigila la suite |
| No se loguean CURP, nombres ni notas | los diagnósticos solo cuentan |
| `TECHO_TOKENS` y umbrales de `test-orden` | sin tocar |

## 5. Veredicto frente a la filosofía y la arquitectura

| Principio | Veredicto |
|---|---|
| Una sola fuente de verdad (R6) | los datos siguen en sus tablas (`registro_parciales`, calificaciones, asistencia); el Excel es solo **presentación**. Si falla el archivo, la importación ya quedó guardada |
| No crear sistemas paralelos | se reusan las importaciones, las descargas y `plantillas_vista` del PROMPT AG (el PR #6 se cerró) |
| El alcance lo decide el servidor | el recorte se hace en el servidor; al navegador solo llega la fila del alumno. Una CURP ajena que quedara se vacía como última red |
| Caché sin datos de un alumno | la caché guarda el libro entero leído (por sha256), nunca el recorte de un alumno |
| Lo que no hay se ve como hoy | sin Excel publicado, las cuatro vistas no cambian |

**Veredicto: sí.** El riesgo que queda es el de cualquier cosa sin sesión real (§7).

## 6. Desviaciones y decisiones propias

| Decisión | Por qué |
|---|---|
| Caché por sha256 del libro, no por sha+CURP como decía el prompt | la regla de `cache-referencia` prohíbe guardar datos de un alumno |
| La vista previa usa un alumno de ejemplo (`XEXX010101HNEXXXA4`) | no enseñar la fila de un alumno real a quien edita la plantilla |
| Asistencia del alumno: solo el último parcial de cada materia | acota cuántos libros se leen por visita |
| La familia no ve el libro si trae notas de un parcial posterior al activado | las columnas de ese parcial no se pueden ocultar con certeza |
| Con la boleta en el libro de SISEMS, el registro no se repite debajo | sería la misma hoja dos veces |
| El libro de SISEMS se lee con un paquete recortado (sin dibujos, comentarios ni tablas) | lo generó otra herramienta con rutas absolutas que ExcelJS 4.4 no resuelve. El escritor primero prueba la carga normal (conserva imágenes) |
| `jszip` como dependencia directa | ya venía con exceljs; se usa para recortar el paquete |
| El directivo y la administración eligen la plantilla de la escuela o de **sus** materias | listar todas las materias del plantel en el selector sería otra lectura; la clave y el servidor ya admiten cualquier materia para `plantilla.editar` |
| El libro se publica con un botón, no al cargar cada hoja | lo que ve el alumno no debe adelantarse a los datos |
| Un .xlsx sin columna CURP («Lengua y comunicación 2») no se publica | sin CURP no hay forma segura de recortar |
| El pendiente `sql-plantillas-vista` no se cierra | solo existía en la rama del PR #6, que no se unió |

## 7. Lo no verificado

| Qué | Cómo se verifica |
|---|---|
| Nada se probó con sesión real: subir y publicar la plantilla de la escuela (directivo), bajar la de una materia, subirla con datos y que el alumno vea **solo** su fila con el formato | pendiente `plantillas-excel-sesion` |
| Subir el libro de SISEMS y ver la boleta en Excel con la boleta activada | ídem |
| Que alumno y tutor no reciben filas ajenas, mirando la respuesta de red | ídem |
| El tamaño de la respuesta de `/oceano` antes y después (el recorte de 7×33 celdas pesa ~50 KB de HTML) | medir con una sesión |
| El panel de plantillas solo se comprobó con `tsc`, build y la suite; no se dibujó | sesión de profesor |
| `npm audit`: aceptadas las de exceljs por no usar los caminos afectados | revisar si sale exceljs 4.5 |
