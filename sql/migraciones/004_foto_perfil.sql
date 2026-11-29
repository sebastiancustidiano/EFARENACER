-- 004_foto_perfil.sql · Aula Virtual EFA Renacer · v0.1 · 29/11/2026
-- Foto de perfil OPTATIVA del alumno, con resguardos (decisión del docente 29/11, cambia la regla "nada de fotos de alumnos"):
--   * La ven solo el propio alumno, sus docentes y el admin. Nunca un compañero.
--   * El alumno la sube, cambia o quita cuando quiere (miniatura liviana, bucket privado "perfiles").
--   * Al dar de baja o egresar al alumno, la foto deja de mostrarse en el acto y el archivo se borra
--     en la siguiente limpieza automática (Edge Function admin-usuarios, acción limpiar_fotos).
--   * Debe informarse a las familias y pedir su conformidad (nota a familias).
-- NO correr sin aprobación del docente.

alter table public.perfiles add column foto_ruta text;

-- Archivos de fotos a borrar (los procesa el servidor). Sin políticas: nadie la ve desde la web.
create table public.fotos_por_borrar (
  ruta      text primary key,
  pedido_en timestamptz not null default now()
);
alter table public.fotos_por_borrar enable row level security;
revoke all on public.fotos_por_borrar from anon, authenticated;

-- El usuario registra su foto (ya subida a perfiles/<su_id>/...). Devuelve la ruta anterior para borrarla.
create or replace function public.registrar_foto_perfil(p_ruta text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_anterior text;
begin
  if auth.uid() is null then raise exception 'Sin sesión'; end if;
  if p_ruta not like auth.uid()::text || '/%' then raise exception 'Ruta de foto inválida'; end if;
  select foto_ruta into v_anterior from public.perfiles where user_id = auth.uid() and activo;
  if not found then raise exception 'Perfil inexistente o dado de baja'; end if;
  update public.perfiles set foto_ruta = p_ruta where user_id = auth.uid();
  return v_anterior;
end $$;

create or replace function public.quitar_foto_perfil() returns text
language plpgsql security definer set search_path = '' as $$
declare v_anterior text;
begin
  select foto_ruta into v_anterior from public.perfiles where user_id = auth.uid();
  update public.perfiles set foto_ruta = null where user_id = auth.uid();
  return v_anterior;
end $$;

revoke all on function public.registrar_foto_perfil(text), public.quitar_foto_perfil() from public, anon;
grant execute on function public.registrar_foto_perfil(text), public.quitar_foto_perfil() to authenticated;

-- Baja o egreso: la foto se deja de mostrar y el archivo queda en cola para borrar.
create or replace function priv.retirar_foto(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_ruta text;
begin
  select foto_ruta into v_ruta from public.perfiles where user_id = p_user;
  if v_ruta is not null then
    insert into public.fotos_por_borrar (ruta) values (v_ruta) on conflict do nothing;
    update public.perfiles set foto_ruta = null where user_id = p_user;
  end if;
end $$;

create or replace function priv.foto_baja_alumno() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.activo = false and old.activo then perform priv.retirar_foto(new.user_id); end if;
  return new;
end $$;
create trigger alumnos_baja_foto after update of activo on public.alumnos
  for each row execute function priv.foto_baja_alumno();

create or replace function priv.foto_egreso() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.estado in ('baja','egresado') and old.estado = 'regular' then
    perform priv.retirar_foto((select user_id from public.alumnos where id = new.alumno_id));
  end if;
  return new;
end $$;
create trigger inscripciones_egreso_foto after update of estado on public.inscripciones
  for each row execute function priv.foto_egreso();

create or replace function priv.foto_perfil_inactivo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.activo = false and old.activo then perform priv.retirar_foto(new.user_id); end if;
  return new;
end $$;
create trigger perfiles_baja_foto after update of activo on public.perfiles
  for each row execute function priv.foto_perfil_inactivo();

revoke all on function priv.retirar_foto(uuid), priv.foto_baja_alumno(), priv.foto_egreso(), priv.foto_perfil_inactivo() from public, anon, authenticated;

-- Storage: bucket privado "perfiles", miniaturas de hasta 512 KB
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('perfiles', 'perfiles', false, 524288, array['image/jpeg','image/webp'])
on conflict (id) do nothing;

-- perfiles/<user_id>/<archivo>: lo ve el dueño, sus docentes y el admin (priv.perfil_visible); nunca un compañero.
create policy perfiles_leer on storage.objects for select to authenticated
  using (bucket_id = 'perfiles' and priv.perfil_visible(((storage.foldername(name))[1])::uuid));
create policy perfiles_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'perfiles' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy perfiles_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'perfiles' and (storage.foldername(name))[1] = (select auth.uid())::text);
