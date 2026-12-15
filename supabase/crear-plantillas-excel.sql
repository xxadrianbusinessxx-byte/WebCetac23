-- ============================================================================
-- PLANTILLAS EXCEL: la boleta, el registro por parcial, las calificaciones de una
-- materia y la asistencia se ven TAL CUAL su Excel (PROMPT AH, Parte A).
-- Proyecto: mi-web-escolar (CETAC)
-- Ejecutar en: Supabase SQL Editor.  Fecha: 2026-12-15  ·  PROMPT AH, Parte A
--
-- ADITIVO e idempotente: se puede ejecutar dos veces. No toca calificaciones,
-- asistencia_alumnos ni registro_parciales: esas siguen siendo la fuente de verdad
-- de los DATOS. Aquí solo se guarda la PRESENTACIÓN (el .xlsx) y sus plantillas.
--
-- 1. `plantillas_vista` (nació con el PROMPT AG el 2026-12-11 y ya está aplicada):
--    se recoge tal cual con IF NOT EXISTS y se amplía su CHECK de coherencia:
--    la plantilla de MATERIA vale en calificaciones Y en asistencia. `contenido`
--    guarda los metadatos del archivo ({ruta, nombre, bytes, sha256}), no el diseño.
-- 2. `excels_vista` (nueva): el ÚLTIMO Excel con datos de cada clave, del que se
--    recorta lo que ve cada alumno. Una fila por clave; subir otra vez la reemplaza.
--      · libro           → periodo_id               (el libro de SISEMS del ciclo)
--      · calificaciones  → grupo_materia_id
--      · asistencia      → grupo_materia_id + evaluacion_id (el parcial)
-- 3. El bucket PRIVADO `excels-vista`: solo lo lee el servidor con service_role.
-- 4. `publicar_excel_vista`: reemplaza la fila de la clave y devuelve la ruta
--    anterior, para borrar ese archivo de Storage. Exclusiva (ORDEN §5).
--
-- Quién sube: PROFESORES.ID, un bigint sin FK (igual que boletas_activacion).
-- RLS activa y SIN políticas (C20): todo pasa por el servidor.
-- ============================================================================

-- ── 1. plantillas_vista ─────────────────────────────────────────────────────
create table if not exists public.plantillas_vista (
  id               uuid primary key default gen_random_uuid(),
  vista            text not null check (vista in ('boleta', 'registro', 'calificaciones', 'asistencia')),
  alcance          text not null check (alcance in ('plantel', 'materia')),
  grupo_materia_id uuid references public.grupo_materias(id) on delete cascade,
  estado           text not null check (estado in ('borrador', 'publicada')),
  contenido        jsonb not null check (
    jsonb_typeof(contenido) = 'object' and octet_length(contenido::text) <= 65536
  ),
  version_esquema  smallint not null default 1 check (version_esquema >= 1),
  editado_por      bigint not null,
  actualizado_en   timestamptz not null default date_trunc('milliseconds', now()),
  clave            text generated always as (
    vista || ':' || alcance || ':' || coalesce(grupo_materia_id::text, '-')
  ) stored,
  constraint plantillas_vista_alcance_coherente check (
    (alcance = 'plantel' and grupo_materia_id is null)
    or (alcance = 'materia' and grupo_materia_id is not null and vista in ('calificaciones', 'asistencia'))
  ),
  constraint plantillas_vista_clave_estado unique (clave, estado)
);

-- La tabla ya existía con el CHECK viejo (materia solo en calificaciones): se
-- reemplaza por el nuevo. Es más permisivo, así que ninguna fila lo incumple.
alter table public.plantillas_vista drop constraint if exists plantillas_vista_alcance_coherente;
alter table public.plantillas_vista add constraint plantillas_vista_alcance_coherente check (
  (alcance = 'plantel' and grupo_materia_id is null)
  or (alcance = 'materia' and grupo_materia_id is not null and vista in ('calificaciones', 'asistencia'))
);

comment on table public.plantillas_vista is
  'Plantillas Excel (PROMPT AH, 2026-12-15; nació en el PROMPT AG): la plantilla .xlsx de cada vista, de la escuela o de una materia. contenido = {ruta, nombre, bytes, sha256} del archivo en el bucket excels-vista. Como máximo un borrador y una publicada.';

create index if not exists ix_plantillas_vista_grupo_materia
  on public.plantillas_vista (grupo_materia_id)
  where grupo_materia_id is not null;

alter table public.plantillas_vista enable row level security;

-- Las dos RPC del PROMPT AG siguen sirviendo tal cual: guardan y publican un
-- `contenido` jsonb con control de dos editores (40001). Se recogen aquí para que
-- el repositorio describa la base completa.
create or replace function public.guardar_borrador_plantilla(
  p_vista text, p_alcance text, p_grupo_materia uuid,
  p_contenido jsonb, p_base timestamptz, p_por bigint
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
   where vista = p_vista and alcance = p_alcance
     and grupo_materia_id is not distinct from p_grupo_materia
     and estado = 'borrador'
   for update;
  if v_actual is distinct from p_base then
    raise exception 'Otra persona cambió este borrador.' using errcode = '40001';
  end if;
  if v_id is not null then
    update public.plantillas_vista
       set contenido = p_contenido,
           version_esquema = coalesce(nullif(p_contenido ->> 'version', '')::smallint, 1),
           editado_por = p_por, actualizado_en = v_nuevo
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

revoke execute on function public.guardar_borrador_plantilla(text, text, uuid, jsonb, timestamptz, bigint)
  from public, anon, authenticated;
grant execute on function public.guardar_borrador_plantilla(text, text, uuid, jsonb, timestamptz, bigint)
  to service_role;

create or replace function public.publicar_plantilla(
  p_vista text, p_alcance text, p_grupo_materia uuid, p_base timestamptz, p_por bigint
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
   where vista = p_vista and alcance = p_alcance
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
     set contenido = excluded.contenido, version_esquema = excluded.version_esquema,
         editado_por = excluded.editado_por, actualizado_en = excluded.actualizado_en;
  delete from public.plantillas_vista where id = v_id;
  return v_nuevo;
end;
$$;

revoke execute on function public.publicar_plantilla(text, text, uuid, timestamptz, bigint)
  from public, anon, authenticated;
grant execute on function public.publicar_plantilla(text, text, uuid, timestamptz, bigint)
  to service_role;

-- ── 2. excels_vista ─────────────────────────────────────────────────────────
create table if not exists public.excels_vista (
  id               uuid primary key default gen_random_uuid(),
  vista            text not null check (vista in ('libro', 'calificaciones', 'asistencia')),
  periodo_id       uuid references public.periodos(id) on delete cascade,
  grupo_materia_id uuid references public.grupo_materias(id) on delete cascade,
  evaluacion_id    uuid references public.periodos_evaluacion(id) on delete cascade,
  ruta             text not null check (char_length(ruta) between 1 and 300),
  nombre           text not null check (char_length(nombre) between 1 and 200),
  bytes            integer not null check (bytes > 0 and bytes <= 2097152),
  sha256           text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  subido_por       bigint not null,
  subido_en        timestamptz not null default now(),
  clave            text generated always as (
    vista || ':' || coalesce(periodo_id::text, '-') || ':' ||
    coalesce(grupo_materia_id::text, '-') || ':' || coalesce(evaluacion_id::text, '-')
  ) stored,
  -- Cada vista lleva exactamente su clave.
  constraint excels_vista_clave_coherente check (
    (vista = 'libro' and periodo_id is not null and grupo_materia_id is null and evaluacion_id is null)
    or (vista = 'calificaciones' and grupo_materia_id is not null and evaluacion_id is null)
    or (vista = 'asistencia' and grupo_materia_id is not null and evaluacion_id is not null)
  ),
  constraint excels_vista_clave unique (clave)
);

comment on table public.excels_vista is
  'Excel publicados (PROMPT AH, 2026-12-15): el último .xlsx con datos de cada clave (libro por ciclo; calificaciones por grupo_materia; asistencia por grupo_materia y parcial). Es PRESENTACIÓN: los datos viven en calificaciones, asistencia_alumnos y registro_parciales.';

create index if not exists ix_excels_vista_grupo_materia
  on public.excels_vista (grupo_materia_id)
  where grupo_materia_id is not null;

alter table public.excels_vista enable row level security;

-- ── 3. Bucket privado ───────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'excels-vista', 'excels-vista', false, 2097152,
  array['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']
)
on conflict (id) do nothing;

-- ── 4. publicar_excel_vista ─────────────────────────────────────────────────
-- Reemplaza (o crea) la fila de la clave y devuelve la ruta del archivo anterior
-- (null si no había, o si es el mismo). Una sola transacción: no puede quedar la
-- fila apuntando a un archivo que ya se borró.
create or replace function public.publicar_excel_vista(
  p_vista         text,
  p_periodo       uuid,
  p_grupo_materia uuid,
  p_evaluacion    uuid,
  p_ruta          text,
  p_nombre        text,
  p_bytes         integer,
  p_sha256        text,
  p_por           bigint
) returns text
language plpgsql
as $$
declare
  v_anterior text;
begin
  if p_por is null then
    raise exception 'Falta quién sube el archivo.' using errcode = '22023';
  end if;

  select ruta into v_anterior
    from public.excels_vista
   where vista = p_vista
     and periodo_id is not distinct from p_periodo
     and grupo_materia_id is not distinct from p_grupo_materia
     and evaluacion_id is not distinct from p_evaluacion
   for update;

  insert into public.excels_vista
    (vista, periodo_id, grupo_materia_id, evaluacion_id, ruta, nombre, bytes, sha256, subido_por, subido_en)
  values
    (p_vista, p_periodo, p_grupo_materia, p_evaluacion, p_ruta, p_nombre, p_bytes, p_sha256, p_por, now())
  on conflict (clave) do update
     set ruta = excluded.ruta, nombre = excluded.nombre, bytes = excluded.bytes,
         sha256 = excluded.sha256, subido_por = excluded.subido_por, subido_en = excluded.subido_en;

  return nullif(v_anterior, p_ruta);
end;
$$;

comment on function public.publicar_excel_vista(text, uuid, uuid, uuid, text, text, integer, text, bigint) is
  'PROMPT AH: publica el Excel de una clave y devuelve la ruta del anterior para borrarlo de Storage.';

revoke execute on function public.publicar_excel_vista(text, uuid, uuid, uuid, text, text, integer, text, bigint)
  from public, anon, authenticated;
grant execute on function public.publicar_excel_vista(text, uuid, uuid, uuid, text, text, integer, text, bigint)
  to service_role;

notify pgrst, 'reload schema';
