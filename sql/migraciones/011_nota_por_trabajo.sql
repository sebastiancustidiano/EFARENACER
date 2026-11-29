-- 011_nota_por_trabajo.sql · Aula Virtual EFA Renacer · 29/11/2026
-- Una nota por cada trabajo; la nota "Trabajo" del cuatrimestre es el promedio de todas (decisión de Seba, 29/11).
--   · Tareas para la carpeta: si cuentan para la nota, el docente pone una nota de 1 a 10 al visarlas.
--     La nota queda en la devolución (historial: no se modifica ni se borra; si se revisa, vale la última visada).
--   · Prácticas (también las autoevaluaciones de repaso, si el docente decide que cuenten): vale el mejor intento.
--   · Trabajos cargados a mano: como antes.
--   · El alumno ve cada nota apenas se la ponen (mis_trabajos). La nota del cuatrimestre sigue apareciendo recién
--     cuando el docente la publica (mis_notas, sin cambios).

-- 1. Nota en la devolución
alter table public.devoluciones add column if not exists nota numeric(4,2)
  check (nota is null or (nota >= 1 and nota <= 10));

-- 2. Las tareas para la carpeta también pueden contar para la nota (siempre con cuatrimestre)
alter table public.actividades drop constraint if exists actividades_cuenta_nota_check;
alter table public.actividades add constraint actividades_cuenta_nota_check check (not cuenta_nota or periodo_id is not null);

-- 3. Visar con nota
drop function if exists public.devolver(bigint, text, text);
create or replace function public.devolver(p_entrega bigint, p_resultado text, p_comentario text default null, p_nota numeric default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_doc bigint := priv.mi_docente_id(); v_id bigint; v_cuenta boolean;
begin
  if v_doc is null or not priv.dicta_entrega(p_entrega) then raise exception 'Solo el docente de la materia puede corregir'; end if;
  if p_resultado not in ('visada','rehacer') then raise exception 'Resultado inválido'; end if;
  if not exists (select 1 from public.entregas where id = p_entrega and estado = 'entregada') then
    raise exception 'Solo se corrigen entregas que el alumno ya entregó';
  end if;
  select a.cuenta_nota into v_cuenta from public.entregas e join public.actividades a on a.id = e.actividad_id where e.id = p_entrega;
  if p_resultado = 'rehacer' and p_nota is not null then raise exception 'La nota se pone solo al visar'; end if;
  if p_nota is not null and (p_nota < 1 or p_nota > 10) then raise exception 'La nota va de 1 a 10'; end if;
  if p_resultado = 'visada' and v_cuenta and p_nota is null then raise exception 'Este trabajo cuenta para la nota: poné una nota de 1 a 10 para visarlo'; end if;
  if p_nota is not null and not v_cuenta then raise exception 'Este trabajo no cuenta para la nota'; end if;
  insert into public.devoluciones (entrega_id, docente_id, resultado, comentario, nota)
  values (p_entrega, v_doc, p_resultado, nullif(trim(coalesce(p_comentario, '')), ''), round(p_nota, 2)) returning id into v_id;
  update public.entregas set estado = p_resultado, actualizada_en = now() where id = p_entrega;
  return v_id;
end $$;
revoke all on function public.devolver(bigint, text, text, numeric) from public, anon;
grant execute on function public.devolver(bigint, text, text, numeric) to authenticated;

-- 4. Planilla: suma las tareas con nota al promedio de Trabajo. En "trabajos" va también el tipo.
--    Solo cuentan prácticas y tareas de clases abiertas (una clase vuelta a borrador deja de contar).
create or replace function priv.calcular_planilla(p_dictado bigint, p_periodo bigint)
 returns table(alumno_id bigint, legajo text, apellido text, nombre text, foto_ruta text, tareas_total integer, tareas_visadas integer,
   completitud_sugerida numeric, carpeta_completitud numeric, carpeta_prolijidad numeric, carpeta numeric, examen numeric,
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
    select i.alumno_id, ac.titulo, max(i.nota) as nota
    from public.intentos i join public.actividades ac on ac.id = i.actividad_id join public.clases c on c.id = ac.clase_id
    where c.dictado_id = p_dictado and ac.cuenta_nota and ac.periodo_id = p_periodo and priv.clase_abierta(c.estado, c.desbloquear_el)
    group by i.alumno_id, ac.id, ac.titulo
  ), tc as (
    select distinct on (e.actividad_id, e.alumno_id) e.alumno_id, ac.titulo, dv.nota
    from public.entregas e join public.actividades ac on ac.id = e.actividad_id join public.clases c on c.id = ac.clase_id
    join public.devoluciones dv on dv.entrega_id = e.id and dv.resultado = 'visada'
    where c.dictado_id = p_dictado and ac.tipo = 'tarea_carpeta' and ac.cuenta_nota and ac.periodo_id = p_periodo and e.estado = 'visada'
      and priv.clase_abierta(c.estado, c.desbloquear_el)
    order by e.actividad_id, e.alumno_id, dv.fecha desc, dv.id desc
  ), tr as (
    select x.alumno_id, round(avg(x.nota), 2) as trabajo, jsonb_agg(jsonb_build_object('titulo', x.titulo, 'nota', x.nota, 'tipo', x.tipo)) as trabajos
    from (select alumno_id, titulo, nota, 'trabajo' as tipo from nt where nota is not null
          union all select alumno_id, titulo, nota, 'practica' from pr
          union all select alumno_id, titulo, nota, 'tarea' from tc where nota is not null) x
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
$function$;

-- 5. El alumno ve cada nota de trabajo apenas existe (solo las suyas y de clases abiertas).
create or replace function public.mis_trabajos()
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
    select mis.materia, ac.id, ac.tipo, ac.titulo, ac.periodo_id, c.numero
    from mis join public.clases c on c.dictado_id = mis.dictado_id join public.actividades ac on ac.clase_id = c.id
    where ac.cuenta_nota and priv.clase_abierta(c.estado, c.desbloquear_el)
  ), notas as (
    (select a.materia, a.periodo_id, a.numero, a.titulo, 'practica'::text as tipo, max(i.nota) as nota, max(i.entregado_en) as fecha
     from acts a join public.intentos i on i.actividad_id = a.id and i.alumno_id = v_alumno
     where a.tipo = 'practica' group by a.materia, a.periodo_id, a.numero, a.titulo, a.id)
    union all
    (select distinct on (a.id) a.materia, a.periodo_id, a.numero, a.titulo, 'tarea'::text, dv.nota, dv.fecha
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
