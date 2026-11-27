-- ============================================================================
-- REGISTRO DE CALIFICACIONES POR PARCIAL: lo que dirección sube del libro
-- REGISTRO_DE_CALIFICACIONES_<ciclo>.xlsx, una hoja por grupo.
-- Proyecto: mi-web-escolar (CETAC)
-- Ejecutar en: Supabase SQL Editor.  Fecha: 2026-11-26  ·  PROMPT AD, Parte A
--
-- ADITIVO: dos tablas nuevas y una función nueva, con IF NOT EXISTS y CREATE OR
-- REPLACE. No toca calificaciones, grupo_materias, periodos_evaluacion ni grupos.
-- Es idempotente: se puede ejecutar dos veces.
--
-- POR QUÉ UNA TABLA PROPIA y no `calificaciones` con su `evaluacion_id`
-- (decisión del responsable del 2026-11-26):
--   · El registro es el documento que va a SISEMS y su dueño es dirección. Las
--     notas de `calificaciones` las sube cada profesor y alimentan la boleta. Son
--     dos fuentes distintas, a propósito: no es la R6.
--   · Los nombres de materia del libro son los de SISEMS («Conciencia Histórica
--     II», «Submódulo I») y no coinciden con los de `materias`. Se guardan TAL
--     CUAL y no se mapean a `grupo_materias`. Por eso no hay `grupo_materia_id`:
--     es la excepción documentada al modelo B.
--
-- VALORES:
--   · Materia normal: entero del 5 al 10 en `valor`. No lleva NA ni AC.
--   · Socioemocional: 'AC' o 'NA' en `texto`. No entra en ningún promedio.
--   El promedio NO se guarda: lo calcula la página en vivo.
--
-- IDENTIDADES: ciclo por periodos.id (R5); parcial por periodos_evaluacion.id;
-- grupo por grupos.id; alumno por CURP. Quién carga es PROFESORES.ID, un bigint
-- sin FK, igual que boletas_activacion.activada_por.
--
-- RLS activa y SIN políticas (C20): el servidor lee y escribe con service_role y
-- autoriza la app, con exigir("registro_parciales.cargar") para subir.
-- ============================================================================

-- Cada hoja confirmada es una carga: el recibo que ve dirección.
create table if not exists public.registro_parciales_cargas (
  id          uuid primary key default gen_random_uuid(),
  periodo_id  uuid not null references public.periodos(id) on delete cascade,
  grupo_id    uuid not null references public.grupos(id) on delete cascade,
  archivo     text not null default '' check (char_length(archivo) <= 255),
  hoja        text not null default '' check (char_length(hoja) <= 100),
  cargada_por bigint,
  cargada_en  timestamptz not null default now(),
  alumnos     integer not null default 0 check (alumnos >= 0),
  notas       integer not null default 0 check (notas >= 0)
);

comment on table public.registro_parciales_cargas is
  'Registro por parcial (PROMPT AD): una fila por hoja del libro que confirmó dirección. Es el recibo; las notas van en registro_parciales.';

create index if not exists ix_registro_parciales_cargas_grupo
  on public.registro_parciales_cargas (periodo_id, grupo_id, cargada_en desc);

-- Una nota de un alumno en una materia del libro, en un parcial.
create table if not exists public.registro_parciales (
  id              uuid primary key default gen_random_uuid(),
  periodo_id      uuid not null references public.periodos(id) on delete cascade,
  evaluacion_id   uuid not null references public.periodos_evaluacion(id) on delete cascade,
  grupo_id        uuid not null references public.grupos(id) on delete cascade,
  curp            text not null check (char_length(curp) between 1 and 40),
  -- Tal cual el libro (recortado y sin espacios repetidos): es el nombre de SISEMS.
  materia         text not null check (char_length(materia) between 1 and 200),
  -- Posición de la materia en la hoja: el documento las enseña en ese orden.
  orden           smallint not null default 0,
  socioemocional  boolean not null default false,
  valor           smallint check (valor is null or valor between 5 and 10),
  texto           text check (texto is null or texto in ('AC', 'NA')),
  carga_id        uuid references public.registro_parciales_cargas(id) on delete set null,
  actualizado_en  timestamptz not null default now(),
  -- La socioemocional lleva AC/NA y nada más; una materia normal, su número y nada más.
  constraint registro_parciales_valor_coherente check (
    (socioemocional and texto is not null and valor is null)
    or (not socioemocional and valor is not null and texto is null)
  ),
  -- La última nota que entra manda: una sola fila por alumno, materia y parcial.
  constraint registro_parciales_unico unique (evaluacion_id, grupo_id, curp, materia)
);

comment on table public.registro_parciales is
  'Registro por parcial (PROMPT AD): la nota que sube dirección del libro de SISEMS. Materia tal cual el libro, sin grupo_materia_id (excepción al modelo B). Aparte de calificaciones, que es lo que sube cada profesor.';

create index if not exists ix_registro_parciales_alumno
  on public.registro_parciales (curp, periodo_id);

alter table public.registro_parciales_cargas enable row level security;
alter table public.registro_parciales enable row level security;

-- ----------------------------------------------------------------------------
-- cargar_registro_parciales: guarda UNA hoja confirmada, y lo hace en una sola
-- transacción. Inserta la carga y hace el upsert de cada nota; lo que no viene en
-- p_filas no se toca, así que una celda vacía no borra la nota anterior. Va en
-- PL/pgSQL porque tiene que ser atómica (ORDEN §5): si se cortara a la mitad,
-- quedaría un grupo con medio parcial.
--
-- p_filas: [{ evaluacion_id, curp, materia, orden, socioemocional, valor, texto }]
-- ----------------------------------------------------------------------------
create or replace function public.cargar_registro_parciales(
  p_periodo  uuid,
  p_grupo    uuid,
  p_por      bigint,
  p_archivo  text,
  p_hoja     text,
  p_alumnos  integer,
  p_filas    jsonb
) returns uuid
language plpgsql
as $$
declare
  v_carga uuid;
  v_notas integer;
begin
  if not exists (select 1 from public.grupos g where g.id = p_grupo and g.periodo_id = p_periodo) then
    raise exception 'El grupo no pertenece al ciclo indicado.' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_filas, '[]'::jsonb)) <> 'array' then
    raise exception 'Las notas no tienen la forma esperada.' using errcode = '22023';
  end if;
  if exists (
    select 1
      from jsonb_to_recordset(coalesce(p_filas, '[]'::jsonb)) as f(evaluacion_id uuid)
     where not exists (
       select 1 from public.periodos_evaluacion e
        where e.id = f.evaluacion_id and e.periodo_id = p_periodo
     )
  ) then
    raise exception 'Un parcial de la hoja no pertenece al ciclo indicado.' using errcode = '22023';
  end if;

  v_notas := jsonb_array_length(coalesce(p_filas, '[]'::jsonb));

  insert into public.registro_parciales_cargas (periodo_id, grupo_id, archivo, hoja, cargada_por, alumnos, notas)
  values (p_periodo, p_grupo, left(coalesce(p_archivo, ''), 255), left(coalesce(p_hoja, ''), 100), p_por,
          greatest(coalesce(p_alumnos, 0), 0), v_notas)
  returning id into v_carga;

  insert into public.registro_parciales
    (periodo_id, evaluacion_id, grupo_id, curp, materia, orden, socioemocional, valor, texto, carga_id, actualizado_en)
  select p_periodo, f.evaluacion_id, p_grupo, upper(trim(f.curp)), f.materia, coalesce(f.orden, 0),
         coalesce(f.socioemocional, false), f.valor, f.texto, v_carga, now()
    from jsonb_to_recordset(coalesce(p_filas, '[]'::jsonb)) as f(
      evaluacion_id uuid, curp text, materia text, orden smallint,
      socioemocional boolean, valor smallint, texto text)
  on conflict (evaluacion_id, grupo_id, curp, materia) do update
     set orden          = excluded.orden,
         socioemocional = excluded.socioemocional,
         valor          = excluded.valor,
         texto          = excluded.texto,
         carga_id       = excluded.carga_id,
         actualizado_en = excluded.actualizado_en;

  return v_carga;
end;
$$;

comment on function public.cargar_registro_parciales(uuid, uuid, bigint, text, text, integer, jsonb) is
  'PROMPT AD: guarda una hoja confirmada del registro por parcial (la carga y sus notas) en una sola transacción.';

revoke execute on function public.cargar_registro_parciales(uuid, uuid, bigint, text, text, integer, jsonb)
  from public, anon, authenticated;
grant execute on function public.cargar_registro_parciales(uuid, uuid, bigint, text, text, integer, jsonb)
  to service_role;

-- PostgREST cachea el esquema: sin esto las tablas y la función dan 404
-- (PGRST205 / PGRST202) hasta el siguiente recargado.
notify pgrst, 'reload schema';
