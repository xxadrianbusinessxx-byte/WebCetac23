# INFORME — PROMPT AF: dos defectos de pantalla en el portal del profesor

Ejecutado por Claude el 2026-12-01, a pedido del usuario («Ejecutado tú»), aunque
`diag-peso-cambio.mjs` asignaba el cambio a Cline. Prompt:
`docs/historial/prompts/PROMPT_AF_DOS_DEFECTOS_PORTAL_PROFESOR.md`.

## 1. Qué se hizo

- **`app/components/asistencias-panel.tsx`.** La tarjeta «Clases por día (automático)» buscaba los días con las claves `lun`, `mar`, `mié`, `jue` y `vie`. El horario los guarda como `lunes` … `viernes`. Se cambió la lista a `DIAS_CLAVE = ["lunes", "martes", "miercoles", "jueves", "viernes"]` y se agregó un comentario que apunta a `DIAS_CLASE_SEMANA`. `DIAS_LARGO`, que son las etiquetas visibles, no cambió.
- **`app/components/materia-mapeo-columnas.tsx` (`GrupoCheckboxes`).**
  - El aviso «asignada a {usadaEn}» se movió dentro de la columna de texto, como tercera línea bajo el subtítulo.
  - El nombre cambió de `truncate` a `break-words`.
  - La rejilla `lg:grid-cols-3` del paso 2 no cambió.

## 2. Quién hizo qué, y qué no se pudo hacer

- **Claude** diagnosticó, redactó el prompt, lo ejecutó y midió el antes y el después.
- **Cline** no intervino.
- **No se pudo probar con una sesión real de profesor**, porque el portal exige credenciales reales. Esa prueba le toca a la persona (ver §7).

## 3. Cómo se midió

**Defecto 1.** Se probó `materiasDelHorario()` real con dos bloques de prueba (`jueves` y `viernes`) y la lista leída del propio panel:

| | `porDia` | `totalSemana` | Suma de los 5 días |
|---|---|---|---|
| Antes | `{"jueves":1,"viernes":1}` | 2 | **0** |
| Después | `{"jueves":1,"viernes":1}` | 2 | **2** |

**Defecto 2.** Se transpiló el `GrupoCheckboxes` real con `typescript.transpileModule` y se renderizó con `react-dom/server`, con una casilla libre y una deshabilitada con subtítulo:

| | Clase del nombre | ¿Aviso dentro de la columna de texto? |
|---|---|---|
| Antes | `truncate` | no |
| Después | `break-words` | **sí** |

**Medición en el navegador integrado.** El HTML renderizado se cargó con Tailwind, a 300 px y a 200 px de ancho, y se midió con `getBoundingClientRect`:
- A 300 px, las tres líneas quedan apiladas sin cruzarse: nombre de 106 a 122, subtítulo de 122 a 136 y aviso de 136 a 149.
- A 200 px, el nombre «ACT1 EXAMEN DIAGNOSTICO» se parte en dos líneas en lugar de recortarse.

**CI.** `npm run test:ci` terminó con código de salida 0, con 75 suites y el build compilado.

## 4. Normas respetadas

- Cambio aditivo, limitado a los dos archivos del alcance. Sin SQL, sin actions y sin tocar `lib/`.
- No se creó ningún componente, así que la regla C11 de `test-orden` no cambia.
- No se importó `horario-semanal-puro.ts` en el cliente, porque arrastraría `cache-referencia` a través de `calendario.ts`.
- Ningún umbral de `test-orden` se aflojó.

## 5. Filosofía y arquitectura

- La fuente de verdad de los días sigue siendo `horario_bloques.dia_semana`. El panel ahora la lee con sus claves en lugar de traducirlas, y no se creó una segunda lista con otro formato.
- La lista literal en el componente repite lo que ya hacen `horario-escolar-panel.tsx:39` y `horario-alumno-resumen.tsx:19`. Son tres copias de la misma lista. Unificarlas necesita un módulo puro de días que no importe `calendario.ts`. Queda como deuda, fuera de este alcance.

## 6. Desviaciones

- **Lo ejecutó Claude, no Cline.** Fue decisión del usuario.
- **«Carrera: todas» sigue sin corregirse.** En pantallas angostas el selector se ve como «Carrera: tod». Está fuera del alcance (decisión 3 del prompt).
- Para la revisión visual se agregó una entrada temporal en `Desktop/web/.claude/launch.json`. Se retiró al terminar y ese archivo no está en git.

## 7. Qué no se verificó

- La prueba con sesión real de profesor en `www.cetac23.edu.mx`:
  - Materias › Asistencia en 1RO A · Ciencias Naturales I · Parcial 3 debe mostrar `JUEVES · 1 · VIERNES · 1 · TOTAL SEMANA · 2`.
  - El paso 2 del asistente de columnas a 1366 px.
- La app del teléfono (`/pase-lista` › Calificaciones), que usa el mismo `GrupoCheckboxes`, no se abrió. Se espera que funcione porque la medición a 200 px es más angosta que la de un teléfono.
- **CI:** `npm run test:ci` terminó con código de salida 0: 75 suites, `test-orden` y `verificar-docs` en OK, y el build compiló.
