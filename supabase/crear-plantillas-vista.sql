-- ============================================================================
-- PLANTILLAS DE VISTA: cómo se dibujan la boleta, el registro por parcial, las
-- calificaciones de una materia y el calendario de asistencia.
-- Proyecto: mi-web-escolar (CETAC)
-- Ejecutar en: Supabase SQL Editor.  Fecha: 2026-12-11  ·  PROMPT AG, Parte A
--
-- ADITIVO: una tabla nueva y dos funciones nuevas, con IF NOT EXISTS y CREATE OR
-- REPLACE. No toca calificaciones, asistencia, boletas_activacion ni
-- grupo_materias. Es idempotente: se puede ejecutar dos veces.
--
-- QUÉ GUARDA: el diseño, nunca los datos. `contenido` es el JSON de la plantilla
-- (bloques, posición y estilo de una lista cerrada); lo valida
-- `lib/escolar/plantilla/plantilla-vista-puro.ts` antes de escribir. Las notas y la
-- asistencia siguen saliendo de sus tablas.
--
-- DOS COMO MÁXIMO por plantilla (decisión del responsable, 2026-12-11): un
-- borrador y la publicada. Lo impone `unique (clave, estado)`. Publicar copia el
-- borrador a la publicada y BORRA el borrador; no hay historial.
--
-- ALCANCES: `plantel` (una por vista, toda la escuela) y `materia` (solo la vista
-- `calificaciones`, por grupo_materia_id: la diseña el dueño activo de la materia).
--
-- IDENTIDADES: materia por grupo_materias.id (modelo B); quién edita por
-- PROFESORES.ID, un bigint sin FK, igual que boletas_activacion.activada_por.
--
-- HORAS EN MILISEGUNDOS: `actualizado_en` se trunca a milisegundos porque viaja
-- al navegador y vuelve como `p_base` para detectar a dos editores a la vez. Un
-- Date de JavaScript no guarda microsegundos: sin truncar, la comparación fallaría
-- siempre.
--
-- RLS activa y SIN políticas (C20): el servidor lee y escribe con service_role y
-- autoriza la app con exigir("plantilla.editar") / exigir("plantilla.editar_materia").
-- ============================================================================

create table if not exists public.plantillas_vista (
  id               uuid primary key default gen_random_uuid(),
  vista            text not null check (vista in ('boleta', 'registro', 'calificaciones', 'asistencia')),
  alcance          text not null check (alcance in ('plantel', 'materia')),
  grupo_materia_id uuid references public.grupo_materias(id) on delete cascade,
  estado           text not null check (estado in ('borrador', 'publicada')),
  -- El JSON de la plantilla. La app lo topa en 32 KB; la base, en 64 KB.
  contenido        jsonb not null check (
    jsonb_typeof(contenido) = 'object' and octet_length(contenido::text) <= 65536
  ),
  version_esquema  smallint not null default 1 check (version_esquema >= 1),
  editado_por      bigint not null,
  actualizado_en   timestamptz not null default date_trunc('milliseconds', now()),
  -- Qué plantilla es, en una sola columna: «boleta:plantel:-» o
  -- «calificaciones:materia:<uuid>». Existe para escribir la regla de dos como máximo.
  clave            text generated always as (
    vista || ':' || alcance || ':' || coalesce(grupo_materia_id::text, '-')
  ) stored,
  -- Cada alcance lleva exactamente su dato, y el de materia solo existe en calificaciones.
  constraint plantillas_vista_alcance_coherente check (
    (alcance = 'plantel' and grupo_materia_id is null)
    or (alcance = 'materia' and grupo_materia_id is not null and vista = 'calificaciones')
  ),
  constraint plantillas_vista_clave_estado unique (clave, estado)
);

comment on table public.plantillas_vista is
  'Plantillas de vista (PROMPT AG, 2026-12-11): el diseño de boleta, registro, calificaciones y asistencia. Como máximo un borrador y una publicada por plantilla. No guarda datos de alumnos.';

-- La lectura de una materia y el ON DELETE CASCADE de grupo_materias.
create index if not exists ix_plantillas_vista_grupo_materia
  on public.plantillas_vista (grupo_materia_id)
  where grupo_materia_id is not null;

alter table public.plantillas_vista enable row level security;

-- ----------------------------------------------------------------------------
-- guardar_borrador_plantilla: crea o actualiza el borrador de UNA plantilla, solo
-- si nadie lo cambió desde que el editor lo cargó. `p_base` es el actualizado_en
-- que el editor leyó (null si no había borrador). Si en la base ya es otro
-- —incluido que exista y no se esperaba, o al revés— lanza 40001 y no escribe.
--
-- Va en PL/pgSQL porque comprobar y escribir tienen que ser una sola cosa
-- (ORDEN §5): `for update` bloquea la fila mientras se decide. Si dos editores
-- crean el primer borrador a la vez, el segundo choca con la UNIQUE (23505): la
-- app lo trata también como conflicto.
-- ----------------------------------------------------------------------------
create or replace function public.guardar_borrador_plantilla(
  p_vista         text,
  p_alcance       text,
  p_grupo_materia uuid,
  p_contenido     jsonb,
  p_base          timestamptz,
  p_por           bigint
) returns timestamptz
language plpgsql
as $$
declare
  v_id     uuid;
  v_actual timestamptz;
  v_nuevo  timestamptz := date_trunc('milliseconds', clock_timestamp());
begin
  if p_por is null then
    raise exception 'Falta quién edita la plantilla.' using errcode = '22023';
  end if;

  select id, actualizado_en into v_id, v_actual
    from public.plantillas_vista
   where vista = p_vista
     and alcance = p_alcance
     and grupo_materia_id is not distinct from p_grupo_materia
     and estado = 'borrador'
   for update;

  -- Sin borrador, v_actual es null: solo pasa si el editor tampoco esperaba uno.
  if v_actual is distinct from p_base then
    raise exception 'Otra persona cambió este borrador.' using errcode = '40001';
  end if;

  if v_id is not null then
    update public.plantillas_vista
       set contenido       = p_contenido,
           version_esquema = coalesce(nullif(p_contenido ->> 'version', '')::smallint, 1),
           editado_por     = p_por,
           actualizado_en  = v_nuevo
     where id = v_id;
  else
    insert into public.plantillas_vista
      (vista, alcance, grupo_materia_id, estado, contenido, version_esquema, editado_por, actualizado_en)
    values
      (p_vista, p_alcance, p_grupo_materia, 'borrador', p_contenido,
       coalesce(nullif(p_contenido ->> 'version', '')::smallint, 1), p_por, v_nuevo);
  end if;

  return v_nuevo;
end;
$$;

comment on function public.guardar_borrador_plantilla(text, text, uuid, jsonb, timestamptz, bigint) is
  'PROMPT AG: guarda el borrador de una plantilla de vista si nadie lo cambió desde p_base (si no, 40001).';

revoke execute on function public.guardar_borrador_plantilla(text, text, uuid, jsonb, timestamptz, bigint)
  from public, anon, authenticated;
grant execute on function public.guardar_borrador_plantilla(text, text, uuid, jsonb, timestamptz, bigint)
  to service_role;

-- ----------------------------------------------------------------------------
-- publicar_plantilla: la publicada toma el contenido del borrador y el borrador se
-- borra, en una sola transacción. Exige que el borrador siga siendo el que el
-- editor guardó (`p_base`); si no existe o cambió, lanza 40001 y no toca nada.
-- Es exclusiva (ORDEN §5): dos escrituras sueltas podrían dejar la publicada nueva
-- con el borrador vivo, o borrar el borrador sin publicar.
-- ----------------------------------------------------------------------------
create or replace function public.publicar_plantilla(
  p_vista         text,
  p_alcance       text,
  p_grupo_materia uuid,
  p_base          timestamptz,
  p_por           bigint
) returns timestamptz
language plpgsql
as $$
declare
  v_id        uuid;
  v_actual    timestamptz;
  v_contenido jsonb;
  v_version   smallint;
  v_nuevo     timestamptz := date_trunc('milliseconds', clock_timestamp());
begin
  if p_por is null then
    raise exception 'Falta quién publica la plantilla.' using errcode = '22023';
  end if;

  select id, actualizado_en, contenido, version_esquema
    into v_id, v_actual, v_contenido, v_version
    from public.plantillas_vista
   where vista = p_vista
     and alcance = p_alcance
     and grupo_materia_id is not distinct from p_grupo_materia
     and estado = 'borrador'
   for update;

  if v_id is null or v_actual is distinct from p_base then
    raise exception 'Otra persona cambió este borrador.' using errcode = '40001';
  end if;

  insert into public.plantillas_vista
    (vista, alcance, grupo_materia_id, estado, contenido, version_esquema, editado_por, actualizado_en)
  values
    (p_vista, p_alcance, p_grupo_materia, 'publicada', v_contenido, v_version, p_por, v_nuevo)
  on conflict (clave, estado) do update
     set contenido       = excluded.contenido,
         version_esquema = excluded.version_esquema,
         editado_por     = excluded.editado_por,
         actualizado_en  = excluded.actualizado_en;

  delete from public.plantillas_vista where id = v_id;

  return v_nuevo;
end;
$$;

comment on function public.publicar_plantilla(text, text, uuid, timestamptz, bigint) is
  'PROMPT AG: publica el borrador de una plantilla de vista (reemplaza la publicada y borra el borrador) en una sola transacción.';

revoke execute on function public.publicar_plantilla(text, text, uuid, timestamptz, bigint)
  from public, anon, authenticated;
grant execute on function public.publicar_plantilla(text, text, uuid, timestamptz, bigint)
  to service_role;

-- PostgREST cachea el esquema: sin esto la tabla y las funciones dan 404
-- (PGRST205 / PGRST202) hasta el siguiente recargado.
notify pgrst, 'reload schema';
