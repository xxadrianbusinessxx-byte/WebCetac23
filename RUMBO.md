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
- **Rama y HEAD:** prompt-aj-metricas-rendimiento · 02d6c82

## Qué cerró (últimos 10 commits)

- 02d6c82 · Editor de Excel en la web (PROMPT AI): editar celdas como en Excel
- 7e287e7 · Reintentar el despliegue de producción del PROMPT AH
- b1e5119 · Plantillas Excel: cierre del PROMPT AH (informe, estado y pendiente)
- 9ef8ef0 · Plantillas Excel, Parte D: bajar, subir y publicar
- f499652 · Plantillas Excel, Parte C: la hoja del alumno en sus cuatro vistas
- 98f5614 · Plantillas Excel, Parte B: lector, recorte, escritor, I/O y actions
- 342c7d8 · Plantillas Excel, Parte A: esquema, bucket, capacidades y diagnóstico
- 662216f · fix(portal-profesor): días de asistencia por materia y aviso del asisten…
- 26a5a7d · App de pase de lista: pestaña Calificaciones con la misma subida de la w…
- 21c2744 · Dirección también sube el seguimiento médico por Excel

## Lo que más pesa hoy

- sql-agenda-citas — Agenda de citas: el directivo no ha publicado ningún horario (SQL ya aplicado) · `node scripts/diag-agenda-citas.mjs` · persona
- claves-compartidas-profesores — 15 de 22 profesores comparten contraseña · `node scripts/diag-credenciales-duplicadas.mjs` · persona
- rotar-password-supabase — Rotar la contraseña de Supabase · sin comando de verificación · persona
- tabla-calificaciones-inexistente — archivos_calificaciones: una action viva apunta a una tabla que no esta en public · `node scripts/check-supabase-public.mjs` · persona
- C10 (todo scripts/*.mjs tiene fila en scripts/README.md) = 19
- C11 (ningún componente de app/ se define a mano en más de un archivo) = 21
- C20 (ningún supabase/*.sql nuevo crea una política `true` ni da GRANT a anon) = 27
<!-- FIN GENERADO -->
