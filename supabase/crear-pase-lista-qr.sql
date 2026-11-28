-- ============================================================================
-- PASE DE LISTA CON QR: credenciales, asistencia por bloque y «fuera de escuela»
-- Proyecto: mi-web-escolar (CETAC 23)
-- Ejecutar en: Supabase SQL Editor.  Fecha: 2026-11-27  ·  PROMPT AE, Parte A
--
-- ADITIVO e idempotente: cuatro tablas nuevas, una columna nullable en dos tablas
-- existentes y tres funciones nuevas. No borra ni renombra nada; se puede
-- ejecutar dos veces.
--
-- POR QUÉ CADA PIEZA (decisiones del responsable del 2026-11-27):
--   · alumno_credenciales — el QR lleva una clave OPACA (C23-XXXXXXXXD), no la
--     CURP. Una sola activa por alumno; regenerar revoca la anterior. La clave
--     sale de lib/escolar/alumno/credencial-qr-puro.ts; aquí solo se comprueba su
--     forma (el dígito verificador lo valida la app).
--   · asistencia_bloques — el pase de lista es POR BLOQUE (1.ª o 2.ª clase de la
--     materia ese día). Es el DETALLE; el resumen sigue en asistencia_alumnos /
--     clases_impartidas, que leen calendario, parcial, boleta y tutor. No es un
--     camino paralelo (R6): es la granularidad que esas tablas no tienen.
--   · alumno_fuera_de_escuela — alumno inscrito del que no se sabe si regresará.
--     Mientras esté activo no se le escribe asistencia (sus días quedan
--     `pendiente`, nunca falta). No es una etiqueta (§6 de la filosofía: un dato
--     con significado fijo no vive como etiqueta).
--   · origen — quién escribió el resumen de un día: 'excel' o 'qr'. NULL = legado
--     (todo lo anterior vino del Excel). Sirve para avisar antes de reemplazar.
--   · asignacion_solicitudes — el profesor pide al técnico que corrija el dueño
--     de una materia (ya tiene otro dueño, o se equivocó al tomarla). No va por la
--     mensajería interna porque está apagada desde 2026-11-12 (pendiente
--     `mensajeria-apagada`): el técnico las ve en Técnico › Asignaciones.
--
-- IDENTIDADES: alumno por CURP; materia por grupo_materias.id (modelo B); ciclo
-- por periodos.id (R5); profesor por PROFESORES.ID (smallint, como en
-- asistencia_alumnos.profesor_id). Sin FK a PROFESORES (tabla legado), igual que
-- el resto de las columnas profesor_id.
--
-- RLS activa y SIN políticas (C20): el servidor lee y escribe con service_role.
-- ============================================================================

-- 1) Credencial QR del alumno -------------------------------------------------
create table if not exists public.alumno_credenciales (
  id                      uuid primary key default gen_random_uuid(),
  curp                    text not null check (char_length(curp) between 1 and 40),
  -- C23- + 8 de base32 Crockford + 1 verificador (también de ese alfabeto).
  clave                   text not null unique
                            check (clave ~ '^C23-[0-9A-HJKMNP-TV-Z]{9}$'),
  activa                  boolean not null default true,
  emitida_en              timestamptz not null default now(),
  -- NULL = la generó el sistema la primera vez que alguien la pidió.
  emitida_por             smallint,
  revocada_en             timestamptz
);

comment on table public.alumno_credenciales is
  'PROMPT AE: clave opaca del QR de la credencial del alumno. Una activa por CURP; regenerar revoca la anterior.';

create unique index if not exists alumno_credenciales_una_activa_uidx
  on public.alumno_credenciales (curp) where activa;

-- 2) Asistencia por bloque (detalle del pase de lista) -----------------------
create table if not exists public.asistencia_bloques (
  id                uuid primary key default gen_random_uuid(),
  curp              text not null check (char_length(curp) between 1 and 40),
  grupo_materia_id  uuid not null references public.grupo_materias(id) on delete restrict,
  periodo_id        uuid references public.periodos(id) on delete restrict,
  fecha             date not null,
  bloque            smallint not null check (bloque between 1 and 12),
  presente          boolean not null,
  profesor_id       smallint not null,
  -- uuid que genera el celular por subida: reintentar el mismo lote no duplica.
  lote_id           uuid not null,
  registrado_en     timestamptz not null default now(),
  constraint asistencia_bloques_unico unique (curp, grupo_materia_id, fecha, bloque)
);

comment on table public.asistencia_bloques is
  'PROMPT AE: detalle por bloque del pase de lista con QR. El resumen del día se deriva a asistencia_alumnos y clases_impartidas.';

create index if not exists asistencia_bloques_gm_fecha_idx
  on public.asistencia_bloques (grupo_materia_id, fecha);

-- 3) Alumno fuera de escuela -------------------------------------------------
create table if not exists public.alumno_fuera_de_escuela (
  id             uuid primary key default gen_random_uuid(),
  curp           text not null check (char_length(curp) between 1 and 40),
  periodo_id     uuid not null references public.periodos(id) on delete restrict,
  desde          date not null,
  motivo         text check (motivo is null or char_length(motivo) <= 300),
  marcado_por    smallint not null,
  marcado_en     timestamptz not null default now(),
  activo         boolean not null default true,
  levantado_por  smallint,
  levantado_en   timestamptz
);

comment on table public.alumno_fuera_de_escuela is
  'PROMPT AE: alumno inscrito del que no se sabe si regresará. Activo = no se le escribe asistencia. Solo Administración y Directivo levantan la marca.';

create unique index if not exists alumno_fuera_de_escuela_activo_uidx
  on public.alumno_fuera_de_escuela (curp) where activo;

-- 4) Solicitudes de cambio de dueño de materia ------------------------------
create table if not exists public.asignacion_solicitudes (
  id                uuid primary key default gen_random_uuid(),
  grupo_materia_id  uuid not null references public.grupo_materias(id) on delete restrict,
  solicitante_id    smallint not null,
  motivo            text not null check (char_length(motivo) between 1 and 500),
  estado            text not null default 'pendiente'
                      check (estado in ('pendiente', 'resuelta', 'descartada')),
  creada_en         timestamptz not null default now(),
  resuelta_por      smallint,
  resuelta_en       timestamptz
);

comment on table public.asignacion_solicitudes is
  'PROMPT AE: el profesor pide al técnico cambiar el dueño de una materia. El técnico la resuelve en Técnico › Asignaciones.';

-- Una solicitud viva por profesor y materia: pedir dos veces no duplica.
create unique index if not exists asignacion_solicitudes_pendiente_uidx
  on public.asignacion_solicitudes (grupo_materia_id, solicitante_id) where estado = 'pendiente';

-- 5) Origen del resumen del día ---------------------------------------------
alter table public.asistencia_alumnos add column if not exists origen text;
alter table public.clases_impartidas  add column if not exists origen text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'asistencia_alumnos_origen_chk') then
    alter table public.asistencia_alumnos
      add constraint asistencia_alumnos_origen_chk check (origen is null or origen in ('excel', 'qr'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'clases_impartidas_origen_chk') then
    alter table public.clases_impartidas
      add constraint clases_impartidas_origen_chk check (origen is null or origen in ('excel', 'qr'));
  end if;
end $$;

alter table public.alumno_credenciales     enable row level security;
alter table public.asistencia_bloques      enable row level security;
alter table public.alumno_fuera_de_escuela enable row level security;
alter table public.asignacion_solicitudes  enable row level security;

-- ----------------------------------------------------------------------------
-- asegurar_credenciales_alumnos: crea la credencial ACTIVA de cada CURP que aún
-- no tenga una. Las claves llegan generadas por la app (p_filas: [{curp, clave}]);
-- un alumno que ya tiene credencial activa se salta sin error. PL/pgSQL porque el
-- índice único es PARCIAL (where activa) y PostgREST no sabe apuntar a él.
-- Devuelve cuántas creó.
-- ----------------------------------------------------------------------------
create or replace function public.asegurar_credenciales_alumnos(p_filas jsonb)
returns integer
language plpgsql
as $$
declare
  v_creadas integer;
begin
  if jsonb_typeof(coalesce(p_filas, '[]'::jsonb)) <> 'array' then
    raise exception 'Las credenciales no tienen la forma esperada.' using errcode = '22023';
  end if;
  insert into public.alumno_credenciales (curp, clave)
  select upper(trim(f.curp)), f.clave
    from jsonb_to_recordset(coalesce(p_filas, '[]'::jsonb)) as f(curp text, clave text)
   where f.curp is not null and trim(f.curp) <> ''
  on conflict (curp) where activa do nothing;
  get diagnostics v_creadas = row_count;
  return v_creadas;
end;
$$;

-- ----------------------------------------------------------------------------
-- regenerar_credencial_alumno: revoca la activa y crea otra, en una sola
-- transacción (si se cortara a la mitad, el alumno quedaría sin credencial).
-- ----------------------------------------------------------------------------
create or replace function public.regenerar_credencial_alumno(
  p_curp  text,
  p_clave text,
  p_por   smallint
) returns text
language plpgsql
as $$
begin
  update public.alumno_credenciales
     set activa = false, revocada_en = now()
   where curp = upper(trim(p_curp)) and activa;
  insert into public.alumno_credenciales (curp, clave, emitida_por)
  values (upper(trim(p_curp)), p_clave, p_por);
  return p_clave;
end;
$$;

-- ----------------------------------------------------------------------------
-- registrar_pase_lista: guarda UN bloque del pase de lista y el resumen del día
-- ya derivado por la app (lib/escolar/asistencia/pase-lista-puro.ts), en una sola
-- transacción. Orden: bloques → clases → asistencias. Las claves de conflicto son
-- las naturales que ya usa la subida por Excel (asistencia_alumnos_curp_gm_fecha_uidx
-- y clases_impartidas_gm_fecha_uidx), así que una misma materia y día es UNA fila
-- la suba quien la suba.
--
-- p_bloques:     [{curp, grupo_materia_id, periodo_id, fecha, bloque, presente, profesor_id, lote_id}]
-- p_clases:      [{grado, grupo, carrera, fecha, clases, profesor_id, grupo_materia_id, periodo_id}]
-- p_asistencias: [{curp, grado, grupo, carrera, nombre, fecha, clases_asistidas, profesor_id, grupo_materia_id, periodo_id}]
-- ----------------------------------------------------------------------------
create or replace function public.registrar_pase_lista(
  p_bloques     jsonb,
  p_clases      jsonb,
  p_asistencias jsonb
) returns integer
language plpgsql
as $$
declare
  v_bloques integer;
begin
  if jsonb_typeof(coalesce(p_bloques, '[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_clases, '[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_asistencias, '[]'::jsonb)) <> 'array' then
    raise exception 'El pase de lista no tiene la forma esperada.' using errcode = '22023';
  end if;

  insert into public.asistencia_bloques
    (curp, grupo_materia_id, periodo_id, fecha, bloque, presente, profesor_id, lote_id, registrado_en)
  select upper(trim(b.curp)), b.grupo_materia_id, b.periodo_id, b.fecha, b.bloque, b.presente,
         b.profesor_id, b.lote_id, now()
    from jsonb_to_recordset(coalesce(p_bloques, '[]'::jsonb)) as b(
      curp text, grupo_materia_id uuid, periodo_id uuid, fecha date, bloque smallint,
      presente boolean, profesor_id smallint, lote_id uuid)
  on conflict (curp, grupo_materia_id, fecha, bloque) do update
     set presente      = excluded.presente,
         profesor_id   = excluded.profesor_id,
         periodo_id    = excluded.periodo_id,
         lote_id       = excluded.lote_id,
         registrado_en = excluded.registrado_en;
  get diagnostics v_bloques = row_count;

  insert into public.clases_impartidas
    (grado, grupo, carrera, fecha, clases, profesor_id, grupo_materia_id, periodo_id, origen, updated_at)
  select c.grado, c.grupo, c.carrera, c.fecha, c.clases, c.profesor_id, c.grupo_materia_id,
         c.periodo_id, 'qr', now()
    from jsonb_to_recordset(coalesce(p_clases, '[]'::jsonb)) as c(
      grado text, grupo text, carrera text, fecha date, clases integer,
      profesor_id smallint, grupo_materia_id uuid, periodo_id uuid)
  on conflict (grupo_materia_id, fecha) do update
     set clases      = excluded.clases,
         profesor_id = excluded.profesor_id,
         periodo_id  = excluded.periodo_id,
         origen      = 'qr',
         updated_at  = now();

  insert into public.asistencia_alumnos
    (curp, grado, grupo, carrera, nombre, fecha, clases_asistidas, profesor_id, grupo_materia_id,
     periodo_id, origen, updated_at)
  select upper(trim(a.curp)), a.grado, a.grupo, a.carrera, a.nombre, a.fecha, a.clases_asistidas,
         a.profesor_id, a.grupo_materia_id, a.periodo_id, 'qr', now()
    from jsonb_to_recordset(coalesce(p_asistencias, '[]'::jsonb)) as a(
      curp text, grado text, grupo text, carrera text, nombre text, fecha date,
      clases_asistidas integer, profesor_id smallint, grupo_materia_id uuid, periodo_id uuid)
  on conflict (curp, grupo_materia_id, fecha) do update
     set clases_asistidas = excluded.clases_asistidas,
         nombre           = excluded.nombre,
         profesor_id      = excluded.profesor_id,
         periodo_id       = excluded.periodo_id,
         origen           = 'qr',
         updated_at       = now();

  return v_bloques;
end;
$$;

comment on function public.asegurar_credenciales_alumnos(jsonb) is
  'PROMPT AE: crea la credencial activa de cada CURP que no tenga una (las claves las genera la app).';
comment on function public.regenerar_credencial_alumno(text, text, smallint) is
  'PROMPT AE: revoca la credencial activa del alumno y crea otra, en una sola transacción.';
comment on function public.registrar_pase_lista(jsonb, jsonb, jsonb) is
  'PROMPT AE: guarda un bloque del pase de lista y el resumen del día (bloques, clases, asistencias) en una sola transacción.';

revoke execute on function public.asegurar_credenciales_alumnos(jsonb) from public, anon, authenticated;
grant  execute on function public.asegurar_credenciales_alumnos(jsonb) to service_role;
revoke execute on function public.regenerar_credencial_alumno(text, text, smallint) from public, anon, authenticated;
grant  execute on function public.regenerar_credencial_alumno(text, text, smallint) to service_role;
revoke execute on function public.registrar_pase_lista(jsonb, jsonb, jsonb) from public, anon, authenticated;
grant  execute on function public.registrar_pase_lista(jsonb, jsonb, jsonb) to service_role;

-- PostgREST cachea el esquema: sin esto las tablas y funciones dan 404 hasta el
-- siguiente recargado.
notify pgrst, 'reload schema';
