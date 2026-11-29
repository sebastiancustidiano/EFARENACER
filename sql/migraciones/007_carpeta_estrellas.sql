-- 007_carpeta_estrellas.sql · Aula Virtual EFA Renacer · 29/11/2026
-- Carpeta con estrellas (decisión de Seba, 29/11):
--   Completitud: 1 a 5 estrellas · Prolijidad: 1 a 5 estrellas · Carpeta = suma (2 a 10).
--   La Carpeta sigue promediando con Examen y Trabajo.
-- Completitud sugerida = 5 × tareas visadas / tareas del cuatrimestre, redondeada, mínimo 1.

alter table public.notas_periodo drop constraint notas_periodo_carpeta_completitud_check;
alter table public.notas_periodo drop constraint notas_periodo_carpeta_prolijidad_check;
alter table public.notas_periodo add constraint notas_periodo_carpeta_completitud_check
  check (carpeta_completitud between 1 and 5 and carpeta_completitud = trunc(carpeta_completitud));
alter table public.notas_periodo add constraint notas_periodo_carpeta_prolijidad_check
  check (carpeta_prolijidad between 1 and 5 and carpeta_prolijidad = trunc(carpeta_prolijidad));

create or replace function public.guardar_nota_periodo(p_dictado bigint, p_periodo bigint, p_alumno bigint,
  p_completitud numeric, p_prolijidad numeric, p_examen numeric, p_observacion text default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_doc bigint := priv.docente_del_dictado(p_dictado); v_id bigint;
begin
  perform priv.alumno_del_dictado(p_dictado, p_alumno);
  if p_completitud is not null and (p_completitud not between 1 and 5 or p_completitud <> trunc(p_completitud)) then
    raise exception 'Completitud: de 1 a 5 estrellas'; end if;
  if p_prolijidad is not null and (p_prolijidad not between 1 and 5 or p_prolijidad <> trunc(p_prolijidad)) then
    raise exception 'Prolijidad: de 1 a 5 estrellas'; end if;
  if not exists (select 1 from public.periodos p join public.cursos c on c.ciclo_id = p.ciclo_id join public.dictados d on d.curso_id = c.id
                 where p.id = p_periodo and d.id = p_dictado) then raise exception 'Cuatrimestre inválido'; end if;
  insert into public.notas_periodo (dictado_id, periodo_id, alumno_id, carpeta_completitud, carpeta_prolijidad, examen, observacion, docente_id)
  values (p_dictado, p_periodo, p_alumno, p_completitud, p_prolijidad, p_examen, nullif(trim(coalesce(p_observacion, '')), ''), v_doc)
  returning id into v_id;
  return v_id;
end $$;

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
      case when b.tareas_total > 0 then greatest(1, round(5.0 * b.tareas_visadas / b.tareas_total)) end as completitud_sugerida,
      case when b.carpeta_completitud is not null and b.carpeta_prolijidad is not null
           then b.carpeta_completitud + b.carpeta_prolijidad end as carpeta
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

revoke all on function priv.calcular_planilla(bigint, bigint) from public, anon, authenticated;
