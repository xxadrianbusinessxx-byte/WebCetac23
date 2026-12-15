# INFORME — PROMPT AG: plantillas de vista

Prompt: `docs/historial/prompts/PROMPT_AG_PLANTILLAS_DE_VISTA.md`. Rama `prompt-ag-plantillas-vista`,
**sin push**. Una sección por parte; hoy solo está la Parte A.

---

## Parte A — esquema, capacidades y diagnóstico (2026-12-11)

### 1. Qué se hizo

| Archivo | Qué |
|---|---|
| `supabase/crear-plantillas-vista.sql` (nuevo) | Tabla `plantillas_vista` (vista, alcance, `grupo_materia_id` con FK, estado, `contenido` jsonb ≤ 64 KB, `editado_por` = `PROFESORES.ID`, `actualizado_en` en ms) con CHECK de coherencia alcance↔materia, columna generada `clave` y `unique (clave, estado)`: **dos como máximo por plantilla**. RPC `guardar_borrador_plantilla` y `publicar_plantilla`, con control de dos editores (`40001`). RLS activa sin políticas; `execute` solo para `service_role`. **Escrito, no aplicado.** |
| `lib/auth/capacidades.ts` · `lib/auth/permisos.ts` | `plantilla.editar` (directivo, administración) y `plantilla.editar_materia` (maestro, directivo, administración). |
| `scripts/test-permisos.mjs` | Sección «Plantillas de vista»: quién tiene cada una y que alumno, tutor, técnico y Servicio Escolar no tienen ninguna. |
| `docs/sistema/MATRIZ-PERMISOS.md` §4 | Las dos filas, que `test-permisos` ya compara con el código. |
| `lib/escolar/tables.ts` · `lib/escolar/materia/tablas-sistema.ts` | `TABLA_PLANTILLAS_VISTA`, clasificada como tabla de sistema (C15). |
| `scripts/diag-plantillas-vista.mjs` (nuevo) + su fila en `scripts/README.md` | `LEE(red)`, solo GET. |
| `docs/sistema/pendientes.json` + `RUMBO.md` | `sql-plantillas-vista`, `plantillas-nuevo-ciclo`, `plantilla-imagenes-propias`; `gen-rumbo` regenerado en el mismo paso. |
| El prompt | Sección «Ejecución y retroalimentación» con las 5 correcciones de abajo, ya aplicadas en su cuerpo. |

### 2. Quién lo ejecutó y qué pudo / no pudo hacer

| Agente | Pudo | No pudo |
|---|---|---|
| Claude (implementador, a pedido del responsable) | Medir la base con `select` de solo lectura (Supabase MCP) y con el diag; escribir el SQL, las capacidades y sus pruebas; correr todas las suites y el CI completo. | **Aplicar el SQL**: no se pidió expresamente (memoria `sql-lo-aplica-la-persona`), así que ni la tabla ni las funciones existen todavía. Por eso el SQL **no se ha ejecutado nunca**, ni dentro de una transacción con `rollback`: su sintaxis está revisada a mano, no comprobada por Postgres. |
| Auditor independiente | — | No hubo: un solo agente. La auditoría es el CI completo y la revisión contra CONTRATO §2 de abajo. |

### 3. Cómo se ejecutó y se midió

| Medida | Antes | Después |
|---|---|---|
| `plantillas_vista` (information_schema) | no existe | no existe (SQL sin aplicar) |
| `guardar_borrador_plantilla`, `publicar_plantilla` (pg_proc) | 0 | 0 (SQL sin aplicar) |
| `grupo_materias.id` | uuid · 257 filas | igual |
| Políticas de RLS en `public` | 0 | 0 |
| `diag-plantillas-vista.mjs` | — (no existía) | sin tabla · 16 materias con dueño activo |
| `diag-propiedad-materias.mjs` | 16 activas · 0 con dos dueños | igual |
| `test-permisos.mjs` | 913 | 934 (+7 de la sección nueva y +14 de la §4) |
| `verificar-docs` | OK | rojo dos veces —3 rutas a un diag que no existía; arranque en 10,508 de 10,500— y OK al cerrar (0 rutas muertas, arranque en 10,490; desviaciones 1 y 7) |
| `test-orden` | 20 reglas OK | 20 reglas OK |
| `npm run test:ci` | EXIT=0 (ver la nota) | EXIT=1 por el techo del arranque (desviación 7); tras corregirlo, **EXIT=0**: 75/75 suites, build compilado |

**Nota sobre la corrida de antes:** corrió en segundo plano y se solapó con las dos primeras
ediciones (el `.sql` y `tables.ts`). Salió en verde, pero no es una línea base pura. Ninguna
de esas dos ediciones puede poner rojo un paso que antes estaba verde: C15 pide justo esa
clasificación, y el `.sql` solo lo leen C16 y C20.

### 4. Normas respetadas (CONTRATO §2)

- **Alcance**: solo lo de la Parte A, más el diag (desviación 1). Nada de `lib/escolar/plantilla/`, ni de actions, ni de UI.
- **Datos**: aditivo y idempotente (`if not exists`, `create or replace`); sin `drop`; columnas nuevas en tabla nueva. El `.sql` versionado existe antes de aplicarse. `on conflict (clave, estado)` apunta a una UNIQUE declarada en el mismo archivo (C16).
- **Identidad**: materia por `grupo_materia_id` (modelo B); quién edita por `PROFESORES.ID`; nada por `CLAVE` ni por nombre de ciclo.
- **RLS**: activa y sin políticas; funciones con `revoke` a `public, anon, authenticated` (C20).
- **Documentación**: `pendientes.json` y `gen-rumbo` en el mismo paso; `MATRIZ-PERMISOS` §4 a mano; la §5 entra con las actions de la Parte B.

### 5. ¿Sigue la filosofía y la arquitectura?

| Principio | Veredicto |
|---|---|
| §9 migraciones seguras | Sí: idempotente, sin tocar legado, se aplica a mano y se verifica después. |
| §10 cambios aditivos | Sí: tabla y funciones nuevas; ningún contrato existente cambia. |
| Fuente única (R6) | Sí: la plantilla es diseño, no datos; las notas y la asistencia siguen en sus tablas. |
| Exclusividad en PL/pgSQL (ORDEN §5) | Sí: comprobar-y-escribir y publicar-y-borrar van en una transacción con `for update`. |
| La matriz decide el rol; el alcance, el dominio | Sí: «dueño activo» no está en la matriz, lo decidirá `autorizarEdicionPlantilla` (Parte B). |

Veredicto: **cumple**.

### 6. Desviaciones y decisiones propias

1. **El diag nace en la Parte A** y no en la B: los pendientes nuevos lo citan y `verificar-docs` no admite una ruta que no existe.
2. **RPC sin `security definer`**: solo las llama `service_role`; es el molde de `cargar_registro_parciales`.
3. **`actualizado_en` truncado a milisegundos**: sin eso, la comparación con lo que devuelve el navegador fallaría siempre.
4. **`23505` también es conflicto** (dos primeros borradores a la vez).
5. **`version_esquema` sale del campo `version` del JSON** al guardar; publicar lo copia del borrador.
6. **Administración escolar recibe una capacidad de presentación académica.** Su bloque en `permisos.ts` decía que no toca contenido académico; se deja escrito que la plantilla no toca notas y que fue decisión del responsable.
7. **`ESTADO-ACTUAL.md`: dos datos falsos corregidos, fuera del alcance del prompt.** Regenerar `RUMBO.md` (obligatorio al editar `pendientes.json`) subió el arranque a 10,508 tokens con un techo de 10,500, y `verificar-docs` puso el CI en rojo. No se subió el techo; se corrigió lo que ya era falso: el SQL `crear-rls-cerrar-anon.sql` figuraba «sin aplicar» (el pendiente `rls-tablas-publicas` se cerró el 2026-10-25, y hoy hay 0 políticas en `public`), y `asignaciones_profesor` figuraba «en 0» (hoy hay 16 activas). El arranque quedó en 10,490. **Margen: 10 tokens.** La próxima regeneración de `RUMBO.md` puede volver a pasarse, así que hay que compactar `ESTADO-ACTUAL.md` §5b, que es historial.

### 7. Lo no verificado

- **El SQL no se ha ejecutado nunca.** Al aplicarlo hay que verificar con `select` de solo lectura: la tabla con RLS y 0 políticas, los CHECK, la columna generada, la UNIQUE y las dos funciones sin `execute` para anon ni authenticated. Y probar las RPC dentro de una transacción con `rollback`: conflicto con `p_base` viejo, publicar sin borrador y alcance `materia` en una vista que no es `calificaciones`.
- Que `on conflict (clave, estado)` infiera bien la UNIQUE con columna generada (Postgres lo admite; no se ha visto en esta base).
- Nada con sesión: no hay pantallas todavía (Partes C y D).

## Partes B, C y D — modelo, renderizador y editor (2026-12-11 → 2026-12-15)

### 1. Qué se hizo

- **B** (`d138e4c`): `plantilla-vista-puro.ts` (forma, catálogo cerrado, validación, precedencia, interpolación, estilos, `autorizarEdicionPlantilla`), `plantillas-predeterminadas-puro.ts` (lo de hoy + datos de ejemplo), `editor-plantilla-puro.ts` (reductor), I/O `plantilla-vista.ts` (tabla ausente tolerada; `40001`/`23505` → conflicto; `base` como texto), 7 actions en `app/actions/plantilla-vista.ts`, esquemas, caché `plantillas` (60 s), `duenoActivo` exportado, suite `test-plantilla-vista.mjs`, línea nueva en el diag, ORDEN §1b, MATRIZ-PERMISOS.
- **C** (`bc080dc`): `render-hoja`, `render-panel` y los bloques de documento, calificaciones y asistencia. Las cuatro vistas se dibujan desde la plantilla que viaja en su respuesta (`Promise.all` con los datos). `calendario-asistencia-alumno.tsx` bajó de 738 a 565 líneas y `contenido-alumno-oceano.tsx` de 781 a 764.
- **D** (`998b411`): editor a pantalla completa (lienzos de hoja y panel, lista, inspector, barra), botón «Editar plantilla» con `import()` dinámico y el corte de 1024 px, la pieza del profesor «Materias › Plantilla del alumno», y la navegación.

### 2. Quién lo ejecutó y qué pudo / no pudo hacer

- **El implementador del taller** (OpenCode + GLM-5.3 Flash por NIM gratuito, en un worktree propio sin `.env`, con lectura de `docs/historial/` vetada) escribió B y C completas y casi toda la D. Tardó unas 3 h repartidas en 4 corridas: las dos primeras se cortaron por un fallo del taller (en modo sin ventana, un permiso «preguntar» terminaba la corrida), ya corregido. Primera corrida: 39 pasos, 360 k tokens de entrada.
- **Claude** detuvo al agente a pedido del responsable («terminala tu no el modelo»), cerró la D y revisó las tres partes.
- Ninguno de los dos tuvo credenciales: no se corrió nada contra la base desde el espacio.

### 3. Cómo se ejecutó y se midió

- **Diag antes** (2026-12-11, por Claude fuera del espacio): `plantillas_vista` no existe (SQL sin aplicar) · 16 materias con dueño activo. Las cifras no cambian porque no se escribió nada en la base.
- La suite `test-plantilla-vista.mjs` da 137 pasadas y 0 fallidas. Las suites `test-boleta`, `test-registro-parciales`, `test-rediseno-oceano`, `test-permisos` y `test-orden` pasan.
- `npm run test:ci` **completo, con `build`, en el repo real después de unir: verde** (76/76 suites). En el espacio, el `build` no corre porque Turbopack rechaza el enlace de `node_modules`.

### 4. Normas respetadas (CONTRATO §2)

Lógica en módulos puros y en el I/O de `lib/`; las actions solo hacen exigir → `leerEntrada` → autorizar → delegar, sin `.from()`. Cambio aditivo: sin SQL y sin tocar `supabase/` ni `lib/auth/`. Sin `dangerouslySetInnerHTML`, sin dependencias nuevas y sin archivos de más de 1000 líneas. El servidor vuelve a validar y a autorizar con `duenoActivo` en cada action.

### 5. ¿Sigue la filosofía y la arquitectura?

Sí. Una sola fuente de verdad para el diseño (`plantillas_vista` + predeterminadas en el puro); los datos siguen saliendo de las mismas funciones (`armarBoleta`, `registro-parciales-puro`, asistencia y calificaciones no se tocaron). El botón se gobierna con la misma `puede()` que el servidor.

### 6. Desviaciones y decisiones propias

Correcciones de Claude a lo que entregó el agente en la D:

1. El inspector no compilaba (`Campo` sin definir). Se le dio el nombre `CampoInspector`, porque `Campo` ya existía en otro archivo y C11 subía.
2. El botón decía «Diseñar la boleta / el registro / la asistencia». Ahora dice **«Editar plantilla»**, como en la decisión 9. En la pieza del profesor dice «Diseñar».
3. En el panel, la vista previa usaba siempre los datos de ejemplo. Ahora usa **los mismos datos** que la vista mostraba (`dibujarVistaPrevia`), sin las acciones de justificar y anular.
4. Faltaba que directivo y Administración eligieran **«Toda la escuela» / «Solo esta materia»** en calificaciones. Ya está en el editor.
5. Pieza del profesor: se añadió el **aviso antes de pisar borradores** al copiar y el texto exacto para quien no tiene materias.
6. Aviso de pantalla chica con el texto de la decisión 9. Si falla el `import()` del editor, ahora sale un mensaje en vez de quedar en «Abriendo…».
7. `ESTADO-ACTUAL.md`: la línea de plantillas se compensó compactando §5b (roster y tutores), como pedía la Parte A. El arranque queda en **10,478 / 10,500**.
8. Las actions usan `plantilla.editar_materia` como puerta común. El alcance `plantel` lo exige `autorizarEdicionPlantilla` con `plantilla.editar`. El efecto es el del prompt, pero la puerta del plantel vive en el puro y no en `exigir`.

### 7. Lo no verificado

- **El SQL `crear-plantillas-vista.sql` sigue sin aplicar**: nada se ha guardado ni publicado contra la base.
- Ninguna sesión real de directivo, Administración, profesor, alumno ni tutor.
- Ninguna prueba del editor con ratón ni con teclado real (arrastre, asas, Ctrl+Z).
- La comparación visual antes/después de las cuatro vistas (render a HTML) no se hizo. Las suites fijan los textos, pero no el aspecto.
- Bundle: el editor quedó en su propio chunk, que ningún manifiesto de página de `.next/server/app` carga de entrada (solo lo citan los cargadores del `import()` dinámico). No se midió en el navegador con la sesión de un alumno.

## Aplicación del SQL (2026-12-15)

Claude lo aplicó con `apply_migration` («aplicalo tu», el responsable). Verificación de solo lectura: RLS activa con 0 políticas, los 9 constraints, `clave` generada y las dos funciones solo para `service_role`. Las RPC se probaron en una transacción que termina en excepción, así que no quedó nada escrito. Resultados de las 9 pruebas:

- **Conflictos `40001`:** saltan al guardar con base nula cuando ya hay borrador, al publicar con una base vieja y al publicar sin borrador.
- **Ida y vuelta en milisegundos:** guardar con la base que devolvió la base funciona.
- **Publicar:** borra el borrador.
- **Segunda publicación:** el `on conflict` sobre la UNIQUE con columna generada deja una sola fila.
- **Alcance `materia` en `boleta`:** lo rechaza el CHECK (`23514`).
- **Sin quien edita:** responde `22023`.

Esto cierra dos puntos de «lo no verificado» de la Parte A: el SQL ya se ejecutó y el `on conflict` sí infiere la UNIQUE.

El diagnóstico después da 0 filas, 0 claves repetidas, 0 plantillas que no validan y 16 materias con dueño activo. Lo que sigue sin verificar es todo lo que necesita sesión (Partes B–D, §7).
