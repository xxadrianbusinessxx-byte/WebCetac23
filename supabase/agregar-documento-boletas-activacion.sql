-- ============================================================================
-- boletas_activacion.documento: qué DOCUMENTO se activa, la boleta o el registro
-- por parcial. Cada uno se activa por su lado.
-- Proyecto: mi-web-escolar (CETAC)
-- Ejecutar en: Supabase SQL Editor.  Fecha: 2026-11-26  ·  PROMPT AD, Parte A
-- Requiere: crear-boletas-activacion.sql (ya aplicado).
--
-- Decisión del responsable (2026-11-26): el registro de calificaciones que ve el
-- alumno se activa APARTE de la boleta. Activar o desactivar uno no toca el otro.
--
-- ADITIVO. Las filas que ya existen son boletas, así que la columna nace con
-- default 'boleta' y las describe tal como son: no es un NOT NULL retroactivo que
-- rompa nada.
--
-- El ÚNICO drop es el del ÍNDICE ux_boletas_activacion_vigente, que se recrea con
-- `documento`. Sin él, una boleta y un registro vigentes del mismo alcance
-- chocarían. No se pierde ningún dato.
--
-- activar_boleta NO cambia de firma. Un séptimo parámetro con default crearía una
-- segunda sobrecarga y dejaría ambigua cualquier llamada de 6 argumentos. Se
-- reemplaza su cuerpo para que cierre solo boletas, y la activación de cualquier
-- documento va por activar_documento, que es nueva.
-- Es idempotente: se puede ejecutar dos veces.
-- ============================================================================

alter table public.boletas_activacion
  add column if not exists documento text not null default 'boleta';

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'boletas_activacion_documento_valido'
       and conrelid = 'public.boletas_activacion'::regclass
  ) then
    alter table public.boletas_activacion
      add constraint boletas_activacion_documento_valido
      check (documento in ('boleta', 'registro_parciales'));
  end if;
end $$;

comment on column public.boletas_activacion.documento is
  'PROMPT AD: qué documento activa la fila: boleta (la del PROMPT X) o registro_parciales. Cada uno con su propia vigente por alcance.';

-- Una sola activación VIGENTE por documento y alcance dentro de un ciclo.
drop index if exists public.ux_boletas_activacion_vigente;
create unique index if not exists ux_boletas_activacion_vigente
  on public.boletas_activacion (periodo_id, documento, alcance, coalesce(grado, ''), coalesce(grupo_id::text, ''))
  where activa;

-- ----------------------------------------------------------------------------
-- activar_documento: cierra la vigente del MISMO documento y alcance (si la hay)
-- y abre la nueva, en una transacción. Es exclusiva, por eso va en PL/pgSQL
-- (ORDEN §5).
-- ----------------------------------------------------------------------------
create or replace function public.activar_documento(
  p_documento  text,
  p_periodo    uuid,
  p_evaluacion uuid,
  p_alcance    text,
  p_grado      text,
  p_grupo      uuid,
  p_por        bigint
) returns uuid
language plpgsql
as $$
declare
  v_id uuid;
begin
  if p_documento is null or p_documento not in ('boleta', 'registro_parciales') then
    raise exception 'Ese documento no se puede activar.' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.periodos_evaluacion e
    where e.id = p_evaluacion and e.periodo_id = p_periodo
  ) then
    raise exception 'El parcial no pertenece al ciclo indicado.' using errcode = '22023';
  end if;

  if p_grupo is not null and not exists (
    select 1 from public.grupos g
    where g.id = p_grupo and g.periodo_id = p_periodo
  ) then
    raise exception 'El grupo no pertenece al ciclo indicado.' using errcode = '22023';
  end if;

  update public.boletas_activacion
     set activa = false,
         desactivada_por = p_por,
         desactivada_en = now()
   where activa
     and periodo_id = p_periodo
     and documento = p_documento
     and alcance = p_alcance
     and coalesce(grado, '') = coalesce(p_grado, '')
     and coalesce(grupo_id::text, '') = coalesce(p_grupo::text, '');

  insert into public.boletas_activacion (periodo_id, evaluacion_id, alcance, grado, grupo_id, activada_por, documento)
  values (p_periodo, p_evaluacion, p_alcance, p_grado, p_grupo, p_por, p_documento)
  returning id into v_id;

  return v_id;
end;
$$;

comment on function public.activar_documento(text, uuid, uuid, text, text, uuid, bigint) is
  'PROMPT AD: activa un documento (boleta o registro_parciales) de un parcial para un alcance, cerrando la vigente del mismo documento y alcance en la misma transacción.';

revoke execute on function public.activar_documento(text, uuid, uuid, text, text, uuid, bigint)
  from public, anon, authenticated;
grant execute on function public.activar_documento(text, uuid, uuid, text, text, uuid, bigint)
  to service_role;

-- activar_boleta (PROMPT X) conserva su firma y su comportamiento: activa una
-- BOLETA. Ahora delega en activar_documento, para que no cierre un registro.
create or replace function public.activar_boleta(
  p_periodo    uuid,
  p_evaluacion uuid,
  p_alcance    text,
  p_grado      text,
  p_grupo      uuid,
  p_por        bigint
) returns uuid
language plpgsql
as $$
begin
  return public.activar_documento('boleta', p_periodo, p_evaluacion, p_alcance, p_grado, p_grupo, p_por);
end;
$$;

comment on function public.activar_boleta(uuid, uuid, text, text, uuid, bigint) is
  'PROMPT X (cuerpo de PROMPT AD): activa la BOLETA de un parcial para un alcance. Delega en activar_documento(''boleta'', …).';

notify pgrst, 'reload schema';
