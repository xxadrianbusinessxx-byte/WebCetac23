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
