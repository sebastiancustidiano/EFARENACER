-- 009_consultas.sql · Aula Virtual EFA Renacer · 29/11/2026
-- Consultas del alumno al profe desde la app (sobre todo durante la estadía).
--   · Una consulta = un hilo entre UN alumno y el docente de UNA materia (opcionalmente sobre una clase).
--   · La ven solo ese alumno y el docente de la materia (y el admin). Nunca otros alumnos.
--   · Los mensajes no se editan ni se borran (historial); se auditan.
--   · Límite anti-abuso: 30 mensajes por alumno cada 24 h.

create table public.consultas (
  id            bigint generated always as identity primary key,
  dictado_id    bigint not null references public.dictados(id) on delete restrict,
  alumno_id     bigint not null references public.alumnos(id) on delete restrict,
  clase_id      bigint references public.clases(id) on delete restrict,
  asunto        text   not null check (length(trim(asunto)) between 1 and 120),
  creada_en     timestamptz not null default now(),
  ultima_en     timestamptz not null default now(),
  ultimo_autor  text   not null default 'alumno' check (ultimo_autor in ('alumno','docente')),
  leida_alumno  boolean not null default true,
  leida_docente boolean not null default false
);

create table public.mensajes_consulta (
  id          bigint generated always as identity primary key,
  consulta_id bigint not null references public.consultas(id) on delete restrict,
  autor       text   not null check (autor in ('alumno','docente')),
  docente_id  bigint references public.docentes(id) on delete restrict,
  texto       text   not null check (length(trim(texto)) between 1 and 1500),
  creado_en   timestamptz not null default now(),
  check ((autor = 'docente') = (docente_id is not null))
);

create index on public.consultas (dictado_id, ultima_en desc);
create index on public.consultas (alumno_id, ultima_en desc);
create index on public.mensajes_consulta (consulta_id, creado_en);

-- El alumno actual, activo y regular en el curso de la materia
create or replace function priv.alumno_regular_en(p_dictado bigint) returns bigint
language sql stable security definer set search_path = '' as $$
  select a.id from public.alumnos a
  join public.inscripciones i on i.alumno_id = a.id and i.estado = 'regular'
  join public.dictados d on d.curso_id = i.curso_id
  join public.perfiles p on p.user_id = a.user_id and p.activo
  where a.user_id = auth.uid() and a.activo and d.id = p_dictado;
$$;

create or replace function priv.limite_mensajes(p_alumno bigint) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select count(*) from public.mensajes_consulta m join public.consultas c on c.id = m.consulta_id
      where c.alumno_id = p_alumno and m.autor = 'alumno' and m.creado_en > now() - interval '24 hours') >= 30 then
    raise exception 'Llegaste al límite de 30 mensajes por día. Probá mañana o consultá en el próximo encuentro.';
  end if;
end $$;

create or replace function public.nueva_consulta(p_dictado bigint, p_asunto text, p_texto text, p_clase bigint default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_alumno bigint := priv.alumno_regular_en(p_dictado); v_id bigint;
begin
  if v_alumno is null then raise exception 'Solo los alumnos del curso pueden consultar en esta materia'; end if;
  if p_clase is not null and not exists (select 1 from public.clases where id = p_clase and dictado_id = p_dictado)
     or p_clase is not null and not priv.clase_visible_alumno(p_clase) then
    raise exception 'Clase no disponible';
  end if;
  if length(trim(coalesce(p_texto, ''))) = 0 then raise exception 'Escribí tu consulta'; end if;
  perform priv.limite_mensajes(v_alumno);
  insert into public.consultas (dictado_id, alumno_id, clase_id, asunto)
  values (p_dictado, v_alumno, p_clase, left(trim(coalesce(nullif(trim(p_asunto), ''), p_texto)), 120)) returning id into v_id;
  insert into public.mensajes_consulta (consulta_id, autor, texto) values (v_id, 'alumno', trim(p_texto));
  return v_id;
end $$;

create or replace function public.responder_consulta(p_consulta bigint, p_texto text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare c record; v_doc bigint; v_id bigint;
begin
  select * into c from public.consultas where id = p_consulta;
  if c.id is null then raise exception 'Consulta no disponible'; end if;
  if length(trim(coalesce(p_texto, ''))) = 0 then raise exception 'Escribí un mensaje'; end if;
  if priv.dicta(c.dictado_id) then
    v_doc := priv.mi_docente_id();
    insert into public.mensajes_consulta (consulta_id, autor, docente_id, texto) values (p_consulta, 'docente', v_doc, trim(p_texto)) returning id into v_id;
    update public.consultas set ultima_en = now(), ultimo_autor = 'docente', leida_alumno = false, leida_docente = true where id = p_consulta;
  elsif priv.alumno_regular_en(c.dictado_id) = c.alumno_id then
    perform priv.limite_mensajes(c.alumno_id);
    insert into public.mensajes_consulta (consulta_id, autor, texto) values (p_consulta, 'alumno', trim(p_texto)) returning id into v_id;
    update public.consultas set ultima_en = now(), ultimo_autor = 'alumno', leida_alumno = true, leida_docente = false where id = p_consulta;
  else
    raise exception 'Consulta no disponible';
  end if;
  return v_id;
end $$;

create or replace function public.marcar_consulta_leida(p_consulta bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare c record;
begin
  select * into c from public.consultas where id = p_consulta;
  if c.id is null then return; end if;
  if priv.dicta(c.dictado_id) then update public.consultas set leida_docente = true where id = p_consulta and not leida_docente;
  elsif c.alumno_id = priv.mi_alumno_id() then update public.consultas set leida_alumno = true where id = p_consulta and not leida_alumno;
  end if;
end $$;

create or replace function priv.mensajes_solo_agregan() returns trigger
language plpgsql set search_path = '' as $$
begin raise exception 'Los mensajes no se modifican ni se borran'; end $$;
create trigger mensajes_consulta_bloqueo before update or delete on public.mensajes_consulta
  for each row execute function priv.mensajes_solo_agregan();
create trigger consultas_no_se_borran before delete on public.consultas
  for each row execute function priv.mensajes_solo_agregan();
create trigger consultas_inmutables before update on public.consultas
  for each row execute function priv.inmutables('dictado_id','alumno_id','clase_id','asunto','creada_en');
create trigger consultas_auditoria after insert or delete on public.consultas
  for each row execute function priv.auditar();
create trigger mensajes_consulta_auditoria after insert or update or delete on public.mensajes_consulta
  for each row execute function priv.auditar();

revoke all on public.consultas, public.mensajes_consulta from anon;
revoke insert, update, delete, truncate, references, trigger on public.consultas, public.mensajes_consulta from authenticated;
alter table public.consultas         enable row level security;
alter table public.mensajes_consulta enable row level security;

create policy consultas_leer on public.consultas for select to authenticated
  using (alumno_id = (select priv.mi_alumno_id()) or priv.dicta(dictado_id));
create policy mensajes_consulta_leer on public.mensajes_consulta for select to authenticated
  using (exists (select 1 from public.consultas c where c.id = consulta_id
                 and (c.alumno_id = (select priv.mi_alumno_id()) or priv.dicta(c.dictado_id))));

revoke all on function public.nueva_consulta(bigint, text, text, bigint), public.responder_consulta(bigint, text),
  public.marcar_consulta_leida(bigint) from public, anon;
grant execute on function public.nueva_consulta(bigint, text, text, bigint), public.responder_consulta(bigint, text),
  public.marcar_consulta_leida(bigint) to authenticated;
revoke all on function priv.alumno_regular_en(bigint), priv.limite_mensajes(bigint) from public, anon, authenticated;
