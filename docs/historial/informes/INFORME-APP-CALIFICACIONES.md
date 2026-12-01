# INFORME — Calificaciones en la app de pase de lista (2026-11-30)

Pedido: «en la app de teléfono para profesores agrega el apartado para subir
calificaciones de materia, igual que asistencia, sin nada adicional: la misma
estructura de la web».

## 1. Qué se hizo

| Archivo | Cambio |
|---|---|
| `app/pase-lista/calificaciones-app.tsx` (nuevo) | Pestaña «Calificaciones»: `MateriaSelector` → `SelectorArchivo` → `MateriaMapeoColumnas`, las mismas piezas que Materias › Avance (modo configuración) del portal. |
| `app/pase-lista/pase-lista-client.tsx` | Quinta pestaña, solo si `puedeSubirCalificaciones`; con 5 pestañas la barra pasa a 2 filas (3 + 2). |
| `app/pase-lista/page.tsx` | Resuelve `puede(rol, "calificacion.subir")` en el servidor y lo pasa a la app. |

Sin action, lib, SQL ni capacidad nuevos. La lista de materias sale de
`actionListarMateriasConNombreVisible` (alcance R-4, la misma del portal) y la subida
la hace el mismo asistente con las mismas actions (`actionGuardarMapeoColumnasMateria`,
`actionSubirMateriaExcel` / `actionActualizarMateriaExcel`, `actionSubirCalificacionesArchivo`).

## 2. Quién lo ejecutó

Un solo agente (Claude Code), a pedido directo del usuario («Do it here»). Sin Cline
y sin auditor independiente.

## 3. Cómo se midió

- `npm run test:ci`: primera corrida EXIT=1 por C11 (una copia más de `Aviso`, 22/21);
  se cambió por una clase constante. Segunda corrida **EXIT=0**, 75/75 suites, build OK.
  Los 2 avisos de lint son previos (`roster.ts`, `gen-panel.mjs`).
- El service worker no cambia: las Server Actions son POST y `sw-pase-lista.js` no las toca.

## 4. Normas respetadas

- R6: no hay segunda implementación de la subida; la app monta los componentes del portal.
- La capacidad la decide el servidor con `puede()`; cada action repite `exigir()`.
- C11 sin subir la deuda.

## 5. Filosofía y arquitectura

| Principio | Veredicto |
|---|---|
| Una fuente de verdad | ✔ mismas actions y mismo mapeo de columnas |
| Lógica en `lib/`, UI solo pinta | ✔ el archivo nuevo no decide nada |
| Permiso en el servidor | ✔ `puede()` en `page.tsx` + `exigir()` en cada action |

## 6. Desviaciones y decisiones propias

- Sin cola sin red: «sin nada adicional». Sin internet, la pestaña lo dice y no deja subir.
- No se muestra la tabla de avance (la vista de la materia); solo la subida.

## 7. No verificado

- Nada se vio con sesión real ni en un teléfono: ni la barra de 5 pestañas ni el
  asistente de columnas a ancho de teléfono. Va con el pendiente de probar la app con sesión.
- Sin commit.
