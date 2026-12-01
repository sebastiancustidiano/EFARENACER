-- 017_feriados.sql · Aula Virtual EFA Renacer
-- Feriados en el calendario de encuentros y en el libro de temas.
--   · encuentros.es_feriado: el admin marca el encuentro como feriado (no hay clase).
--   · libro_temas acepta modalidad 'feriado': el docente carga las 3 horas como feriado sin desarrollar nada.

alter table public.encuentros add column es_feriado boolean not null default false;

create or replace function public.marcar_feriado(p_encuentro bigint, p_feriado boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not priv.es_admin() then raise exception 'Solo el administrador carga el calendario'; end if;
  update public.encuentros set es_feriado = coalesce(p_feriado, false) where id = p_encuentro;
  if not found then raise exception 'Encuentro no encontrado'; end if;
end $$;

revoke all on function public.marcar_feriado(bigint, boolean) from public, anon;
grant execute on function public.marcar_feriado(bigint, boolean) to authenticated;

alter table public.libro_temas drop constraint libro_temas_modalidad_check;
alter table public.libro_temas add constraint libro_temas_modalidad_check
  check (modalidad in ('teorico','practico','teorico-practico','feriado'));
