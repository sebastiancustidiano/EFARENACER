-- 001_etapa1_fundamentos.sql · Aula Virtual EFA Renacer · v0.2 · 29/11/2026
-- Etapa 1: bloques A (institucional), B (personas y acceso) y G (auditoría).
-- Reemplaza a sql/01_esquema_base.sql (plantilla La XVII). NO correr sin aprobación del docente.
-- Correr UNA sola vez, en el proyecto Supabase NUEVO "aula-efa-renacer" (nunca en LAXVII).
--
-- Principios:
--   * RLS en todas las tablas. Sin borrado en cascada sobre datos académicos (on delete restrict).
--   * Baja lógica (activo = false); nadie borra alumnos, perfiles, inscripciones ni auditoría.
--   * Funciones de seguridad en el esquema "priv", que la API de Supabase no expone.
--   * Altas de cuentas solo desde el servidor (Edge Function con service_role).
--   * Datos mínimos de menores: legajo, nombre, apellido, curso. Nada de DNI, domicilio ni teléfono.

begin;

-- =====================================================================
-- Esquema privado para funciones de seguridad
-- =====================================================================
create schema if not exists priv;
revoke all on schema priv from public, anon;
grant usage on schema priv to authenticated, service_role;

-- =====================================================================
-- A. Institucional
-- =====================================================================
create table public.escuelas (
  id        bigint generated always as identity primary key,
  nombre    text not null,
  localidad text not null
);

create table public.ciclos_lectivos (
  id           bigint generated always as identity primary key,
  escuela_id   bigint not null references public.escuelas(id) on delete restrict,
  anio         int    not null check (anio between 2025 and 2100),
  fecha_inicio date   not null,
  fecha_fin    date   not null,
  estado       text   not null default 'abierto' check (estado in ('abierto','cerrado')),
  unique (escuela_id, anio),
  check (fecha_fin > fecha_inicio)
);

-- Cuatrimestres (planilla oficial: 2 por ciclo)
create table public.periodos (
  id           bigint generated always as identity primary key,
  ciclo_id     bigint   not null references public.ciclos_lectivos(id) on delete restrict,
  orden        smallint not null check (orden between 1 and 4),
  nombre       text     not null,
  fecha_inicio date     not null,
  fecha_fin    date     not null,
  unique (ciclo_id, orden),
  check (fecha_fin > fecha_inicio)
);

-- Catálogo estable, con los nombres oficiales de los programas
create table public.materias (
  id         bigint generated always as identity primary key,
  nombre     text     not null unique,
  anio_curso smallint not null check (anio_curso between 4 and 7),
  codigo     text     not null unique
);

-- Un curso por año y ciclo (división única hoy; queda abierta la ampliación)
create table public.cursos (
  id         bigint generated always as identity primary key,
  ciclo_id   bigint   not null references public.ciclos_lectivos(id) on delete restrict,
  anio_curso smallint not null check (anio_curso between 4 and 7),
  division   text     not null default 'U',
  nombre     text     not null,
  unique (ciclo_id, anio_curso, division),
  unique (id, ciclo_id)
);

-- =====================================================================
-- B. Personas y acceso
-- =====================================================================
create table public.perfiles (
  user_id   uuid primary key references auth.users(id) on delete restrict,
  rol       text not null check (rol in ('alumno','docente')),
  nombre    text not null check (length(trim(nombre)) > 0),
  apellido  text not null check (length(trim(apellido)) > 0),
  activo    boolean not null default true,
  creado_en timestamptz not null default now()
);

create table public.docentes (
  id       bigint generated always as identity primary key,
  user_id  uuid not null unique references public.perfiles(user_id) on delete restrict,
  es_admin boolean not null default false
);

-- Legajo = usuario de ingreso. Año de egreso (4 dígitos) + orden 01-99. Texto, no cambia nunca.
create table public.alumnos (
  id          bigint generated always as identity primary key,
  user_id     uuid not null unique references public.perfiles(user_id) on delete restrict,
  legajo      text not null unique check (legajo ~ '^[0-9]{4}(0[1-9]|[1-9][0-9])$'),
  anio_egreso int  not null,
  activo      boolean not null default true,
  check (left(legajo, 4)::int = anio_egreso)
);

-- La materia dictada en un curso y ciclo: eje de clases y notas (Etapa 2)
create table public.dictados (
  id         bigint generated always as identity primary key,
  curso_id   bigint not null references public.cursos(id)   on delete restrict,
  materia_id bigint not null references public.materias(id) on delete restrict,
  docente_id bigint not null references public.docentes(id) on delete restrict,
  unique (curso_id, materia_id)
);

-- Una inscripción por alumno y ciclo: al pasar de 4.° a 5.° se crea otra y se conserva la trayectoria
create table public.inscripciones (
  id         bigint generated always as identity primary key,
  alumno_id  bigint not null references public.alumnos(id) on delete restrict,
  curso_id   bigint not null,
  ciclo_id   bigint not null references public.ciclos_lectivos(id) on delete restrict,
  estado     text   not null default 'regular' check (estado in ('regular','baja','egresado')),
  fecha_alta date   not null default current_date,
  fecha_baja date,
  unique (alumno_id, ciclo_id),
  foreign key (curso_id, ciclo_id) references public.cursos(id, ciclo_id) on delete restrict,
  check (fecha_baja is null or fecha_baja >= fecha_alta)
);

create index on public.inscripciones (curso_id);
create index on public.dictados (docente_id);

-- =====================================================================
-- G. Auditoría (solo se agregan filas)
-- =====================================================================
create table public.auditoria (
  id          bigint generated always as identity primary key,
  actor_id    uuid,                 -- null = operación desde el panel de Supabase / SQL
  accion      text not null,        -- INSERT / UPDATE / DELETE
  tabla       text not null,
  registro_id text,
  antes       jsonb,
  despues     jsonb,
  fecha       timestamptz not null default now()
);
create index on public.auditoria (tabla, fecha desc);

-- =====================================================================
-- Funciones de seguridad (priv, security definer, search_path vacío)
-- =====================================================================
create or replace function priv.mi_docente_id() returns bigint
language sql stable security definer set search_path = '' as $$
  select d.id from public.docentes d
  join public.perfiles p on p.user_id = d.user_id
  where d.user_id = auth.uid() and p.activo;
$$;

create or replace function priv.es_docente() returns boolean
language sql stable security definer set search_path = '' as $$
  select priv.mi_docente_id() is not null;
$$;

create or replace function priv.es_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.docentes d join public.perfiles p on p.user_id = d.user_id
    where d.user_id = auth.uid() and d.es_admin and p.activo);
$$;

create or replace function priv.mi_alumno_id() returns bigint
language sql stable security definer set search_path = '' as $$
  select a.id from public.alumnos a where a.user_id = auth.uid();
$$;

create or replace function priv.mis_cursos_alumno() returns setof bigint
language sql stable security definer set search_path = '' as $$
  select i.curso_id from public.inscripciones i where i.alumno_id = priv.mi_alumno_id();
$$;

create or replace function priv.mis_cursos_docente() returns setof bigint
language sql stable security definer set search_path = '' as $$
  select d.curso_id from public.dictados d where d.docente_id = priv.mi_docente_id();
$$;

-- ¿El docente actual puede ver a este alumno? Admin: todos. Docente: alumnos inscriptos en cursos donde dicta.
create or replace function priv.alumno_visible(a_id bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select priv.es_admin() or exists (
    select 1 from public.inscripciones i
    where i.alumno_id = a_id and i.curso_id in (select priv.mis_cursos_docente()));
$$;

create or replace function priv.perfil_visible(u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select u = auth.uid() or priv.es_admin() or exists (
    select 1 from public.alumnos a where a.user_id = u and priv.alumno_visible(a.id));
$$;

revoke all on all functions in schema priv from public, anon;
grant execute on all functions in schema priv to authenticated, service_role;

-- =====================================================================
-- Triggers de integridad
-- =====================================================================
create or replace function priv.inmutables() returns trigger
language plpgsql set search_path = '' as $$
declare c text;
begin
  foreach c in array tg_argv loop
    if (to_jsonb(new) -> c) is distinct from (to_jsonb(old) -> c) then
      raise exception 'El campo % de % no se puede modificar', c, tg_table_name;
    end if;
  end loop;
  return new;
end $$;

create trigger alumnos_inmutables       before update on public.alumnos       for each row execute function priv.inmutables('user_id','legajo','anio_egreso');
create trigger perfiles_inmutables      before update on public.perfiles      for each row execute function priv.inmutables('user_id','rol','creado_en');
create trigger docentes_inmutables      before update on public.docentes      for each row execute function priv.inmutables('user_id');
create trigger inscripciones_inmutables before update on public.inscripciones for each row execute function priv.inmutables('alumno_id','ciclo_id');

-- La materia del dictado tiene que ser del mismo año que el curso
create or replace function priv.dictado_coherente() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select anio_curso from public.materias where id = new.materia_id)
     is distinct from (select anio_curso from public.cursos where id = new.curso_id) then
    raise exception 'La materia no corresponde al año del curso';
  end if;
  return new;
end $$;
create trigger dictados_coherente before insert or update on public.dictados
  for each row execute function priv.dictado_coherente();

-- Auditoría: nadie modifica ni borra filas
create or replace function priv.auditoria_solo_agrega() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'La auditoría no se modifica ni se borra';
end $$;
create trigger auditoria_bloqueo before update or delete on public.auditoria
  for each row execute function priv.auditoria_solo_agrega();

-- Registro de auditoría. Actor = usuario logueado o, desde el servidor, el que informa la Edge Function.
create or replace function priv.auditar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare fila jsonb := coalesce(to_jsonb(new), to_jsonb(old));
begin
  insert into public.auditoria (actor_id, accion, tabla, registro_id, antes, despues)
  values (
    coalesce(auth.uid(), nullif(current_setting('aula.actor', true), '')::uuid),
    tg_op, tg_table_name,
    coalesce(fila ->> 'id', fila ->> 'user_id'),
    case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end);
  return coalesce(new, old);
end $$;
revoke all on function priv.auditar() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['escuelas','ciclos_lectivos','periodos','materias','cursos',
                           'perfiles','docentes','alumnos','dictados','inscripciones'] loop
    execute format('create trigger %I after insert or update or delete on public.%I
                    for each row execute function priv.auditar()', t || '_auditoria', t);
  end loop;
end $$;

-- =====================================================================
-- Permisos de tabla (además de RLS)
-- =====================================================================
-- anon (visitante sin login): nada. TRUNCATE no respeta RLS: se revoca a todos.
revoke all on all tables in schema public from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;
-- Datos de personas: no se borran nunca desde la web (baja lógica)
revoke delete on public.perfiles, public.docentes, public.alumnos, public.inscripciones from authenticated;
-- Auditoría: solo lectura (las filas las escribe el trigger)
revoke insert, update, delete on public.auditoria from authenticated;

-- =====================================================================
-- RLS
-- =====================================================================
alter table public.escuelas        enable row level security;
alter table public.ciclos_lectivos enable row level security;
alter table public.periodos        enable row level security;
alter table public.materias        enable row level security;
alter table public.cursos          enable row level security;
alter table public.perfiles        enable row level security;
alter table public.docentes        enable row level security;
alter table public.alumnos         enable row level security;
alter table public.dictados        enable row level security;
alter table public.inscripciones   enable row level security;
alter table public.auditoria       enable row level security;

-- Catálogos institucionales: los lee cualquier usuario logueado; los edita el admin
do $$
declare t text;
begin
  foreach t in array array['escuelas','ciclos_lectivos','periodos','materias'] loop
    execute format('create policy %I on public.%I for select to authenticated using (true)', t || '_leer', t);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select priv.es_admin()))', t || '_alta', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select priv.es_admin())) with check ((select priv.es_admin()))', t || '_editar', t);
    execute format('create policy %I on public.%I for delete to authenticated using ((select priv.es_admin()))', t || '_borrar', t);
  end loop;
end $$;

-- Cursos: el docente ve todos; el alumno solo los suyos (incluye años anteriores)
create policy cursos_leer   on public.cursos for select to authenticated
  using ((select priv.es_docente()) or id in (select priv.mis_cursos_alumno()));
create policy cursos_alta   on public.cursos for insert to authenticated with check ((select priv.es_admin()));
create policy cursos_editar on public.cursos for update to authenticated using ((select priv.es_admin())) with check ((select priv.es_admin()));
create policy cursos_borrar on public.cursos for delete to authenticated using ((select priv.es_admin()));

-- Dictados: admin todos; docente los suyos; alumno los de sus cursos
create policy dictados_leer on public.dictados for select to authenticated
  using ((select priv.es_admin())
         or docente_id = (select priv.mi_docente_id())
         or curso_id in (select priv.mis_cursos_alumno()));
create policy dictados_alta   on public.dictados for insert to authenticated with check ((select priv.es_admin()));
create policy dictados_editar on public.dictados for update to authenticated using ((select priv.es_admin())) with check ((select priv.es_admin()));
create policy dictados_borrar on public.dictados for delete to authenticated using ((select priv.es_admin()));

-- Perfiles: cada uno el suyo; docente los de sus alumnos; admin todos. Solo el admin edita (nombre, activo).
create policy perfiles_leer   on public.perfiles for select to authenticated using (priv.perfil_visible(user_id));
create policy perfiles_editar on public.perfiles for update to authenticated
  using ((select priv.es_admin())) with check ((select priv.es_admin()));

-- Docentes: cada uno el suyo; admin todos. Altas solo por función de servidor.
create policy docentes_leer on public.docentes for select to authenticated
  using (user_id = (select auth.uid()) or (select priv.es_admin()));

-- Alumnos: el propio; docente los suyos; admin todos. Solo el admin edita (activo).
create policy alumnos_leer   on public.alumnos for select to authenticated
  using (user_id = (select auth.uid()) or priv.alumno_visible(id));
create policy alumnos_editar on public.alumnos for update to authenticated
  using ((select priv.es_admin())) with check ((select priv.es_admin()));

-- Inscripciones: el propio alumno; docente las de sus alumnos; admin todas y es quien inscribe.
create policy inscripciones_leer   on public.inscripciones for select to authenticated
  using (alumno_id = (select priv.mi_alumno_id()) or priv.alumno_visible(alumno_id));
create policy inscripciones_alta   on public.inscripciones for insert to authenticated with check ((select priv.es_admin()));
create policy inscripciones_editar on public.inscripciones for update to authenticated
  using ((select priv.es_admin())) with check ((select priv.es_admin()));

-- Auditoría: solo el admin la lee
create policy auditoria_leer on public.auditoria for select to authenticated using ((select priv.es_admin()));

-- =====================================================================
-- Funciones de servidor (solo service_role: las llama la Edge Function admin-usuarios)
-- =====================================================================
-- Próximo legajo libre para un curso: año de egreso + orden 01-99
create or replace function public.siguiente_legajo(p_curso_id bigint) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v_egreso int; v_ultimo int;
begin
  select cl.anio + (7 - c.anio_curso) into v_egreso
  from public.cursos c join public.ciclos_lectivos cl on cl.id = c.ciclo_id
  where c.id = p_curso_id;
  if v_egreso is null then raise exception 'Curso inexistente: %', p_curso_id; end if;
  select coalesce(max(right(legajo, 2)::int), 0) into v_ultimo
  from public.alumnos where anio_egreso = v_egreso;
  if v_ultimo >= 99 then raise exception 'No quedan legajos libres para la promoción %', v_egreso; end if;
  return v_egreso::text || lpad((v_ultimo + 1)::text, 2, '0');
end $$;

-- Alta completa de un alumno (perfil + legajo + inscripción) en una sola transacción.
-- La cuenta de Auth la crea antes la Edge Function con el email técnico legajo@<dominio>.
create or replace function public.alta_alumno(
  p_user_id uuid, p_legajo text, p_nombre text, p_apellido text, p_curso_id bigint, p_actor uuid default null)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_ciclo bigint; v_egreso int; v_alumno bigint;
begin
  perform set_config('aula.actor', coalesce(p_actor::text, ''), true);
  select c.ciclo_id, cl.anio + (7 - c.anio_curso) into v_ciclo, v_egreso
  from public.cursos c join public.ciclos_lectivos cl on cl.id = c.ciclo_id
  where c.id = p_curso_id and cl.estado = 'abierto';
  if v_ciclo is null then raise exception 'Curso inexistente o de un ciclo cerrado'; end if;
  if left(p_legajo, 4) <> v_egreso::text then
    raise exception 'El legajo % no corresponde a la promoción % del curso', p_legajo, v_egreso;
  end if;
  insert into public.perfiles (user_id, rol, nombre, apellido) values (p_user_id, 'alumno', trim(p_nombre), trim(p_apellido));
  insert into public.alumnos (user_id, legajo, anio_egreso) values (p_user_id, p_legajo, v_egreso) returning id into v_alumno;
  insert into public.inscripciones (alumno_id, curso_id, ciclo_id) values (v_alumno, p_curso_id, v_ciclo);
  return v_alumno;
end $$;

-- Alta de un docente. La primera vez (Seba) se corre desde el editor SQL de Supabase.
create or replace function public.alta_docente(
  p_user_id uuid, p_nombre text, p_apellido text, p_es_admin boolean default false, p_actor uuid default null)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  perform set_config('aula.actor', coalesce(p_actor::text, ''), true);
  insert into public.perfiles (user_id, rol, nombre, apellido) values (p_user_id, 'docente', trim(p_nombre), trim(p_apellido));
  insert into public.docentes (user_id, es_admin) values (p_user_id, p_es_admin) returning id into v_id;
  return v_id;
end $$;

revoke all on function public.siguiente_legajo(bigint) from public, anon, authenticated;
revoke all on function public.alta_alumno(uuid, text, text, text, bigint, uuid) from public, anon, authenticated;
revoke all on function public.alta_docente(uuid, text, text, boolean, uuid) from public, anon, authenticated;
grant execute on function public.siguiente_legajo(bigint) to service_role;
grant execute on function public.alta_alumno(uuid, text, text, text, bigint, uuid) to service_role;
grant execute on function public.alta_docente(uuid, text, text, boolean, uuid) to service_role;

commit;

-- Verificación rápida después de correr (editor SQL):
--   select tablename, rowsecurity from pg_tables where schemaname = 'public';   -- todas en true
--   Asesor de seguridad: Supabase → Advisors → Security. Debe quedar sin alertas críticas.
