-- 010_corregir_alumnos.sql · Aula Virtual EFA Renacer · 29/11/2026
-- Corregir, dar de baja, reactivar y eliminar alumnos (solo el docente administrador).
--   · Corregir: apellido y nombre (el legajo no cambia nunca).
--   · Baja: el alumno deja de entrar y deja de figurar en la planilla; se conserva todo su historial.
--   · Reactivar: vuelve a regular.
--   · Eliminar: SOLO para cargas equivocadas, sin ninguna actividad (entregas, prácticas, notas, consultas).
--     Borra inscripción, legajo y perfil; la cuenta de acceso la borra la Edge Function admin-usuarios.
--     Queda registrado en la auditoría.

create or replace function public.corregir_alumno(p_alumno bigint, p_apellido text, p_nombre text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  if not priv.es_admin() then raise exception 'Solo el administrador puede corregir alumnos'; end if;
  select user_id into v_user from public.alumnos where id = p_alumno;
  if v_user is null then raise exception 'Alumno no encontrado'; end if;
  if length(trim(coalesce(p_apellido, ''))) = 0 or length(trim(coalesce(p_nombre, ''))) = 0 then
    raise exception 'Escribí apellido y nombre';
  end if;
  if p_apellido ~ '\d' or p_nombre ~ '\d' then raise exception 'El apellido y el nombre no llevan números'; end if;
  update public.perfiles
     set apellido = regexp_replace(trim(p_apellido), '\s+', ' ', 'g'), nombre = regexp_replace(trim(p_nombre), '\s+', ' ', 'g')
   where user_id = v_user;
end $$;

create or replace function public.baja_alumno(p_alumno bigint, p_baja boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not priv.es_admin() then raise exception 'Solo el administrador puede dar de baja alumnos'; end if;
  if not exists (select 1 from public.alumnos where id = p_alumno) then raise exception 'Alumno no encontrado'; end if;
  if p_baja then
    update public.inscripciones set estado = 'baja', fecha_baja = greatest(current_date, fecha_alta)
     where alumno_id = p_alumno and estado = 'regular';
    update public.alumnos set activo = false where id = p_alumno and activo;
  else
    update public.inscripciones set estado = 'regular', fecha_baja = null
     where alumno_id = p_alumno and estado = 'baja';
    update public.alumnos set activo = true where id = p_alumno and not activo;
  end if;
end $$;

-- ¿El alumno tiene alguna actividad registrada? (si tiene, no se puede eliminar)
create or replace function priv.actividad_alumno(p_alumno bigint) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.entregas where alumno_id = p_alumno) then 'tiene tareas iniciadas o entregadas'
    when exists (select 1 from public.intentos where alumno_id = p_alumno) then 'tiene prácticas rendidas'
    when exists (select 1 from public.notas_periodo where alumno_id = p_alumno)
      or exists (select 1 from public.notas_trabajo where alumno_id = p_alumno)
      or exists (select 1 from public.examenes_finales where alumno_id = p_alumno) then 'tiene notas cargadas'
    when exists (select 1 from public.consultas where alumno_id = p_alumno) then 'tiene consultas'
  end;
$$;

-- Lo llama la Edge Function (service_role) después de verificar que quien pide es admin.
-- Devuelve el user_id para que la función borre la cuenta de acceso.
create or replace function public.eliminar_alumno_sin_actividad(p_alumno bigint, p_actor uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_user uuid; v_motivo text;
begin
  perform set_config('aula.actor', coalesce(p_actor::text, ''), true);
  select user_id into v_user from public.alumnos where id = p_alumno;
  if v_user is null then raise exception 'Alumno no encontrado'; end if;
  v_motivo := priv.actividad_alumno(p_alumno);
  if v_motivo is not null then
    raise exception 'No se puede eliminar: % (dalo de baja en su lugar)', v_motivo;
  end if;
  delete from public.inscripciones where alumno_id = p_alumno;
  delete from public.alumnos where id = p_alumno;
  -- si tenía foto de perfil, queda en la cola para borrarla del almacenamiento
  insert into public.fotos_por_borrar (ruta)
    select foto_ruta from public.perfiles where user_id = v_user and foto_ruta is not null on conflict do nothing;
  delete from public.perfiles where user_id = v_user;
  return v_user;
end $$;

revoke all on function public.corregir_alumno(bigint, text, text), public.baja_alumno(bigint, boolean) from public, anon;
grant execute on function public.corregir_alumno(bigint, text, text), public.baja_alumno(bigint, boolean) to authenticated;
revoke all on function public.eliminar_alumno_sin_actividad(bigint, uuid) from public, anon, authenticated;
grant execute on function public.eliminar_alumno_sin_actividad(bigint, uuid) to service_role;
revoke all on function priv.actividad_alumno(bigint) from public, anon, authenticated;
