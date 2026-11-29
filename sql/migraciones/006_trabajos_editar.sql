-- 006_trabajos_editar.sql · Aula Virtual EFA Renacer · 29/11/2026
-- Renombrar y eliminar trabajos de la pestaña Notas.
-- Eliminar = baja lógica: el trabajo sale de la planilla y del promedio de Trabajo;
-- sus notas quedan en el historial (las notas nunca se borran).

alter table public.trabajos_calificables add column eliminado_en timestamptz;
alter table public.trabajos_calificables drop constraint trabajos_calificables_dictado_id_periodo_id_titulo_key;
create unique index trabajos_calificables_titulo_vigente
  on public.trabajos_calificables (dictado_id, periodo_id, lower(titulo)) where eliminado_en is null;

create or replace function public.renombrar_trabajo(p_trabajo bigint, p_titulo text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_dictado bigint;
begin
  select dictado_id into v_dictado from public.trabajos_calificables where id = p_trabajo and eliminado_en is null;
  if v_dictado is null then raise exception 'Trabajo no encontrado'; end if;
  perform priv.docente_del_dictado(v_dictado);
  if length(trim(coalesce(p_titulo, ''))) = 0 then raise exception 'Escribí un nombre para el trabajo'; end if;
  update public.trabajos_calificables set titulo = trim(p_titulo) where id = p_trabajo;
exception when unique_violation then raise exception 'Ya hay un trabajo con ese nombre en este cuatrimestre';
end $$;

create or replace function public.eliminar_trabajo(p_trabajo bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v_dictado bigint;
begin
  select dictado_id into v_dictado from public.trabajos_calificables where id = p_trabajo and eliminado_en is null;
  if v_dictado is null then raise exception 'Trabajo no encontrado'; end if;
  perform priv.docente_del_dictado(v_dictado);
  update public.trabajos_calificables set eliminado_en = now() where id = p_trabajo;
end $$;

-- crear_trabajo: mensaje claro si el nombre ya existe
create or replace function public.crear_trabajo(p_dictado bigint, p_periodo bigint, p_titulo text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  perform priv.docente_del_dictado(p_dictado);
  insert into public.trabajos_calificables (dictado_id, periodo_id, titulo) values (p_dictado, p_periodo, trim(p_titulo)) returning id into v_id;
  return v_id;
exception when unique_violation then raise exception 'Ya hay un trabajo con ese nombre en este cuatrimestre';
end $$;

-- Planilla: ignora los trabajos eliminados
create or replace function priv.calcular_planilla(p_dictado bigint, p_periodo bigint)
returns table (alumno_id bigint, legajo text, apellido text, nombre text, foto_ruta text,
  tareas_total int, tareas_visadas int, completitud_sugerida numeric, carpeta_completitud numeric, carpeta_prolijidad numeric,
  carpeta numeric, examen numeric, trabajo numeric, trabajos jsonb, nota numeric, promedio int, observacion text)
language sql stable security definer set search_path = '' as $$
  with al as (
    select a.id, a.legajo, p.apellido, p.nombre, p.foto_ruta
    from public.dictados d
    join public.inscripciones i on i.curso_id = d.curso_id and i.estado = 'regular'
    join public.alumnos a on a.id = i.alumno_id and a.activo
    join public.perfiles p on p.user_id = a.user_id
    where d.id = p_dictado
  ), tareas as (
    select ac.id from public.actividades ac join public.clases c on c.id = ac.clase_id
    where c.dictado_id = p_dictado and c.estado = 'publicada' and ac.tipo = 'tarea_carpeta'
      and priv.periodo_de_actividad(ac.id) = p_periodo
  ), np as (
    select distinct on (n.alumno_id) n.* from public.notas_periodo n
    where n.dictado_id = p_dictado and n.periodo_id = p_periodo order by n.alumno_id, n.fecha desc, n.id desc
  ), nt as (
    select distinct on (n.trabajo_id, n.alumno_id) n.alumno_id, t.titulo, n.nota
    from public.notas_trabajo n join public.trabajos_calificables t on t.id = n.trabajo_id
    where t.dictado_id = p_dictado and t.periodo_id = p_periodo and t.eliminado_en is null order by n.trabajo_id, n.alumno_id, n.fecha desc, n.id desc
  ), pr as (
    select i.alumno_id, ac.titulo, max(i.nota) as nota
    from public.intentos i join public.actividades ac on ac.id = i.actividad_id join public.clases c on c.id = ac.clase_id
    where c.dictado_id = p_dictado and ac.cuenta_nota and ac.periodo_id = p_periodo group by i.alumno_id, ac.id, ac.titulo
  ), tr as (
    select x.alumno_id, round(avg(x.nota), 2) as trabajo, jsonb_agg(jsonb_build_object('titulo', x.titulo, 'nota', x.nota)) as trabajos
    from (select alumno_id, titulo, nota from nt where nota is not null union all select alumno_id, titulo, nota from pr) x
    group by x.alumno_id
  ), base as (
    select al.*,
      (select count(*)::int from tareas) as tareas_total,
      (select count(*)::int from public.entregas e where e.alumno_id = al.id and e.estado = 'visada' and e.actividad_id in (select id from tareas)) as tareas_visadas,
      np.carpeta_completitud, np.carpeta_prolijidad, np.examen, np.observacion, tr.trabajo, tr.trabajos
    from al left join np on np.alumno_id = al.id left join tr on tr.alumno_id = al.id
  ), calc as (
    select b.*,
      case when b.tareas_total > 0 then round(6.0 * b.tareas_visadas / b.tareas_total, 1) end as completitud_sugerida,
      case when b.carpeta_completitud is not null and b.carpeta_prolijidad is not null
           then greatest(1, b.carpeta_completitud + b.carpeta_prolijidad) end as carpeta
    from base b
  ), fin as (
    select c.*, case when c.carpeta is not null and c.examen is not null and c.trabajo is not null
                     then round((c.carpeta + c.examen + c.trabajo) / 3, 2) end as nota
    from calc c
  )
  select f.id, f.legajo, f.apellido, f.nombre, f.foto_ruta, f.tareas_total, f.tareas_visadas, f.completitud_sugerida,
         f.carpeta_completitud, f.carpeta_prolijidad, f.carpeta, f.examen, f.trabajo, coalesce(f.trabajos, '[]'::jsonb),
         f.nota, floor(f.nota + 0.5)::int, f.observacion
  from fin f order by f.apellido, f.nombre;
$$;

-- guardar nota en un trabajo eliminado: no
create or replace function public.guardar_nota_trabajo(p_trabajo bigint, p_alumno bigint, p_nota numeric) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_dictado bigint; v_doc bigint; v_id bigint;
begin
  select dictado_id into v_dictado from public.trabajos_calificables where id = p_trabajo and eliminado_en is null;
  if v_dictado is null then raise exception 'Trabajo no encontrado'; end if;
  v_doc := priv.docente_del_dictado(v_dictado);
  perform priv.alumno_del_dictado(v_dictado, p_alumno);
  insert into public.notas_trabajo (trabajo_id, alumno_id, nota, docente_id) values (p_trabajo, p_alumno, p_nota, v_doc) returning id into v_id;
  return v_id;
end $$;

revoke all on function public.renombrar_trabajo(bigint, text), public.eliminar_trabajo(bigint) from public, anon;
grant execute on function public.renombrar_trabajo(bigint, text), public.eliminar_trabajo(bigint) to authenticated;
revoke all on function priv.calcular_planilla(bigint, bigint) from public, anon, authenticated;
