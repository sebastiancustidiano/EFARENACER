-- 008_encuentros.sql · Aula Virtual EFA Renacer · 29/11/2026
-- Calendario de encuentros y desbloqueo programado de clases.
-- Modelo de alternancia: en cada encuentro (lunes y martes, o solo martes) el profe ve a los 4 cursos;
-- entre encuentros, los alumnos están en estadía y usan el aula desde sus casas.
--   · encuentros: fechas del ciclo, comunes a todos los cursos (las carga el admin).
--   · clases.estado 'programada' + desbloquear_el: la clase se abre sola a esa hora, sin tareas programadas
--     del servidor: la visibilidad se calcula en cada consulta.

create table public.encuentros (
  id       bigint generated always as identity primary key,
  ciclo_id bigint not null references public.ciclos_lectivos(id) on delete restrict,
  fecha    date   not null,
  unique (ciclo_id, fecha)
);

alter table public.clases add column desbloquear_el timestamptz;
alter table public.clases drop constraint clases_estado_check;
alter table public.clases add constraint clases_estado_check check (estado in ('borrador','programada','publicada'));
alter table public.clases add constraint clases_programada_check check (estado <> 'programada' or desbloquear_el is not null);

-- ¿La clase está abierta para los alumnos?
create or replace function priv.clase_abierta(p_estado text, p_desbloquear timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select p_estado = 'publicada' or (p_estado = 'programada' and p_desbloquear <= now());
$$;

create or replace function priv.clase_visible_alumno(c_id bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.clases c join public.dictados d on d.id = c.dictado_id
    where c.id = c_id and priv.clase_abierta(c.estado, c.desbloquear_el)
      and d.curso_id in (select priv.mis_cursos_alumno()));
$$;

-- publicada_en: al publicar, ahora; al programar, la hora de desbloqueo.
create or replace function priv.clase_publicada() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.estado = 'publicada' and (tg_op = 'INSERT' or old.estado is distinct from 'publicada') then
    new.publicada_en := now(); new.desbloquear_el := null;
  elsif new.estado = 'programada' then
    new.publicada_en := new.desbloquear_el;
  elsif new.estado = 'borrador' then
    new.publicada_en := null; new.desbloquear_el := null;
  end if;
  return new;
end $$;

-- Admin: alta y baja de encuentros. El ciclo se deduce de la fecha.
create or replace function public.agregar_encuentro(p_fecha date) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_ciclo bigint; v_id bigint;
begin
  if not priv.es_admin() then raise exception 'Solo el administrador carga el calendario'; end if;
  select id into v_ciclo from public.ciclos_lectivos where p_fecha between fecha_inicio and fecha_fin order by fecha_inicio limit 1;
  if v_ciclo is null then raise exception 'Esa fecha no está dentro de ningún ciclo lectivo'; end if;
  insert into public.encuentros (ciclo_id, fecha) values (v_ciclo, p_fecha) returning id into v_id;
  return v_id;
exception when unique_violation then raise exception 'Ese encuentro ya está cargado';
end $$;

create or replace function public.quitar_encuentro(p_encuentro bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v_fecha date; v_n int;
begin
  if not priv.es_admin() then raise exception 'Solo el administrador carga el calendario'; end if;
  select fecha into v_fecha from public.encuentros where id = p_encuentro;
  select count(*) into v_n from public.clases
   where estado = 'programada' and desbloquear_el > now()
     and desbloquear_el = (v_fecha + time '06:00') at time zone 'America/Argentina/Buenos_Aires';
  if v_n > 0 then
    raise exception 'Hay % clase(s) programada(s) para ese encuentro: cambiá la fecha del encuentro en vez de quitarlo', v_n;
  end if;
  delete from public.encuentros where id = p_encuentro;
end $$;

-- Admin: corrige la fecha de un encuentro. Arrastra lo que todavía no pasó:
--   · clases programadas para ese encuentro (se abren el día nuevo a las 6:00)
--   · tareas que vencían ese día a las 6:00 (vencen el día nuevo a las 6:00)
-- Devuelve cuántas clases se movieron.
create or replace function public.mover_encuentro(p_encuentro bigint, p_fecha date) returns int
language plpgsql security definer set search_path = '' as $$
declare v_vieja date; v_ciclo bigint; v_desde timestamptz; v_hasta timestamptz; v_n int;
begin
  if not priv.es_admin() then raise exception 'Solo el administrador carga el calendario'; end if;
  select fecha into v_vieja from public.encuentros where id = p_encuentro;
  if v_vieja is null then raise exception 'Encuentro no encontrado'; end if;
  if v_vieja = p_fecha then return 0; end if;
  select id into v_ciclo from public.ciclos_lectivos where p_fecha between fecha_inicio and fecha_fin order by fecha_inicio limit 1;
  if v_ciclo is null then raise exception 'Esa fecha no está dentro de ningún ciclo lectivo'; end if;
  v_desde := (v_vieja + time '06:00') at time zone 'America/Argentina/Buenos_Aires';
  v_hasta := (p_fecha + time '06:00') at time zone 'America/Argentina/Buenos_Aires';
  update public.encuentros set fecha = p_fecha, ciclo_id = v_ciclo where id = p_encuentro;
  update public.clases set fecha = p_fecha, desbloquear_el = v_hasta
   where estado = 'programada' and desbloquear_el = v_desde and v_desde > now();
  get diagnostics v_n = row_count;
  update public.actividades set vence_en = v_hasta where vence_en = v_desde and v_desde > now();
  return v_n;
exception when unique_violation then raise exception 'Ya hay un encuentro cargado en esa fecha';
end $$;

-- Docente: programa la clase para que se abra sola el día del encuentro a las 6:00 (hora argentina).
create or replace function public.programar_clase(p_clase bigint, p_fecha date) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare v_dictado bigint; v_estado text; v_hora timestamptz;
begin
  select dictado_id, estado into v_dictado, v_estado from public.clases where id = p_clase;
  if v_dictado is null or not priv.dicta(v_dictado) then raise exception 'Clase no disponible'; end if;
  if v_estado = 'publicada' then raise exception 'La clase ya está publicada'; end if;
  v_hora := (p_fecha + time '06:00') at time zone 'America/Argentina/Buenos_Aires';
  update public.clases set estado = 'programada', desbloquear_el = v_hora, fecha = p_fecha where id = p_clase;
  return v_hora;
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

create trigger encuentros_auditoria after insert or update or delete on public.encuentros
  for each row execute function priv.auditar();

revoke all on public.encuentros from anon;
revoke insert, update, delete, truncate, references, trigger on public.encuentros from authenticated;
alter table public.encuentros enable row level security;
create policy encuentros_leer on public.encuentros for select to authenticated using (true);

revoke all on function public.agregar_encuentro(date), public.quitar_encuentro(bigint), public.mover_encuentro(bigint, date), public.programar_clase(bigint, date) from public, anon;
grant execute on function public.agregar_encuentro(date), public.quitar_encuentro(bigint), public.mover_encuentro(bigint, date), public.programar_clase(bigint, date) to authenticated;
revoke all on function priv.calcular_planilla(bigint, bigint) from public, anon, authenticated;
revoke all on function priv.clase_abierta(text, timestamptz) from public, anon;
grant execute on function priv.clase_abierta(text, timestamptz) to authenticated, service_role;
