-- 013_modo_prueba_examen_borrados.sql · Aula Virtual EFA Renacer · 30/11/2026
-- Pedidos de Seba (30/11):
--   1. Marcar en el calendario qué encuentro es de examen (se destaca para todos).
--   2. Borrar una clase y volver a cargarla.
--   3. Admin: resetear las consultas de un curso.
--   4. Admin: en "modo prueba" se puede eliminar un alumno aunque tenga actividad.
--
-- "Modo prueba": interruptor general que maneja el admin. Mientras está prendido se pueden borrar
-- clases y alumnos con actividad (entregas, prácticas, notas, consultas). Apagado, vale la regla de
-- siempre: con actividad no se borra (alumno: se da de baja; clase: se despublica).
-- Los registros con historial (notas, intentos, devoluciones, mensajes) solo se pueden borrar desde
-- estas funciones: prenden la marca 'aula.purga' (que los disparadores respetan) y la apagan al terminar.

-- ---------- Configuración general ----------
create table public.configuracion (
  id          boolean primary key default true check (id),
  modo_prueba boolean not null default true
);
insert into public.configuracion default values;
alter table public.configuracion enable row level security;
revoke all on public.configuracion from anon;
revoke insert, update, delete, truncate, references, trigger on public.configuracion from authenticated;
create policy configuracion_leer on public.configuracion for select to authenticated using (true);
create trigger configuracion_auditoria after insert or update or delete on public.configuracion
  for each row execute function priv.auditar();

create or replace function priv.modo_prueba() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select modo_prueba from public.configuracion), false);
$$;

create or replace function public.fijar_modo_prueba(p_activo boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not priv.es_admin() then raise exception 'Solo el administrador cambia el modo prueba'; end if;
  update public.configuracion set modo_prueba = coalesce(p_activo, false);
end $$;

-- ---------- Disparadores de historial: dejan pasar una purga autorizada ----------
create or replace function priv.en_purga() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(current_setting('aula.purga', true), '') = 'on';
$$;

create or replace function priv.notas_solo_agregan() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and priv.en_purga() then return old; end if;
  raise exception 'Las notas no se modifican ni se borran: se carga una nueva y queda el historial';
end $$;

create or replace function priv.solo_agrega() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and priv.en_purga() then return old; end if;
  raise exception 'Las devoluciones no se modifican ni se borran: se agrega una nueva';
end $$;

create or replace function priv.mensajes_solo_agregan() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and priv.en_purga() then return old; end if;
  raise exception 'Los mensajes no se modifican ni se borran';
end $$;

-- ---------- Cola de archivos a borrar del almacenamiento (la procesa admin-usuarios) ----------
alter table public.fotos_por_borrar add column bucket text not null default 'perfiles'
  check (bucket in ('perfiles', 'carpetas', 'material'));
alter table public.fotos_por_borrar drop constraint fotos_por_borrar_pkey;
alter table public.fotos_por_borrar add primary key (bucket, ruta);

-- ---------- 1. Encuentro de examen ----------
alter table public.encuentros add column es_examen boolean not null default false;

create or replace function public.marcar_examen(p_encuentro bigint, p_examen boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not priv.es_admin() then raise exception 'Solo el administrador carga el calendario'; end if;
  update public.encuentros set es_examen = coalesce(p_examen, false) where id = p_encuentro;
  if not found then raise exception 'Encuentro no encontrado'; end if;
end $$;

-- ---------- Borrado de lo que hicieron los alumnos (uso interno) ----------
-- Borra entregas (con fotos y devoluciones) e intentos (con respuestas) de un conjunto de actividades
-- y/o de un alumno. Las fotos quedan en la cola para borrarlas del almacenamiento.
create or replace function priv.purgar_trabajo(p_actividades bigint[], p_alumno bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('aula.purga', 'on', true);
  insert into public.fotos_por_borrar (bucket, ruta)
    select 'carpetas', f.ruta from public.entrega_fotos f join public.entregas e on e.id = f.entrega_id
    where (p_actividades is null or e.actividad_id = any (p_actividades)) and (p_alumno is null or e.alumno_id = p_alumno)
    on conflict do nothing;
  delete from public.entrega_fotos f using public.entregas e where e.id = f.entrega_id
    and (p_actividades is null or e.actividad_id = any (p_actividades)) and (p_alumno is null or e.alumno_id = p_alumno);
  delete from public.devoluciones v using public.entregas e where e.id = v.entrega_id
    and (p_actividades is null or e.actividad_id = any (p_actividades)) and (p_alumno is null or e.alumno_id = p_alumno);
  delete from public.entregas e
    where (p_actividades is null or e.actividad_id = any (p_actividades)) and (p_alumno is null or e.alumno_id = p_alumno);
  delete from public.respuestas_intento r using public.intentos i where i.id = r.intento_id
    and (p_actividades is null or i.actividad_id = any (p_actividades)) and (p_alumno is null or i.alumno_id = p_alumno);
  delete from public.intentos i
    where (p_actividades is null or i.actividad_id = any (p_actividades)) and (p_alumno is null or i.alumno_id = p_alumno);
  perform set_config('aula.purga', 'off', true);
end $$;

create or replace function priv.purgar_consultas(p_where_dictado bigint, p_where_alumno bigint, p_where_clase bigint) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  perform set_config('aula.purga', 'on', true);
  delete from public.mensajes_consulta m using public.consultas c where c.id = m.consulta_id
    and (p_where_dictado is null or c.dictado_id = p_where_dictado)
    and (p_where_alumno is null or c.alumno_id = p_where_alumno)
    and (p_where_clase is null or c.clase_id = p_where_clase);
  delete from public.consultas c
    where (p_where_dictado is null or c.dictado_id = p_where_dictado)
      and (p_where_alumno is null or c.alumno_id = p_where_alumno)
      and (p_where_clase is null or c.clase_id = p_where_clase);
  get diagnostics n = row_count;
  perform set_config('aula.purga', 'off', true);
  return n;
end $$;

-- ---------- 2. Eliminar una clase ----------
-- Docente de la materia o admin. Sin actividad de alumnos: siempre. Con actividad: solo en modo prueba.
-- Devuelve las rutas de material (bucket "material") para que la web las borre del almacenamiento.
create or replace function public.eliminar_clase(p_clase bigint) returns text[]
language plpgsql security definer set search_path = '' as $$
declare v_dictado bigint; v_acts bigint[]; v_rutas text[]; v_hay boolean;
begin
  select dictado_id into v_dictado from public.clases where id = p_clase;
  if v_dictado is null then raise exception 'Clase no encontrada'; end if;
  if not (priv.es_admin() or exists (select 1 from public.dictados where id = v_dictado and docente_id = priv.mi_docente_id())) then
    raise exception 'Solo el docente de la materia puede eliminar la clase';
  end if;
  perform set_config('aula.actor', coalesce(auth.uid()::text, ''), true);
  select coalesce(array_agg(id), '{}') into v_acts from public.actividades where clase_id = p_clase;
  v_hay := exists (select 1 from public.entregas where actividad_id = any (v_acts))
        or exists (select 1 from public.intentos where actividad_id = any (v_acts))
        or exists (select 1 from public.consultas where clase_id = p_clase);
  if v_hay and not priv.modo_prueba() then
    raise exception 'La clase tiene trabajos o consultas de alumnos: no se puede eliminar. Despublicala o corregila.';
  end if;
  if v_hay then
    perform priv.purgar_trabajo(v_acts, null);
    perform priv.purgar_consultas(null, null, p_clase);
  end if;
  select coalesce(array_agg(ruta), '{}') into v_rutas from public.recursos where clase_id = p_clase;
  delete from public.items_clave k using public.items i where i.id = k.item_id and i.actividad_id = any (v_acts);
  delete from public.items where actividad_id = any (v_acts);
  delete from public.actividades where clase_id = p_clase;
  delete from public.recursos where clase_id = p_clase;
  delete from public.clases where id = p_clase;
  return v_rutas;
end $$;

-- ---------- 3. Resetear consultas de un curso (admin) ----------
create or replace function public.resetear_consultas(p_dictado bigint) returns integer
language plpgsql security definer set search_path = '' as $$
begin
  if not priv.es_admin() then raise exception 'Solo el administrador puede resetear las consultas'; end if;
  if p_dictado is null then raise exception 'Falta el curso'; end if;
  perform set_config('aula.actor', coalesce(auth.uid()::text, ''), true);
  return priv.purgar_consultas(p_dictado, null, null);
end $$;

-- ---------- 4. Eliminar alumno: con actividad, solo en modo prueba ----------
create or replace function public.eliminar_alumno_sin_actividad(p_alumno bigint, p_actor uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_user uuid; v_motivo text;
begin
  perform set_config('aula.actor', coalesce(p_actor::text, ''), true);
  select user_id into v_user from public.alumnos where id = p_alumno;
  if v_user is null then raise exception 'Alumno no encontrado'; end if;
  v_motivo := priv.actividad_alumno(p_alumno);
  if v_motivo is not null then
    if not priv.modo_prueba() then
      raise exception 'No se puede eliminar: % (dalo de baja en su lugar)', v_motivo;
    end if;
    perform priv.purgar_trabajo(null, p_alumno);
    perform priv.purgar_consultas(null, p_alumno, null);
    perform set_config('aula.purga', 'on', true);
    delete from public.notas_trabajo where alumno_id = p_alumno;
    delete from public.notas_periodo where alumno_id = p_alumno;
    delete from public.examenes_finales where alumno_id = p_alumno;
    perform set_config('aula.purga', 'off', true);
  end if;
  delete from public.inscripciones where alumno_id = p_alumno;
  delete from public.alumnos where id = p_alumno;
  insert into public.fotos_por_borrar (bucket, ruta)
    select 'perfiles', foto_ruta from public.perfiles where user_id = v_user and foto_ruta is not null on conflict do nothing;
  delete from public.perfiles where user_id = v_user;
  return v_user;
end $$;

-- ---------- Permisos ----------
revoke all on function priv.modo_prueba(), priv.purgar_trabajo(bigint[], bigint),
  priv.purgar_consultas(bigint, bigint, bigint) from public, anon, authenticated;
revoke all on function public.fijar_modo_prueba(boolean), public.marcar_examen(bigint, boolean),
  public.eliminar_clase(bigint), public.resetear_consultas(bigint) from public, anon;
grant execute on function public.fijar_modo_prueba(boolean), public.marcar_examen(bigint, boolean),
  public.eliminar_clase(bigint), public.resetear_consultas(bigint) to authenticated;
revoke all on function public.eliminar_alumno_sin_actividad(bigint, uuid) from public, anon, authenticated;
grant execute on function public.eliminar_alumno_sin_actividad(bigint, uuid) to service_role;
