# RUMBO — en medio de qué estamos

**Generado por `node scripts/gen-rumbo.mjs`; la cabecera va a mano.**

- **Campaña:** cerrar las UIs pendientes del Océano.
- **Se da por terminada cuando:** las seis pantallas operan, CI verde.

## Fuera de alcance ahora

- Operación de persona: asignaciones y claves.
- `docs/sistema/MATRIZ-UX.md`: pendiente abierto.
- Legacy y fallbacks (R8): no se retiran.

<!-- GENERADO: no editar a mano, lo reescribe scripts/gen-rumbo.mjs -->
Contexto, no alcance: nada de esto entra en tu tarea si el prompt no lo nombra.
- **Rama y HEAD:** main · 67501ee

## Qué cerró (últimos 10 commits)

- 67501ee · El profesor ve la asistencia de su materia aunque la capture otro
- 0767b97 · Subir asistencia probado con sesión real: 1RO A, Ciencias Naturales I, p…
- e662b33 · Asistencia toma la forma de calificaciones: catálogo y una tarjeta
- 44d9c48 · Pedir un archivo se hace de una sola forma en todo el portal
- 738d897 · El comentario personal del alumno se puede escribir, y solo tres lo escr…
- 617718b · Aplicados los dos SQL de la propiedad de materias
- 54b1faa · La materia la asigna el técnico, y tiene un solo dueño activo
- a1f1546 · Subir asistencia es capturar: ya no le da la materia a quien sube
- 29ef742 · Servicio Escolar pasa a capturar asistencia, sin quitarle la materia a n…
- c51b03b · El portal se puede enlazar: pestaña, apartado y modo viven en la direcci…

## Lo que más pesa hoy

- sql-agenda-citas — Agenda de citas: el directivo no ha publicado ningún horario (SQL ya aplicado) · `node scripts/diag-agenda-citas.mjs` · persona
- claves-compartidas-profesores — 15 de 22 profesores comparten contraseña · `node scripts/diag-credenciales-duplicadas.mjs` · persona
- rotar-password-supabase — Rotar la contraseña de Supabase · sin comando de verificación · persona
- tabla-calificaciones-inexistente — archivos_calificaciones: una action viva apunta a una tabla que no esta en public · `node scripts/check-supabase-public.mjs` · persona
- C10 (todo scripts/*.mjs tiene fila en scripts/README.md) = 19
- C11 (ningún componente de app/ se define a mano en más de un archivo) = 21
- C20 (ningún supabase/*.sql nuevo crea una política `true` ni da GRANT a anon) = 27
<!-- FIN GENERADO -->
