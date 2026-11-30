-- ============================================================================
-- SEGUIMIENTO MÉDICO: ETIQUETAS EXTRA Y SUBIDA MASIVA POR EXCEL
-- Proyecto: mi-web-escolar (AulaNube / CETAC).  Ejecutar en: Supabase SQL Editor.
-- Fecha: 2026-11-30
--
-- ADITIVO: dos tablas nuevas y dos funciones nuevas. No toca columnas
-- existentes, no borra nada, no migra datos. Idempotente.
--
-- QUÉ RESUELVE
--   Administración escolar sube el seguimiento médico de muchos alumnos con un
--   Excel (Carga por Excel › Seguimiento médico). Cada columna es una
--   etiqueta. Las diez de siempre (tipo de sangre, alergias…) son columnas de
--   «ETIQUETAS PERSONALES» y siguen ahí. Una columna que no corresponde a
--   ninguna se da de alta como etiqueta NUEVA en `seguimiento_medico_etiquetas`
--   y su valor por alumno va a `seguimiento_medico_valores`.
--
-- DECISIONES
--   · NO SE AÑADEN COLUMNAS a «ETIQUETAS PERSONALES» por cada etiqueta nueva:
--     sería DDL en caliente desde la app. Una etiqueta nueva es una FILA.
--   · NO se usa `alumno_etiquetas`: son etiquetas genéricas del perfil (tope de
--     20, las ve el alumno en «Datos personales»). Mezclar ahí datos médicos
--     rompería la separación que hace `grupos-campos-personales.ts`.
--   · UN SOLO HISTORIAL. Los cambios de una etiqueta extra se registran en
--     `seguimiento_medico_historial` (crear-historial-seguimiento-medico.sql)
--     con `campo = 'extra:<clave>'` y el nombre de la etiqueta en `etiqueta`.
--     Una edición que toca columnas fijas y extras deja UNA sola fila.
--   · La escritura de las columnas fijas NO se reescribe aquí: se llama a
--     `guardar_campos_personales_alumno` con la lista de auditados vacía (no
--     deja historial por su cuenta) y el historial lo escribe esta función con
--     el antes/después de todo.
--   · `clave` es el nombre normalizado (mayúsculas, sin acentos, espacios
--     simples). La calcula TypeScript (`claveEtiquetaMedica`); aquí solo se
--     exige que sea única: es lo que impide dar de alta dos veces «Asma».
--   · Un valor vacío o solo espacios = sin dato: se BORRA la fila de valores.
--   · Serialización por alumno con `pg_advisory_xact_lock`: dos ediciones del
--     mismo alumno a la vez no pueden registrar un «antes» falso, tenga o no
--     ficha en ETIQUETAS PERSONALES.
--   · RLS activada y SIN políticas (ORDEN §5, C20): solo `service_role`, que es
--     el cliente del servidor. Las funciones solo las ejecuta `service_role`.
--
-- PRERREQUISITO: `crear-historial-seguimiento-medico.sql` aplicado (la función
-- `guardar_campos_personales_alumno` y la tabla del historial). Medido el
-- 2026-11-30 con scripts/diag-seguimiento-medico.mjs: SÍ y SÍ.
-- ============================================================================

-- ── 1. EL CATÁLOGO DE ETIQUETAS EXTRA ───────────────────────────────────────
create table if not exists public.seguimiento_medico_etiquetas (
  id                     bigint generated always as identity primary key,
  -- Como se escribió en el encabezado del Excel («Asma», «Usa inhalador»).
  nombre                 text not null
                         check (btrim(nombre) <> '' and char_length(nombre) <= 60),
  -- normalizarNombre(nombre): la identidad de la etiqueta.
  clave                  text not null
                         check (btrim(clave) <> '' and clave = upper(clave)),
  orden                  integer not null default 0 check (orden >= 0),
  creada_por_rol         text,
  creada_por_profesor_id bigint,
  creada_at              timestamptz not null default now(),
  constraint seguimiento_medico_etiquetas_clave_key unique (clave)
);

-- ── 2. EL VALOR DE CADA ETIQUETA EXTRA POR ALUMNO ──────────────────────────
-- Sin FK a "ALUMNOS" (mismo criterio que alumno_etiquetas e
-- inscripciones_alumno): la existencia del alumno la valida la función.
create table if not exists public.seguimiento_medico_valores (
  curp           text not null,
  etiqueta_id    bigint not null
                 references public.seguimiento_medico_etiquetas (id),
  valor          text not null
                 check (btrim(valor) <> '' and char_length(valor) <= 200),
  actualizado_at timestamptz not null default now(),
  constraint seguimiento_medico_valores_pkey primary key (curp, etiqueta_id)
);

create index if not exists ix_seguimiento_medico_valores_etiqueta
  on public.seguimiento_medico_valores (etiqueta_id);

-- ── 3. RLS: sin políticas; solo service_role ───────────────────────────────
alter table public.seguimiento_medico_etiquetas enable row level security;
alter table public.seguimiento_medico_valores   enable row level security;
revoke all on public.seguimiento_medico_etiquetas from anon, authenticated;
revoke all on public.seguimiento_medico_valores   from anon, authenticated;

-- ── 4. GUARDAR EL SEGUIMIENTO MÉDICO DE UN ALUMNO ──────────────────────────
-- p_patch:            claves de los 14 campos personales (patchCamposPersonales);
--                     null = vaciar. '{}' = no tocar ETIQUETAS PERSONALES.
-- p_campos_auditados: las claves del patch que son del seguimiento médico
--                     (camposMedicosDelPatch). Las decide TypeScript.
-- p_extras:           { "<clave>": "valor" | null }. La etiqueta debe existir.
create or replace function public.guardar_seguimiento_medico_alumno(
  p_curp               text,
  p_patch              jsonb,
  p_campos_auditados   text[],
  p_extras             jsonb,
  p_editor_rol         text,
  p_editor_profesor_id bigint,
  p_editor_tutor_id    uuid,
  p_editor_nombre      text
)
returns jsonb
language plpgsql
as $$
declare
  v_curp     text := upper(btrim(coalesce(p_curp, '')));
  v_patch    jsonb := coalesce(p_patch, '{}'::jsonb);
  v_extras   jsonb := coalesce(p_extras, '{}'::jsonb);
  v_antes    jsonb;
  v_despues  jsonb;
  v_campo    text;
  v_clave    text;
  v_valor    jsonb;
  v_etq      public.seguimiento_medico_etiquetas;
  v_a        text;
  v_d        text;
  v_campos   text[] := '{}';
  v_cambios  jsonb := '[]'::jsonb;
  v_hist_id  bigint;
begin
  if v_curp = '' then
    raise exception 'guardar_seguimiento_medico_alumno: falta la CURP del alumno';
  end if;
  if jsonb_typeof(v_patch) is distinct from 'object'
     or jsonb_typeof(v_extras) is distinct from 'object' then
    raise exception 'guardar_seguimiento_medico_alumno: p_patch y p_extras deben ser objetos';
  end if;
  if not exists (select 1 from public."ALUMNOS" where "CURP" = v_curp) then
    raise exception 'guardar_seguimiento_medico_alumno: el alumno % no existe', v_curp;
  end if;

  perform pg_advisory_xact_lock(hashtext('seguimiento_medico:' || v_curp));

  -- Columnas fijas: antes → escribir (sin historial propio) → después.
  if v_patch <> '{}'::jsonb then
    select to_jsonb(e) into v_antes
      from public."ETIQUETAS PERSONALES" e where e."CURP" = v_curp;
    perform public.guardar_campos_personales_alumno(
      v_curp, v_patch, '{}'::text[],
      p_editor_rol, p_editor_profesor_id, p_editor_tutor_id, p_editor_nombre);
    select to_jsonb(e) into v_despues
      from public."ETIQUETAS PERSONALES" e where e."CURP" = v_curp;

    foreach v_campo in array coalesce(p_campos_auditados, '{}'::text[]) loop
      v_a := nullif(btrim(coalesce(v_antes, '{}'::jsonb) ->> v_campo), '');
      v_d := nullif(btrim(v_despues ->> v_campo), '');
      if v_a is distinct from v_d then
        v_campos  := array_append(v_campos, v_campo);
        v_cambios := v_cambios || jsonb_build_array(
          jsonb_build_object('campo', v_campo, 'antes', v_a, 'despues', v_d));
      end if;
    end loop;
  end if;

  -- Etiquetas extra.
  for v_clave, v_valor in select key, value from jsonb_each(v_extras) loop
    select * into v_etq
      from public.seguimiento_medico_etiquetas where clave = v_clave;
    if not found then
      raise exception 'guardar_seguimiento_medico_alumno: la etiqueta % no existe', v_clave;
    end if;

    select nullif(btrim(valor), '') into v_a
      from public.seguimiento_medico_valores
     where curp = v_curp and etiqueta_id = v_etq.id;
    if not found then v_a := null; end if;

    v_d := case when jsonb_typeof(v_valor) = 'string'
                then nullif(btrim(v_valor #>> '{}'), '') end;

    if v_a is distinct from v_d then
      if v_d is null then
        delete from public.seguimiento_medico_valores
         where curp = v_curp and etiqueta_id = v_etq.id;
      else
        insert into public.seguimiento_medico_valores (curp, etiqueta_id, valor)
        values (v_curp, v_etq.id, v_d)
        on conflict on constraint seguimiento_medico_valores_pkey
        do update set valor = excluded.valor, actualizado_at = now();
      end if;
      v_campos  := array_append(v_campos, 'extra:' || v_etq.clave);
      v_cambios := v_cambios || jsonb_build_array(jsonb_build_object(
        'campo', 'extra:' || v_etq.clave, 'etiqueta', v_etq.nombre,
        'antes', v_a, 'despues', v_d));
    end if;
  end loop;

  if cardinality(v_campos) > 0 then
    insert into public.seguimiento_medico_historial
      (curp, editor_rol, editor_profesor_id, editor_tutor_id, editor_nombre, campos, cambios)
    values
      (v_curp, p_editor_rol, p_editor_profesor_id, p_editor_tutor_id,
       nullif(btrim(coalesce(p_editor_nombre, '')), ''), v_campos, v_cambios)
    returning id into v_hist_id;
  end if;

  return jsonb_build_object('historial_id', v_hist_id, 'campos', to_jsonb(v_campos));
end;
$$;

-- ── 5. LA SUBIDA MASIVA: UN LOTE, UNA TRANSACCIÓN ──────────────────────────
-- p_etiquetas_nuevas: [{ "clave": "ASMA", "nombre": "Asma" }, …] — se crean si
--                     no existen (otra subida pudo crearlas antes).
-- p_filas:            [{ "curp", "patch": {…}, "campos_auditados": [...],
--                        "extras": {…} }, …]
-- Si un alumno falla, el lote entero se deshace: o se aplica todo o nada.
create or replace function public.importar_seguimiento_medico(
  p_etiquetas_nuevas   jsonb,
  p_filas              jsonb,
  p_editor_rol         text,
  p_editor_profesor_id bigint,
  p_editor_nombre      text
)
returns jsonb
language plpgsql
as $$
declare
  v_etq       jsonb;
  v_fila      jsonb;
  v_orden     integer;
  v_creadas   integer := 0;
  v_n         integer;
  v_alumnos   integer := 0;
  v_ediciones integer := 0;
  v_res       jsonb;
  v_auditados text[];
begin
  if jsonb_typeof(coalesce(p_etiquetas_nuevas, '[]'::jsonb)) is distinct from 'array'
     or jsonb_typeof(coalesce(p_filas, '[]'::jsonb)) is distinct from 'array' then
    raise exception 'importar_seguimiento_medico: p_etiquetas_nuevas y p_filas deben ser arreglos';
  end if;
  if p_editor_rol is distinct from 'administracion' and p_editor_rol is distinct from 'directivo' then
    raise exception 'importar_seguimiento_medico: rol de editor no válido: %', p_editor_rol;
  end if;

  -- Alta de etiquetas nuevas, al final del orden.
  for v_etq in select value from jsonb_array_elements(coalesce(p_etiquetas_nuevas, '[]'::jsonb)) loop
    select coalesce(max(orden) + 1, 0) into v_orden from public.seguimiento_medico_etiquetas;
    insert into public.seguimiento_medico_etiquetas
      (nombre, clave, orden, creada_por_rol, creada_por_profesor_id)
    values
      (btrim(v_etq ->> 'nombre'), v_etq ->> 'clave', v_orden, p_editor_rol, p_editor_profesor_id)
    on conflict on constraint seguimiento_medico_etiquetas_clave_key do nothing;
    get diagnostics v_n = row_count;
    v_creadas := v_creadas + v_n;
  end loop;

  for v_fila in select value from jsonb_array_elements(coalesce(p_filas, '[]'::jsonb)) loop
    select coalesce(array_agg(x), '{}') into v_auditados
      from jsonb_array_elements_text(coalesce(v_fila -> 'campos_auditados', '[]'::jsonb)) as x;
    v_res := public.guardar_seguimiento_medico_alumno(
      v_fila ->> 'curp',
      coalesce(v_fila -> 'patch', '{}'::jsonb),
      v_auditados,
      coalesce(v_fila -> 'extras', '{}'::jsonb),
      p_editor_rol, p_editor_profesor_id, null, p_editor_nombre);
    v_alumnos := v_alumnos + 1;
    if v_res ->> 'historial_id' is not null then
      v_ediciones := v_ediciones + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'etiquetas_creadas', v_creadas,
    'alumnos', v_alumnos,
    'alumnos_con_cambios', v_ediciones);
end;
$$;

revoke execute on function public.guardar_seguimiento_medico_alumno(text, jsonb, text[], jsonb, text, bigint, uuid, text) from public, anon, authenticated;
grant  execute on function public.guardar_seguimiento_medico_alumno(text, jsonb, text[], jsonb, text, bigint, uuid, text) to service_role;
revoke execute on function public.importar_seguimiento_medico(jsonb, jsonb, text, bigint, text) from public, anon, authenticated;
grant  execute on function public.importar_seguimiento_medico(jsonb, jsonb, text, bigint, text) to service_role;

-- ── Verificación (solo lectura) ────────────────────────────────────────────
-- select count(*) from public.seguimiento_medico_etiquetas;   -- 0 recién creada
-- select count(*) from public.seguimiento_medico_valores;     -- 0 recién creada
-- select proname from pg_proc where proname in
--   ('guardar_seguimiento_medico_alumno', 'importar_seguimiento_medico');
-- select tablename, rowsecurity from pg_tables where tablename like 'seguimiento_medico_%';
-- select count(*) from pg_policies where tablename in
--   ('seguimiento_medico_etiquetas', 'seguimiento_medico_valores');   -- 0
-- O desde el repo: node scripts/diag-seguimiento-medico.mjs
--
-- ── Reversión (si hiciera falta) ───────────────────────────────────────────
-- Borra las etiquetas extra y sus valores: hacerlo solo si se abandona la función.
-- El historial que ya registró cambios «extra:…» se queda (solo se añade).
-- drop function if exists public.importar_seguimiento_medico(jsonb, jsonb, text, bigint, text);
-- drop function if exists public.guardar_seguimiento_medico_alumno(text, jsonb, text[], jsonb, text, bigint, uuid, text);
-- drop table if exists public.seguimiento_medico_valores;
-- drop table if exists public.seguimiento_medico_etiquetas;
-- ============================================================================
