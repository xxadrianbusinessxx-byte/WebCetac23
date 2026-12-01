# INFORME — Seguimiento médico por Excel (Administración escolar)

Fecha: 2026-11-30. Encargo: una sesión de Claude Code lo pidió a otra (sesión lateral)
a partir de la pregunta del responsable: ¿hay forma de subir el seguimiento médico de
muchos alumnos con un Excel en Administración escolar?

## 0. Diagnóstico: qué existía antes

| Pieza | Existía | Dónde | Por qué no bastaba |
|---|---|---|---|
| Editar el seguimiento médico de UN alumno, con historial | sí | `actionGuardarCamposPersonales` → `guardar_campos_personales_alumno` | de uno en uno |
| Las «etiquetas» médicas | 10 **columnas fijas** de `ETIQUETAS PERSONALES` (`CAMPOS_SEGUIMIENTO_MEDICO`) | `grupos-campos-personales.ts` | no había forma de añadir una etiqueta sin DDL |
| Bajar la situación médica a `.xlsx` | sí, una hoja | `generarHojaAlumnado("medica")`, capacidad `alumno.descargar_etiquetas` | solo técnico (Servicio Escolar la perdió el 2026-11-16); Administración no la tiene; no se puede volver a subir |
| Importación global de etiquetas | sí | `actionImportarEtiquetasGlobal` → `alumno_etiquetas` | son etiquetas **genéricas** del perfil (tope 20, las ve el alumno), sin historial médico, y **reemplazan** el conjunto del alumno; solo directivo/técnico |
| Leer libros con varias hojas | sí, como precedente | `registro-parciales-panel.tsx` (PROMPT AD) | — |

Conclusión: **no existía** subida masiva del seguimiento médico.

## 1. Qué se hizo

| Parte | Archivos |
|---|---|
| Esquema (aditivo, SIN aplicar) | `supabase/crear-seguimiento-medico-etiquetas.sql`: `seguimiento_medico_etiquetas` (catálogo, `clave` única), `seguimiento_medico_valores` (PK curp + etiqueta), RLS sin políticas, `guardar_seguimiento_medico_alumno` y `importar_seguimiento_medico` (solo `service_role`) |
| Decisión pura | `lib/escolar/alumno/seguimiento-medico-importar-puro.ts`: qué es cada columna y cada celda, CURP inválidas/repetidas, vista previa, lotes, plantilla en 3 formatos, nombres de hoja válidos |
| I/O | `lib/escolar/alumno/seguimiento-medico-importar.ts` (plantilla, previsualizar, aplicar por lotes); `seguimiento-medico.ts` (+ leer y guardar las etiquetas extra de un alumno); `exportar-xlsx.ts` (+ `hojasAXlsxBase64`) |
| Permisos | capacidad nueva `alumno.importar_seguimiento_medico`, para `administracion` y `directivo` |
| Actions | `app/actions/seguimiento-medico.ts`: plantilla, previsualizar, aplicar; listar y guardar etiquetas extra de un alumno |
| Validación | `esquemas-puro.ts`: libro (≤ 80 hojas × 1500 filas × 80 columnas), formato, valores por alumno |
| UI | apartado **Carga por Excel › Seguimiento médico** (modos «Subir Excel» / «Descargar plantilla»), `seguimiento-medico-excel-panel.tsx`; en el apartado «Seguimiento médico» de cada alumno, bloque «Otras etiquetas» (`etiquetas-medicas-extra.tsx`) |
| Historial | `entradasHistorialMedico` usa el nombre guardado de una etiqueta extra (`campo = 'extra:<clave>'`) |
| Suites y medición | `scripts/test-seguimiento-medico-importar.mjs` (111 casos); `diag-seguimiento-medico.mjs` mide las tablas y funciones nuevas |
| Documentación | `ESTADO-ACTUAL.md`, pendiente `sql-seguimiento-medico-etiquetas`, `RUMBO.md`, `MATRIZ-PERMISOS.md`, `scripts/README.md` |

### Reglas de la subida (las decide el módulo puro)

| Caso | Qué pasa |
|---|---|
| Identidad | la **CURP**; la hoja no importa. El nombre solo avisa si no coincide (sin acentos, en cualquier orden) |
| Celda vacía | no cambia nada (una plantilla vieja no pisa lo que un padre capturó después) |
| `BORRAR` | quita el dato |
| `X`, `Sí`, `Si`, VERDADERO / `No` | «Sí» / «No» |
| Tipo de sangre | se normaliza (`o positivo`, `0+` → `O+`); lo que no es uno de los 8 tipos no se entiende |
| No se entiende | error de Excel (`#N/A`…), más de 200 caracteres, tipo de sangre imposible: se aparta y se enseña |
| Encabezado desconocido | etiqueta **nueva** (máx. 20 por subida; 60 caracteres) |
| Grado, grupo, carrera, número de control, nº de lista | se ignoran en silencio (alias del roster) |
| Género, correo, celular, edad… | se ignoran **con aviso**: son de «Información personal» |
| CURP con formato inválido o vacía | se lista y no se aplica |
| CURP repetida en el archivo (aunque sea en otra hoja) | se lista y **ninguna** de sus filas se aplica |
| CURP válida que no está en ALUMNOS | «no encontrado» |

## 2. Quién lo ejecutó y qué pudo / no pudo hacer

| Agente | Hizo | No pudo |
|---|---|---|
| Claude (sesión lateral) | diagnóstico, esquema, implementación, suites, medición, informe | aplicar el SQL (CONTRATO §1.3 y la memoria «SQL lo aplica la persona»); iniciar sesión (solo hay cuentas reales) |
| Cline | — | no intervino: `diag-peso-cambio` dio **9/14 → Claude** (ESQUEMA 3, IDENTIDAD 3) |

Un solo agente: no hubo auditor independiente. La auditoría contra el CONTRATO §2 la hizo el mismo implementador (sección 4).

## 3. Cómo se ejecutó y midió

| Medición | Antes (2026-11-30) | Después |
|---|---|---|
| `diag-seguimiento-medico` | 482 alumnos · 154 sin ficha · 3 fichas con dato médico · 7 ediciones (admin 2, dir 5) · 0 sin identidad | igual (no se escribió nada) + sección nueva: funciones y tablas del SQL nuevo = **NO** (pendiente de aplicar) |
| CURP de ALUMNOS fuera de formato | 0 de 482 (consulta de solo lectura) | — |
| Prueba real, solo lectura (`--conditions=react-server`) | — | plantilla con el padrón real: **366 alumnos**, 11 hojas por grupo; los tres formatos se vuelven a leer: 365 encontrados (el 366 era la fila duplicada a propósito), 1 CURP inválida y 1 repetida detectadas, 11 columnas (10 fijas + 1 nueva), 0 nombres distintos, 0 ignoradas; 30–38 KB por envío (tope de una Server Action: 1 MB); bloqueo correcto «Falta aplicar…» |
| `test-seguimiento-medico-importar` | — | 111 pasadas, 0 fallos |
| `test-seguimiento-medico` | 49 | 49 (sin cambios) |
| `test-permisos` / auditoría | — | 913 / 372 pasadas, 0 fallos |
| `npm run test:ci` | — | **EXIT=0**: tsc, lint (0 errores; 2 avisos previos ajenos), 75/75 suites, permisos, `gen-*` --check, estado, docs y build |
| Coste de arranque (`verificar:docs`) | con el `ESTADO-ACTUAL.md` de HEAD y el `RUMBO.md` regenerado: 10 506 / techo 10 500 | ≤ 10 500: la nota nueva se fundió en la viñeta del historial médico; el techo NO se subió |

## 4. Normas respetadas (CONTRATO §2)

| Regla | Cumple | Cómo |
|---|---|---|
| Lógica en `lib/`, action delgada | sí | cada action: `exigir` → `leerEntrada` → delegar |
| Decisión pura separada del I/O | sí | `-importar-puro.ts` con suite |
| Aditivo | sí | 2 tablas y 2 funciones nuevas; `guardar_campos_personales_alumno` intacta y **reutilizada** |
| previsualizar → confirmar | sí | previsualizar no escribe; aplicar vuelve a analizar en el servidor |
| UPSERT con clave declarada | sí | `on conflict on constraint` sobre PK y UNIQUE declaradas |
| `.sql` versionado | sí | sin aplicar |
| Ciclo por `periodos.id` | sí | la plantilla sale de `leerRosterDelCiclo` (filtra por `periodo_id`); el `ciclo_escolar` texto no se usa |
| Profesor por `PROFESORES.ID` | sí | `editorDesdeSesion`; nunca CLAVE |
| Alumno→grupo por `inscripciones_alumno` | sí | vía `leerRosterDelCiclo` |
| RLS (C20) y `service_role` (C19) | sí | sin políticas; funciones con `revoke … grant service_role` |
| Tabla nueva clasificada (C15) | sí | `tables.ts` y `tablas-sistema.ts` |
| `gen:matriz` / `gen-rumbo` | sí | regenerados en el mismo paso |

## 5. ¿Sigue la filosofía y la arquitectura?

| Principio | Veredicto |
|---|---|
| Una fuente por verdad (R6) | las 10 fijas siguen en `ETIQUETAS PERSONALES`; las nuevas, en su catálogo; un solo historial para las dos |
| Sin DDL desde la app | una etiqueta nueva es una fila, no una columna |
| Datos sensibles separados | no se mezclan con `alumno_etiquetas` (genéricas, visibles para el alumno) |
| Atomicidad en PL/pgSQL | dato + historial + alta de etiqueta en una transacción por lote; serialización por alumno con `pg_advisory_xact_lock` |
| Reutilizar antes que copiar | alias de columnas del roster (`detectarCampoPorEncabezado`), `nombresCoinciden`, `pareceCurp`, `claveDeGrupo`, la función SQL existente |

Veredicto: **sí**, con la deuda de la sección 6.

## 6. Desviaciones y decisiones propias

1. **Administración escolar y Dirección** tienen la capacidad nueva. Primero se entregó solo a Administración; el mismo 2026-11-30 el responsable decidió dársela también a Dirección, que la ve en **Administración escolar › Seguimiento médico por Excel** (mismo panel, sin buscador de alumno). La función SQL ya aceptaba `directivo` como editor; el historial lo firma «Dirección» con su `PROFESORES.ID`.
2. **La plantilla lleva las celdas médicas vacías**, no los valores actuales: con «vacía = no tocar», una plantilla vieja nunca pisa datos nuevos. Si se quieren ver los valores, la descarga «Situación médica» del técnico existe (no incluye las etiquetas extra).
3. **«Toda la escuela» y «sin dividir» = alumnos inscritos en el ciclo operativo** (366), no las 482 filas de ALUMNOS (115 sin inscripción activa). La importación sí acepta cualquier CURP de ALUMNOS.
4. Interpretación de los tres formatos: por grupo (una hoja por grado + grupo + carrera, porque «3RO A» existe en dos carreras), toda la escuela en una hoja con grado/grupo/carrera ordenada por grupo, y lista sin dividir (alfabética, sin columnas de grupo).
5. **Lotes de 100 alumnos**, cada uno atómico. Si falla uno a mitad, los anteriores quedan guardados y la pantalla lo dice; volver a subir el archivo no duplica nada (la función solo registra lo que cambió).
6. Deuda: el lector del libro en el navegador (`leerHojasMedicas`) repite en pequeño el de `registro-parciales-panel.tsx`. No se movió el existente (R8); unificarlo en `app/components/ui/` es un cambio aparte.
7. **Pestaña propia, «Carga por Excel», al final de las de Administración.** Se probó primero como apartado de «Alumnos» y `test-rediseno-oceano` lo rechazó con razón: esa pestaña solo lleva piezas del alumno elegido en el buscador. La expectativa de la lista de pestañas se actualizó en la suite (añadir una pestaña es el cambio pedido; no se aflojó ninguna regla).
8. Las etiquetas extra no se pueden renombrar ni borrar desde la UI (no se pidió). Una etiqueta creada por error se quita en el SQL Editor.

## 7. Lo no verificado / pendiente

| Qué | Quién | Cómo |
|---|---|---|
| Aplicar `supabase/crear-seguimiento-medico-etiquetas.sql` | persona | SQL Editor; luego `node scripts/diag-seguimiento-medico.mjs` debe decir SÍ a las dos funciones y a las tablas |
| Abrir Administración escolar › Seguimiento médico por Excel con una cuenta de Dirección y subir un archivo: el historial debe decir «Dirección» | persona | sesión de directivo |
| Bajar la plantilla en los 3 formatos con la cuenta de Administración (ID 22) | persona | abrir cada `.xlsx`: hojas por grupo, columnas, CURP y nombre llenos |
| Subir un archivo real: un cambio, una CURP inválida, una repetida, una celda «Z+» en tipo de sangre, una columna nueva | persona | la vista previa debe listar cada cosa; aplicar; el diag debe contar la etiqueta y sus valores |
| Ver «Otras etiquetas» y la entrada en «Historial de cambios» del alumno | persona | Alumnos › Seguimiento médico, con el alumno del archivo |
| Editar una etiqueta extra desde el perfil (padre y Administración) | persona | debe dejar historial a su nombre |
| Un alumno SIN ficha en `ETIQUETAS PERSONALES` | persona | la subida debe crearle la ficha (lo hace la función existente) |
| Lotes con fallo parcial | nadie | no se puede provocar sin escribir en producción |
| Aspecto del panel | nadie | se compiló y tipó; no se vio con sesión |
