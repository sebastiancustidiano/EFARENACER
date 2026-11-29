-- 012_carpeta_automatica.sql · Aula Virtual EFA Renacer · 29/11/2026
-- Decisión de Seba (29/11, noche):
--   · CARPETA = promedio automático de las notas puestas al visar las tareas para la carpeta (las que llevan nota).
--     El docente puede cargar una nota de carpeta A MANO (1 a 10) que reemplaza a la automática
--     (alumno sin fotos, sin conectividad, etc.). Las estrellas de 007 dejan de usarse (las columnas quedan por historial).
--   · TRABAJO = promedio de prácticas (mejor intento; incluye autoevaluaciones) y trabajos cargados a mano.
--     Las tareas para la carpeta ya NO suman en Trabajo (cada nota cuenta una sola vez).
--   · mis_trabajos devuelve también la categoría (autoevaluación / práctica / carpeta / trabajo) para el resumen
--     desplegable del alumno. Autoevaluación = práctica con intentos ilimitados.

-- 1. Nota de carpeta a mano
alter table public.notas_periodo add column if not exists carpeta_manual numeric(4,2)
  check (carpeta_manual is null or (carpeta_manual >= 1 and carpeta_manual <= 10));

-- 2. Guardar notas del cuatrimestre: carpeta a mano (opcional) + examen + observación
drop function if exists public.guardar_nota_periodo(bigint, bigint, bigint, numeric, numeric, numeric, text);
create or replace function public.guardar_nota_periodo(p_dictado bigint, p_periodo bigint, p_alumno bigint,
  p_carpeta numeric, p_examen numeric, p_observacion text default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_doc bigint := priv.docente_del_dictado(p_dictado); v_id bigint;
begin
  perform priv.alumno_del_dictado(p_dictado, p_alumno);
  if p_carpeta is not null and (p_carpeta < 1 or p_carpeta > 10) then raise exception 'Carpeta: la nota va de 1 a 10'; end if;
  if p_examen is not null and (p_examen < 1 or p_examen > 10) then raise exception 'Examen: la nota va de 1 a 10'; end if;
  if not exists (select 1 from public.periodos p join public.cursos c on c.ciclo_id = p.ciclo_id join public.dictados d on d.curso_id = c.id
                 where p.id = p_periodo and d.id = p_dictado) then raise exception 'Cuatrimestre inválido'; end if;
  insert into public.notas_periodo (dictado_id, periodo_id, alumno_id, carpeta_manual, examen, observacion, docente_id)
  values (p_dictado, p_periodo, p_alumno, round(p_carpeta, 2), p_examen, nullif(trim(coalesce(p_observacion, '')), ''), v_doc)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.guardar_nota_periodo(bigint, bigint, bigint, numeric, numeric, text) from public, anon;
grant execute on function public.guardar_nota_periodo(bigint, bigint, bigint, numeric, numeric, text) to authenticated;

-- 3. Planilla con carpeta automática / a mano (cambia el tipo de resultado: se recrean planilla y calcular_planilla)
drop function if exists public.planilla(bigint, bigint);
drop function if exists priv.calcular_planilla(bigint, bigint);
create function priv.calcular_planilla(p_dictado bigint, p_periodo bigint)
 returns table(alumno_id bigint, legajo text, apellido text, nombre text, foto_ruta text, tareas_total integer, tareas_visadas integer,
   tareas_con_nota integer, carpeta_auto numeric, carpeta_manual numeric, carpeta numeric, examen numeric,
   trabajo numeric, trabajos jsonb, nota numeric, promedio integer, observacion text)
 language sql stable security definer set search_path = '' as $function$
  with al as (
    select a.id, a.legajo, p.apellido, p.nombre, p.foto_ruta
    from public.dictados d
    join public.inscripciones i on i.curso_id = d.curso_id and i.estado = 'regular'
    join public.alumnos a on a.id = i.alumno_id and a.activo
    join public.perfiles p on p.user_id = a.user_id
    where d.id = p_dictado
  ), tareas as (
    select ac.id from public.actividades ac join public.clases c on c.id = ac.clase_id
    where c.dictado_id = p_dictado and priv.clase_abierta(c.estado, c.desbloquear_el) and ac.tipo = 'tarea_carpeta'
      and priv.periodo_de_actividad(ac.id) = p_periodo
  ), np as (
    select distinct on (n.alumno_id) n.* from public.notas_periodo n
    where n.dictado_id = p_dictado and n.periodo_id = p_periodo order by n.alumno_id, n.fecha desc, n.id desc
  ), nt as (
    select distinct on (n.trabajo_id, n.alumno_id) n.alumno_id, t.titulo, n.nota
    from public.notas_trabajo n join public.trabajos_calificables t on t.id = n.trabajo_id
    where t.dictado_id = p_dictado and t.periodo_id = p_periodo and t.eliminado_en is null order by n.trabajo_id, n.alumno_id, n.fecha desc, n.id desc
  ), pr as (
    select i.alumno_id, ac.titulo, max(i.nota) as nota, case when ac.intentos_max is null then 'autoevaluacion' else 'practica' end as tipo
    from public.intentos i join public.actividades ac on ac.id = i.actividad_id join public.clases c on c.id = ac.clase_id
    where c.dictado_id = p_dictado and ac.cuenta_nota and ac.periodo_id = p_periodo and priv.clase_abierta(c.estado, c.desbloquear_el)
    group by i.alumno_id, ac.id, ac.titulo, ac.intentos_max
  ), tc as (
    select distinct on (e.actividad_id, e.alumno_id) e.alumno_id, ac.titulo, dv.nota
    from public.entregas e join public.actividades ac on ac.id = e.actividad_id join public.clases c on c.id = ac.clase_id
    join public.devoluciones dv on dv.entrega_id = e.id and dv.resultado = 'visada'
    where c.dictado_id = p_dictado and ac.tipo = 'tarea_carpeta' and ac.cuenta_nota and ac.periodo_id = p_periodo and e.estado = 'visada'
      and priv.clase_abierta(c.estado, c.desbloquear_el)
    order by e.actividad_id, e.alumno_id, dv.fecha desc, dv.id desc
  ), ca as (
    select alumno_id, round(avg(nota), 2) as carpeta_auto, count(*)::int as n from tc where nota is not null group by alumno_id
  ), tr as (
    select x.alumno_id, round(avg(x.nota) filter (where x.tipo <> 'carpeta'), 2) as trabajo,
           jsonb_agg(jsonb_build_object('titulo', x.titulo, 'nota', x.nota, 'tipo', x.tipo)) as trabajos
    from (select alumno_id, titulo, nota, 'trabajo'::text as tipo from nt where nota is not null
          union all select alumno_id, titulo, nota, tipo from pr
          union all select alumno_id, titulo, nota, 'carpeta' from tc where nota is not null) x
    group by x.alumno_id
  ), base as (
    select al.*,
      (select count(*)::int from tareas) as tareas_total,
      (select count(*)::int from public.entregas e where e.alumno_id = al.id and e.estado = 'visada' and e.actividad_id in (select id from tareas)) as tareas_visadas,
      coalesce(ca.n, 0) as tareas_con_nota, ca.carpeta_auto, np.carpeta_manual, np.examen, np.observacion, tr.trabajo, tr.trabajos
    from al left join np on np.alumno_id = al.id left join tr on tr.alumno_id = al.id left join ca on ca.alumno_id = al.id
  ), calc as (
    select b.*, coalesce(b.carpeta_manual, b.carpeta_auto) as carpeta from base b
  ), fin as (
    select c.*, case when c.carpeta is not null and c.examen is not null and c.trabajo is not null
                     then round((c.carpeta + c.examen + c.trabajo) / 3, 2) end as nota
    from calc c
  )
  select f.id, f.legajo, f.apellido, f.nombre, f.foto_ruta, f.tareas_total, f.tareas_visadas, f.tareas_con_nota,
         f.carpeta_auto, f.carpeta_manual, f.carpeta, f.examen, f.trabajo, coalesce(f.trabajos, '[]'::jsonb),
         f.nota, floor(f.nota + 0.5)::int, f.observacion
  from fin f order by f.apellido, f.nombre;
$function$;
revoke all on function priv.calcular_planilla(bigint, bigint) from public, anon, authenticated;

create function public.planilla(p_dictado bigint, p_periodo bigint)
 returns table(alumno_id bigint, legajo text, apellido text, nombre text, foto_ruta text, tareas_total integer, tareas_visadas integer,
   tareas_con_nota integer, carpeta_auto numeric, carpeta_manual numeric, carpeta numeric, examen numeric,
   trabajo numeric, trabajos jsonb, nota numeric, promedio integer, observacion text)
 language plpgsql stable security definer set search_path = '' as $$
begin
  perform priv.docente_del_dictado(p_dictado);
  return query select * from priv.calcular_planilla(p_dictado, p_periodo);
end $$;
revoke all on function public.planilla(bigint, bigint) from public, anon;
grant execute on function public.planilla(bigint, bigint) to authenticated;

-- 4. mis_trabajos con categoría y orden por clase
drop function if exists public.mis_trabajos();
create function public.mis_trabajos()
returns table(materia text, periodo_id bigint, periodo text, periodo_orden smallint, clase_numero integer,
              titulo text, tipo text, nota numeric, fecha timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare v_alumno bigint := priv.mi_alumno_id();
begin
  if v_alumno is null then return; end if;
  return query
  with mis as (
    select d.id as dictado_id, m.nombre as materia
    from public.inscripciones i join public.dictados d on d.curso_id = i.curso_id join public.materias m on m.id = d.materia_id
    where i.alumno_id = v_alumno and i.estado = 'regular'
  ), acts as (
    select mis.materia, ac.id, ac.tipo, ac.titulo, ac.periodo_id, ac.intentos_max, c.numero
    from mis join public.clases c on c.dictado_id = mis.dictado_id join public.actividades ac on ac.clase_id = c.id
    where ac.cuenta_nota and priv.clase_abierta(c.estado, c.desbloquear_el)
  ), notas as (
    (select a.materia, a.periodo_id, a.numero, a.titulo,
            case when a.intentos_max is null then 'autoevaluacion' else 'practica' end::text as tipo,
            max(i.nota) as nota, max(i.entregado_en) as fecha
     from acts a join public.intentos i on i.actividad_id = a.id and i.alumno_id = v_alumno
     where a.tipo = 'practica' group by a.materia, a.periodo_id, a.numero, a.titulo, a.id, a.intentos_max)
    union all
    (select distinct on (a.id) a.materia, a.periodo_id, a.numero, a.titulo, 'carpeta'::text, dv.nota, dv.fecha
     from acts a join public.entregas e on e.actividad_id = a.id and e.alumno_id = v_alumno and e.estado = 'visada'
     join public.devoluciones dv on dv.entrega_id = e.id and dv.resultado = 'visada' and dv.nota is not null
     where a.tipo = 'tarea_carpeta' order by a.id, dv.fecha desc, dv.id desc)
    union all
    (select mis.materia, t.periodo_id, null::int, t.titulo, 'trabajo'::text, n.nota, n.fecha
     from mis join public.trabajos_calificables t on t.dictado_id = mis.dictado_id and t.eliminado_en is null
     join lateral (select x.nota, x.fecha from public.notas_trabajo x where x.trabajo_id = t.id and x.alumno_id = v_alumno
                   order by x.fecha desc, x.id desc limit 1) n on n.nota is not null)
  )
  select n.materia, n.periodo_id, p.nombre, p.orden, n.numero, n.titulo, n.tipo, n.nota, n.fecha
  from notas n join public.periodos p on p.id = n.periodo_id
  order by p.orden, n.numero nulls last, n.fecha;
end $$;
revoke all on function public.mis_trabajos() from public, anon;
grant execute on function public.mis_trabajos() to authenticated;
