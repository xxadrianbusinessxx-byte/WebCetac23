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
- **Rama y HEAD:** prompt-ah-plantillas-excel · 662216f

## Qué cerró (últimos 10 commits)

- 662216f · fix(portal-profesor): días de asistencia por materia y aviso del asisten…
- 26a5a7d · App de pase de lista: pestaña Calificaciones con la misma subida de la w…
- 21c2744 · Dirección también sube el seguimiento médico por Excel
- ad26a49 · Administración sube el seguimiento médico de muchos alumnos por Excel
- 5b6a323 · Pase de lista: botón desde el portal y guía para instalar o usar en la w…
- ba036b9 · Merge pull request #5 from xxadrianbusinessxx-byte/prompt-ae-pase-lista
- e2c32c0 · Pase de lista con QR, Parte E2: escáner multi-QR, cola sin red, justific…
- 1a9a44b · Pase de lista con QR, Parte E1: app instalable acotada a /pase-lista
- c4ce38f · Pase de lista con QR, Parte D: subida por bloque, conflicto con Excel y…
- 5156065 · Pase de lista con QR, Parte C: mis materias, fuera de escuela y plazo pa…

## Lo que más pesa hoy

- sql-agenda-citas — Agenda de citas: el directivo no ha publicado ningún horario (SQL ya aplicado) · `node scripts/diag-agenda-citas.mjs` · persona
- claves-compartidas-profesores — 15 de 22 profesores comparten contraseña · `node scripts/diag-credenciales-duplicadas.mjs` · persona
- rotar-password-supabase — Rotar la contraseña de Supabase · sin comando de verificación · persona
- tabla-calificaciones-inexistente — archivos_calificaciones: una action viva apunta a una tabla que no esta en public · `node scripts/check-supabase-public.mjs` · persona
- C10 (todo scripts/*.mjs tiene fila en scripts/README.md) = 19
- C11 (ningún componente de app/ se define a mano en más de un archivo) = 21
- C20 (ningún supabase/*.sql nuevo crea una política `true` ni da GRANT a anon) = 27
<!-- FIN GENERADO -->
