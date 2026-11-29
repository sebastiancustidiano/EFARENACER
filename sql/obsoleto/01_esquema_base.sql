-- 01_esquema_base.sql · Aula EFA Renacer · plantilla 28/11/2026
-- Esquema inicial: cursos, perfiles, trabajos, preguntas (+ clave solo docente), respuestas, devoluciones.
-- REVISAR ANTES DE CORRER. Correr una sola vez en un proyecto Supabase nuevo.

-- ========== Tablas ==========
create table public.cursos (
  id          bigint generated always as identity primary key,
  nombre      text not null,              -- ej. '3º A'
  materia     text not null,
  anio        int  not null
);

create table public.perfiles (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  nombre      text not null,
  apellido    text not null,
  curso_id    bigint references public.cursos(id),
  rol         text not null default 'alumno' check (rol in ('alumno','docente'))
);

create table public.trabajos (
  id             bigint generated always as identity primary key,
  curso_id       bigint not null references public.cursos(id),
  clase_n        int    not null,
  fecha          date   not null,
  titulo         text   not null,
  tema           text,
  consigna       text   not null,          -- markdown
  material       jsonb  not null default '[]'::jsonb,  -- [{titulo, url}]
  fecha_entrega  timestamptz,
  publicado      boolean not null default false,
  unique (curso_id, clase_n)
);

create table public.preguntas (
  id          bigint generated always as identity primary key,
  trabajo_id  bigint not null references public.trabajos(id) on delete cascade,
  orden       int    not null,
  enunciado   text   not null,
  tipo        text   not null default 'abierta' check (tipo in ('abierta','opcion')),
  opciones    jsonb,                          -- ['a','b','c'] si tipo = 'opcion'
  unique (trabajo_id, orden)
);

-- Clave de corrección: SOLO docente. Nunca llega al alumno.
create table public.preguntas_clave (
  pregunta_id        bigint primary key references public.preguntas(id) on delete cascade,
  respuesta_correcta text,
  criterio           text
);

create table public.respuestas (
  id           bigint generated always as identity primary key,
  pregunta_id  bigint not null references public.preguntas(id) on delete cascade,
  alumno_id    uuid   not null default auth.uid() references auth.users(id) on delete cascade,
  texto        text,
  enviada_en   timestamptz,                   -- null = borrador; con fecha = entregada
  actualizada  timestamptz not null default now(),
  unique (pregunta_id, alumno_id)
);

create table public.devoluciones (
  respuesta_id bigint primary key references public.respuestas(id) on delete cascade,
  comentario   text,
  nota         numeric(4,1),
  fecha        timestamptz not null default now()
);

-- ========== Funciones auxiliares ==========
create or replace function public.es_docente() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfiles where user_id = auth.uid() and rol = 'docente');
$$;

create or replace function public.mi_curso() returns bigint
language sql stable security definer set search_path = public as $$
  select curso_id from perfiles where user_id = auth.uid();
$$;

-- ¿El alumno puede ver este trabajo? (publicado y de su curso)
create or replace function public.trabajo_visible(t_id bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select public.es_docente() or exists (
    select 1 from trabajos t where t.id = t_id and t.publicado and t.curso_id = public.mi_curso());
$$;

-- ========== Vista para alumnos (sin clave) ==========
create or replace view public.preguntas_alumno with (security_invoker = true) as
  select p.id, p.trabajo_id, p.orden, p.enunciado, p.tipo, p.opciones from public.preguntas p;

-- ========== RLS ==========
alter table public.cursos          enable row level security;
alter table public.perfiles        enable row level security;
alter table public.trabajos        enable row level security;
alter table public.preguntas       enable row level security;
alter table public.preguntas_clave enable row level security;
alter table public.respuestas      enable row level security;
alter table public.devoluciones    enable row level security;

create policy cursos_leer   on public.cursos   for select to authenticated using (true);
create policy cursos_doc    on public.cursos   for all    to authenticated using (es_docente()) with check (es_docente());

create policy perfiles_leer on public.perfiles for select to authenticated using (user_id = auth.uid() or es_docente());
create policy perfiles_doc  on public.perfiles for all    to authenticated using (es_docente()) with check (es_docente());

create policy trabajos_leer on public.trabajos for select to authenticated using (trabajo_visible(id));
create policy trabajos_doc  on public.trabajos for all    to authenticated using (es_docente()) with check (es_docente());

create policy preguntas_leer on public.preguntas for select to authenticated using (trabajo_visible(trabajo_id));
create policy preguntas_doc  on public.preguntas for all    to authenticated using (es_docente()) with check (es_docente());

-- preguntas_clave: sin política para alumnos = invisible para ellos.
create policy clave_doc on public.preguntas_clave for all to authenticated using (es_docente()) with check (es_docente());

create policy resp_leer on public.respuestas for select to authenticated
  using (alumno_id = auth.uid() or es_docente());
create policy resp_crear on public.respuestas for insert to authenticated
  with check (alumno_id = auth.uid()
              and trabajo_visible((select trabajo_id from preguntas where id = pregunta_id)));
create policy resp_editar on public.respuestas for update to authenticated
  using (alumno_id = auth.uid()) with check (alumno_id = auth.uid());
create policy resp_doc on public.respuestas for all to authenticated using (es_docente()) with check (es_docente());

create policy dev_leer on public.devoluciones for select to authenticated
  using (es_docente() or exists (select 1 from respuestas r where r.id = respuesta_id and r.alumno_id = auth.uid()));
create policy dev_doc  on public.devoluciones for all to authenticated using (es_docente()) with check (es_docente());

-- ========== Cierre por fecha de entrega (lo controla la base, no el HTML) ==========
create or replace function public.respuestas_guardia() returns trigger
language plpgsql security definer set search_path = public as $$
declare fe timestamptz;
begin
  if public.es_docente() then return new; end if;
  select t.fecha_entrega into fe from preguntas p join trabajos t on t.id = p.trabajo_id where p.id = new.pregunta_id;
  if fe is not null and now() > fe then
    raise exception 'El trabajo ya cerró (fecha de entrega vencida)';
  end if;
  if tg_op = 'UPDATE' and old.enviada_en is not null and new.enviada_en is null then
    raise exception 'Una respuesta entregada no vuelve a borrador';
  end if;
  new.alumno_id := auth.uid();
  new.actualizada := now();
  return new;
end $$;

create trigger respuestas_guardia before insert or update on public.respuestas
  for each row execute function public.respuestas_guardia();

-- ========== Verificación rápida ==========
-- select tablename, rowsecurity from pg_tables where schemaname = 'public';
-- Con un usuario alumno: select * from preguntas_clave;  -> debe dar 0 filas.
