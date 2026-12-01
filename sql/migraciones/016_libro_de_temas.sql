-- 016_libro_de_temas.sql · Aula Virtual EFA Renacer
-- Libro de temas del docente: un registro por hora cátedra dictada.
--   · Lo lee y escribe solo el docente del dictado (y el admin). Los alumnos no tienen acceso.
--   · clase_id es opcional: vincula la hora con la clase (semana) a la que pertenece.
--   · Una hora cátedra = una fila: (dictado, fecha, hora) es único.

create table public.libro_temas (
  id           bigint generated always as identity primary key,
  dictado_id   bigint not null references public.dictados(id) on delete restrict,
  clase_id     bigint references public.clases(id) on delete set null,
  fecha        date   not null,
  hora_catedra int    not null check (hora_catedra between 1 and 6),
  titulo       text   not null check (length(trim(titulo)) > 0),
  descripcion  text   not null default '',
  modalidad    text   not null check (modalidad in ('teorico','practico','teorico-practico')),
  creado_en    timestamptz not null default now(),
  unique (dictado_id, fecha, hora_catedra)
);

alter table public.libro_temas enable row level security;

create policy libro_temas_leer   on public.libro_temas for select to authenticated using ((select priv.dicta(dictado_id)));
create policy libro_temas_alta   on public.libro_temas for insert to authenticated with check ((select priv.dicta(dictado_id)));
create policy libro_temas_editar on public.libro_temas for update to authenticated
  using ((select priv.dicta(dictado_id))) with check ((select priv.dicta(dictado_id)));
create policy libro_temas_borrar on public.libro_temas for delete to authenticated using ((select priv.dicta(dictado_id)));

grant select, insert, update, delete on public.libro_temas to authenticated;
