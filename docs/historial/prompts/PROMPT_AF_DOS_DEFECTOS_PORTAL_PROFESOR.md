# PROMPT AF — Dos defectos de pantalla en el portal del profesor

Claude lo redactó el 2026-12-01, a partir de lo que vio al tomar las capturas de la guía del
profesor en `www.cetac23.edu.mx`. Son **dos correcciones de presentación, sin base de datos ni
actions**, así que van completas para Cline.

---

## OBJETIVO

1. **Materias › Asistencia.** La tarjeta «Clases por día (automático)» muestra `LUNES · 0 …
   VIERNES · 0` en todas las materias, mientras que «Total semana» sí trae el número correcto.
   Visto en el portal real: 1RO A · Ciencias Naturales I · Parcial 3 muestra los cinco días en 0
   y `TOTAL SEMANA · 2`, y el horario tiene esa materia el jueves y el viernes. Después del
   cambio debe verse `JUEVES · 1` y `VIERNES · 1`.
2. **Asistente de columnas, paso 2 (Actividades / Parciales).** Con una pantalla de 1366 px,
   cada columna mide un tercio del ancho. En las casillas deshabilitadas, el texto «asignada a
   otra categoría» se pelea por el ancho con el nombre de la columna: el nombre se recorta
   hasta casi desaparecer y el subtítulo queda encimado. Después del cambio debe leerse siempre
   el nombre completo, luego el subtítulo y luego el aviso, uno debajo del otro.

## CONTEXTO (presupuesto acotado: no leas nada más)

Generado con `node scripts/gen-contexto.mjs --tarea=apariencia app/components/asistencias-panel.tsx app/components/materia-mapeo-columnas.tsx`.
`diag-peso-cambio.mjs` asigna este cambio a Cline.

- **Cualquier cambio** → `AGENTS.md` · `ESTADO-ACTUAL.md` · `RUMBO.md` · `docs/normativo/REGLAS_NO_HACER.md` · `docs/normativo/INVARIANTES.md` · `docs/normativo/GLOSARIO.md`
- **Tocar apariencia** → además, `docs/sistema/MATRIZ-UX.md` §3 (las tres reglas) y §2 (la deuda viva).
- Los dos archivos están en la capa **cliente**: solo estado de UI; nunca `lib/supabase` ni `server-only`.
- **Ninguna suite cubre estos archivos hoy**, así que la validación de abajo es la única red de seguridad.

## ESTADO ACTUAL (lo verificó Claude el 2026-12-01: no re-investigar)

**Defecto 1: las claves de los días no coinciden. Solo afecta la pantalla.**
- `app/components/asistencias-panel.tsx:130`: `const DIAS_SEMANA_CORTOS = ["lun", "mar", "mié", "jue", "vie"];`
- `app/components/asistencias-panel.tsx:499-505`: lee `materiaSeleccionada.porDia[d] ?? 0` con esas claves cortas.
- `porDia` lo arma `materiasDelHorario()` (`lib/escolar/horario/horario-semanal-puro.ts:291-313`) con `b.dia_semana`, y la action lo pasa sin cambios (`app/actions/asistencias.ts:803-808`). La columna solo admite `'lunes','martes','miercoles','jueves','viernes'` (`supabase/crear-horario-semanal.sql:46`). Por eso cada búsqueda falla y cae en `?? 0`. El total sí sale bien porque es un contador aparte (`totalSemana`).
- **La plantilla no tiene el defecto.** La fila CLASES la calcula `lib/escolar/horario/horario-semanal.ts:602-607` con `diaSemanaDesdeFecha()`, que regresa las claves largas correctas. No la toques.
- La constante buena ya existe: `DIAS_CLASE_SEMANA` en `horario-semanal-puro.ts:23`. **No la importes en el componente**: ese módulo importa `ciclo/calendario.ts`, y este importa `cache-referencia.ts`, que no debe llegar al cliente. Las otras pantallas resuelven lo mismo con una lista literal: `ORDEN_DIAS` en `horario-escolar-panel.tsx:39` y en `horario-alumno-resumen.tsx:19`.

**Defecto 2: el aviso compite por el ancho con el nombre.**
- `app/components/materia-mapeo-columnas.tsx:79-144`: `GrupoCheckboxes`. El `label` es un `flex items-center`. Contiene la casilla, un `span min-w-0 flex-1 flex-col` con el nombre (`truncate`) y el subtítulo de `identificarColumnaCalificacion(col).etiqueta`, y, si está deshabilitada, un tercer `span ml-auto` con «asignada a {usadaEn}» (`:131-135`) que no tiene `shrink-0` ni `whitespace-nowrap`.
- El paso 2 usa `lg:grid-cols-3` (`:510`) y el paso de la vista principal usa `lg:grid-cols-2` (`:473`). Hay 4 usos de `GrupoCheckboxes` (`:485`, `:523`, `:538`, `:623`), todos con `usadaEn="otra categoría"`.
- El mismo componente se usa en la app del teléfono (`app/pase-lista/calificaciones-app.tsx`), en una sola columna. La corrección debe funcionar en los dos tamaños.

## DECISIONES TOMADAS (no las reabras)

1. **Defecto 1:** cambia la lista a las claves largas sin acento, que son las que guarda la base. Renómbrala `DIAS_CLAVE` y deja un comentario de una línea que apunte a `DIAS_CLASE_SEMANA`. `DIAS_LARGO` se queda igual porque son las etiquetas visibles. No toques la action, el módulo puro ni el tipo `MateriaHorarioUI`.
2. **Defecto 2:** el aviso «asignada a …» pasa **dentro** del `span` de texto, como tercera línea bajo el subtítulo, con el mismo estilo de 9 px que tiene hoy. El nombre cambia de `truncate` a `break-words` para que nunca se oculte. **No cambies la rejilla** (`lg:grid-cols-3` se queda).
3. No toques «Carrera: todas», que también se recorta en pantallas angostas. Queda anotado aparte (ver INFORME §6).

## RESULTADO ESPERADO

- Con 1RO A · Ciencias Naturales I · Parcial 3: `LUNES · 0 · MARTES · 0 · MIÉRCOLES · 0 · JUEVES · 1 · VIERNES · 1 · TOTAL SEMANA · 2`.
- Para cualquier materia, la suma de los cinco días es igual a «Total semana».
- En el paso 2, una casilla deshabilitada muestra el nombre completo, el subtítulo y el aviso, uno debajo del otro, sin que nada se encime, tanto a 1366 px como a 375 px.

## REGLAS / SEGURIDAD / RENDIMIENTO

- Son solo dos archivos: `asistencias-panel.tsx` y `materia-mapeo-columnas.tsx`. Cualquier otro archivo es una desviación que va en el INFORME §6.
- No crees un componente nuevo. La regla C11 del `test-orden` cuenta componentes escritos a mano, con trinquete en 21.
- No importes módulos de `lib/` que lleven `cache-referencia` a un componente cliente.

## VALIDACIÓN

- Antes y después: `node --conditions=react-server` sobre `materiasDelHorario()` con dos bloques de prueba (`jueves`, `viernes`). Debe dar `porDia = { jueves: 1, viernes: 1 }` y `totalSemana = 2`. Muestra que `DIAS_CLAVE.reduce((s, d) => s + (porDia[d] ?? 0), 0)` vale 2 con la lista nueva y 0 con la vieja.
- Defecto 2: renderiza `GrupoCheckboxes` a HTML, con una columna deshabilitada y una con subtítulo. Comprueba que el texto «asignada a» quede dentro del mismo `span` que el nombre y que el nombre ya no lleve `truncate`.
- `npm run test:ci` en verde (el CI completo).
- Prueba con sesión real de profesor, que hace la persona: Materias › Asistencia en 1RO A · Ciencias Naturales I · Parcial 3, y el asistente de columnas a 1366 px.

## INFORME

`docs/historial/informes/INFORME-PROMPT-AF.md`, con las 7 secciones de siempre:
1. qué se hizo;
2. quién y qué pudo o no pudo hacer;
3. cómo se midió (antes y después);
4. qué normas respetó;
5. si sigue la filosofía y la arquitectura;
6. desviaciones, incluido el pendiente de «Carrera: todas»;
7. qué no se verificó.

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

Este prompt no autoriza nada destructivo.

---

## EJECUCIÓN Y RETROALIMENTACIÓN (2026-12-01)

- Por decisión del usuario, lo ejecutó Claude y no Cline. El informe está en `docs/historial/informes/INFORME-PROMPT-AF.md`.
- **Corrección a la VALIDACIÓN de este prompt.** Pedía `node --conditions=react-server` para las dos pruebas, pero esa condición sirve solo para la prueba del módulo puro. Para renderizar el componente hay que correr sin ella: con ella, `react` resuelve a su versión de servidor, que no exporta `useRef` ni `useState`, y la transpilación falla.
- Se agregó una medición en el navegador integrado (a 300 px y a 200 px) que el prompt no pedía. Sirvió para confirmar que el nombre se parte en dos líneas en lugar de recortarse.
