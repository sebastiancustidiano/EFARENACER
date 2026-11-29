-- 003_etapa2a_clases_tareas.sql · Aula Virtual EFA Renacer · v0.1 · 29/11/2026
-- Etapa 2a: clases con material, tarea para la carpeta con foto obligatoria (hasta 3) y devolución docente (visado / rehacer).
-- Bloques C (contenido) y D (entregas). Práctica autocorregida y notas: próximas partes.
-- NO correr sin aprobación del docente.
--
-- Reglas:
--   * El alumno ve solo clases PUBLICADAS de los cursos donde está inscripto; nunca la guía docente.
--   * El alumno no escribe tablas directo: usa funciones (mi_entrega, registrar_foto, quitar_foto, entregar),
--     que controlan dueño, estado, cantidad de fotos y hora del servidor.
--   * Entrega después del vencimiento: se acepta y queda marcada "fuera de término".
--   * Devoluciones: solo se agregan (historial completo). Visada o "rehacer" (vuelve a abrir la entrega).
--   * Archivos en buckets PRIVADOS: material/<dictado>/<clase>/… y carpetas/<usuario>/<entrega>/…

-- =====================================================================
-- C. Contenido
-- =====================================================================
create table public.clases (
  id           bigint generated always as identity primary key,
  dictado_id   bigint not null references public.dictados(id) on delete restrict,
  numero       int    not null check (numero > 0),
  fecha        date,
  titulo       text   not null check (length(trim(titulo)) > 0),
  tema         text,
  objetivos    text,
  contenido    text   not null default '',              -- markdown simple: lectura de la clase
  estado       text   not null default 'borrador' check (estado in ('borrador','publicada')),
  publicada_en timestamptz,
  unique (dictado_id, numero)
);

create table public.recursos (
  id           bigint generated always as identity primary key,
  clase_id     bigint not null references public.clases(id) on delete restrict,
  tipo         text   not null check (tipo in ('apunte','guia_docente','presentacion','otro')),
  titulo       text   not null,
  ruta         text   not null unique,                    -- ruta en el bucket "material"
  peso         int,
  solo_docente boolean generated always as (tipo = 'guia_docente') stored,
  orden        smallint not null default 1,
  subido_en    timestamptz not null default now()
);

create table public.actividades (
  id        bigint generated always as identity primary key,
  clase_id  bigint not null references public.clases(id) on delete restrict,
  tipo      text   not null default 'tarea_carpeta' check (tipo in ('tarea_carpeta')),
  titulo    text   not null,
  consigna  text   not null,                               -- markdown simple
  fotos_max smallint not null default 3 check (fotos_max between 1 and 3),
  vence_en  timestamptz,
  orden     smallint not null default 1
);

-- =====================================================================
-- D. Entregas
-- =====================================================================
create table public.entregas (
  id                bigint generated always as identity primary key,
  actividad_id      bigint not null references public.actividades(id) on delete restrict,
  alumno_id         bigint not null references public.alumnos(id) on delete restrict,
  estado            text   not null default 'borrador' check (estado in ('borrador','entregada','rehacer','visada')),
  comentario_alumno text   check (length(comentario_alumno) <= 500),
  entregada_en      timestamptz,                          -- la pone el servidor
  fuera_de_termino  boolean not null default false,
  actualizada_en    timestamptz not null default now(),
  unique (actividad_id, alumno_id)
);

create table public.entrega_fotos (
  id        bigint generated always as identity primary key,
  entrega_id bigint not null references public.entregas(id) on delete restrict,
  ruta      text   not null unique,                        -- ruta en el bucket "carpetas"
  peso      int,
  subida_en timestamptz not null default now()
);

create table public.devoluciones (
  id         bigint generated always as identity primary key,
  entrega_id bigint not null references public.entregas(id) on delete restrict,
  docente_id bigint not null references public.docentes(id) on delete restrict,
  resultado  text   not null check (resultado in ('visada','rehacer')),
  comentario text   check (length(comentario) <= 1000),
  fecha      timestamptz not null default now()
);

create index on public.clases (dictado_id);
create index on public.recursos (clase_id);
create index on public.actividades (clase_id);
create index on public.entregas (alumno_id);
create index on public.entrega_fotos (entrega_id);
create index on public.devoluciones (entrega_id);
create index on public.devoluciones (docente_id);

-- =====================================================================
-- Funciones de seguridad
-- =====================================================================
-- ¿El docente actual dicta este dictado? (el admin, todos)
create or replace function priv.dicta(d_id bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select priv.es_admin() or exists (
    select 1 from public.dictados d where d.id = d_id and d.docente_id = priv.mi_docente_id());
$$;

create or replace function priv.dicta_clase(c_id bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select priv.dicta((select dictado_id from public.clases where id = c_id));
$$;

-- ¿El alumno actual puede ver esta clase? (publicada y de un curso donde está inscripto)
create or replace function priv.clase_visible_alumno(c_id bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.clases c join public.dictados d on d.id = c.dictado_id
    where c.id = c_id and c.estado = 'publicada' and d.curso_id in (select priv.mis_cursos_alumno()));
$$;

create or replace function priv.dicta_entrega(e_id bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select priv.dicta_clase((select a.clase_id from public.entregas e join public.actividades a on a.id = e.actividad_id where e.id = e_id));
$$;

-- Entrega propia y todavía editable (borrador o devuelta para rehacer)
create or replace function priv.entrega_editable(e_id bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.entregas e
    where e.id = e_id and e.alumno_id = priv.mi_alumno_id() and e.estado in ('borrador','rehacer'));
$$;

revoke all on all functions in schema priv from public, anon;
grant execute on all functions in schema priv to authenticated, service_role;

-- =====================================================================
-- Funciones para el alumno (RPC). Controlan todo en el servidor.
-- =====================================================================
-- Devuelve la entrega del alumno para una actividad; la crea en borrador si no existe.
create or replace function public.mi_entrega(p_actividad bigint) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_alumno bigint := priv.mi_alumno_id(); v_clase bigint; v_id bigint;
begin
  if v_alumno is null then raise exception 'Solo para alumnos'; end if;
  select clase_id into v_clase from public.actividades where id = p_actividad;
  if v_clase is null or not priv.clase_visible_alumno(v_clase) then raise exception 'Actividad no disponible'; end if;
  select id into v_id from public.entregas where actividad_id = p_actividad and alumno_id = v_alumno;
  if v_id is null then
    insert into public.entregas (actividad_id, alumno_id) values (p_actividad, v_alumno) returning id into v_id;
  end if;
  return v_id;
end $$;

-- Registra una foto ya subida al bucket "carpetas" en <usuario>/<entrega>/...
create or replace function public.registrar_foto(p_entrega bigint, p_ruta text, p_peso int) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_max int; v_n int; v_id bigint;
begin
  if not priv.entrega_editable(p_entrega) then raise exception 'La entrega no se puede modificar'; end if;
  if p_ruta not like auth.uid()::text || '/' || p_entrega::text || '/%' then raise exception 'Ruta de foto inválida'; end if;
  select a.fotos_max into v_max from public.entregas e join public.actividades a on a.id = e.actividad_id where e.id = p_entrega;
  select count(*) into v_n from public.entrega_fotos where entrega_id = p_entrega;
  if v_n >= v_max then raise exception 'Ya subiste el máximo de % fotos', v_max; end if;
  insert into public.entrega_fotos (entrega_id, ruta, peso) values (p_entrega, p_ruta, p_peso) returning id into v_id;
  update public.entregas set actualizada_en = now() where id = p_entrega;
  return v_id;
end $$;

-- Quita una foto de una entrega editable. Devuelve la ruta para borrar el archivo del bucket.
create or replace function public.quitar_foto(p_foto bigint) returns text
language plpgsql security definer set search_path = '' as $$
declare v_entrega bigint; v_ruta text;
begin
  select entrega_id, ruta into v_entrega, v_ruta from public.entrega_fotos where id = p_foto;
  if v_entrega is null or not priv.entrega_editable(v_entrega) then raise exception 'La foto no se puede quitar'; end if;
  delete from public.entrega_fotos where id = p_foto;
  update public.entregas set actualizada_en = now() where id = v_entrega;
  return v_ruta;
end $$;

-- Entrega la tarea: exige al menos una foto; la hora la pone el servidor.
create or replace function public.entregar(p_entrega bigint, p_comentario text default null) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare v_vence timestamptz; v_ahora timestamptz := now();
begin
  if not priv.entrega_editable(p_entrega) then raise exception 'La entrega no se puede modificar'; end if;
  if not exists (select 1 from public.entrega_fotos where entrega_id = p_entrega) then
    raise exception 'Para entregar tenés que subir al menos una foto de tu carpeta';
  end if;
  select a.vence_en into v_vence from public.entregas e join public.actividades a on a.id = e.actividad_id where e.id = p_entrega;
  update public.entregas
     set estado = 'entregada', entregada_en = v_ahora, actualizada_en = v_ahora,
         fuera_de_termino = (v_vence is not null and v_ahora > v_vence),
         comentario_alumno = nullif(trim(coalesce(p_comentario, '')), '')
   where id = p_entrega;
  return v_ahora;
end $$;

-- =====================================================================
-- Función para el docente: devolución (visado o rehacer)
-- =====================================================================
create or replace function public.devolver(p_entrega bigint, p_resultado text, p_comentario text default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_doc bigint := priv.mi_docente_id(); v_id bigint;
begin
  if v_doc is null or not priv.dicta_entrega(p_entrega) then raise exception 'Solo el docente de la materia puede corregir'; end if;
  if p_resultado not in ('visada','rehacer') then raise exception 'Resultado inválido'; end if;
  if not exists (select 1 from public.entregas where id = p_entrega and estado = 'entregada') then
    raise exception 'Solo se corrigen entregas que el alumno ya entregó';
  end if;
  insert into public.devoluciones (entrega_id, docente_id, resultado, comentario)
  values (p_entrega, v_doc, p_resultado, nullif(trim(coalesce(p_comentario, '')), '')) returning id into v_id;
  update public.entregas set estado = p_resultado, actualizada_en = now() where id = p_entrega;
  return v_id;
end $$;

revoke all on function public.mi_entrega(bigint) from public, anon;
revoke all on function public.registrar_foto(bigint, text, int) from public, anon;
revoke all on function public.quitar_foto(bigint) from public, anon;
revoke all on function public.entregar(bigint, text) from public, anon;
revoke all on function public.devolver(bigint, text, text) from public, anon;
grant execute on function public.mi_entrega(bigint), public.registrar_foto(bigint, text, int), public.quitar_foto(bigint),
  public.entregar(bigint, text), public.devolver(bigint, text, text) to authenticated;

-- =====================================================================
-- Integridad y auditoría
-- =====================================================================
create or replace function priv.solo_agrega() returns trigger
language plpgsql set search_path = '' as $$
begin raise exception 'Las devoluciones no se modifican ni se borran: se agrega una nueva'; end $$;
create trigger devoluciones_bloqueo before update or delete on public.devoluciones
  for each row execute function priv.solo_agrega();

create trigger clases_inmutables      before update on public.clases      for each row execute function priv.inmutables('dictado_id');
create trigger actividades_inmutables before update on public.actividades for each row execute function priv.inmutables('clase_id');
create trigger entregas_inmutables    before update on public.entregas    for each row execute function priv.inmutables('actividad_id','alumno_id');

-- Fecha de publicación automática
create or replace function priv.clase_publicada() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.estado = 'publicada' and (tg_op = 'INSERT' or old.estado is distinct from 'publicada') then
    new.publicada_en := now();
  end if;
  return new;
end $$;
create trigger clases_publicada before insert or update on public.clases
  for each row execute function priv.clase_publicada();

do $$
declare t text;
begin
  foreach t in array array['clases','recursos','actividades','entregas','devoluciones'] loop
    execute format('create trigger %I after insert or update or delete on public.%I
                    for each row execute function priv.auditar()', t || '_auditoria', t);
  end loop;
end $$;

-- =====================================================================
-- Permisos de tabla y RLS
-- =====================================================================
revoke all on public.clases, public.recursos, public.actividades, public.entregas, public.entrega_fotos, public.devoluciones from anon;
revoke truncate, references, trigger on public.clases, public.recursos, public.actividades, public.entregas, public.entrega_fotos, public.devoluciones from authenticated;
-- Entregas, fotos y devoluciones: solo por funciones
revoke insert, update, delete on public.entregas, public.entrega_fotos, public.devoluciones from authenticated;

alter table public.clases        enable row level security;
alter table public.recursos      enable row level security;
alter table public.actividades   enable row level security;
alter table public.entregas      enable row level security;
alter table public.entrega_fotos enable row level security;
alter table public.devoluciones  enable row level security;

create policy clases_leer   on public.clases for select to authenticated
  using (priv.dicta(dictado_id) or priv.clase_visible_alumno(id));
create policy clases_alta   on public.clases for insert to authenticated with check (priv.dicta(dictado_id));
create policy clases_editar on public.clases for update to authenticated using (priv.dicta(dictado_id)) with check (priv.dicta(dictado_id));
create policy clases_borrar on public.clases for delete to authenticated using (priv.dicta(dictado_id) and estado = 'borrador');

create policy recursos_leer   on public.recursos for select to authenticated
  using (priv.dicta_clase(clase_id) or (not solo_docente and priv.clase_visible_alumno(clase_id)));
create policy recursos_alta   on public.recursos for insert to authenticated with check (priv.dicta_clase(clase_id));
create policy recursos_borrar on public.recursos for delete to authenticated using (priv.dicta_clase(clase_id));

create policy actividades_leer   on public.actividades for select to authenticated
  using (priv.dicta_clase(clase_id) or priv.clase_visible_alumno(clase_id));
create policy actividades_alta   on public.actividades for insert to authenticated with check (priv.dicta_clase(clase_id));
create policy actividades_editar on public.actividades for update to authenticated
  using (priv.dicta_clase(clase_id)) with check (priv.dicta_clase(clase_id));

create policy entregas_leer on public.entregas for select to authenticated
  using (alumno_id = (select priv.mi_alumno_id()) or priv.dicta_entrega(id));
create policy fotos_leer on public.entrega_fotos for select to authenticated
  using (exists (select 1 from public.entregas e where e.id = entrega_id
                 and (e.alumno_id = (select priv.mi_alumno_id()) or priv.dicta_entrega(e.id))));
create policy devoluciones_leer on public.devoluciones for select to authenticated
  using (exists (select 1 from public.entregas e where e.id = entrega_id
                 and (e.alumno_id = (select priv.mi_alumno_id()) or priv.dicta_entrega(e.id))));

-- =====================================================================
-- Storage: buckets privados y sus reglas
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('material', 'material', false, 20971520, array['application/pdf','image/jpeg','image/png','image/webp','text/html']),
  ('carpetas', 'carpetas', false, 3145728,  array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

-- material/<dictado_id>/<clase_id>/<archivo>
create policy material_leer on storage.objects for select to authenticated
  using (bucket_id = 'material' and (
    priv.dicta(((storage.foldername(name))[1])::bigint)
    or exists (select 1 from public.recursos r where r.ruta = name and not r.solo_docente and priv.clase_visible_alumno(r.clase_id))));
create policy material_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'material' and priv.dicta(((storage.foldername(name))[1])::bigint)
              and priv.dicta_clase(((storage.foldername(name))[2])::bigint));
create policy material_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'material' and priv.dicta(((storage.foldername(name))[1])::bigint));

-- carpetas/<user_id>/<entrega_id>/<archivo>
create policy carpetas_leer on storage.objects for select to authenticated
  using (bucket_id = 'carpetas' and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or priv.dicta_entrega(((storage.foldername(name))[2])::bigint)));
create policy carpetas_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'carpetas' and (storage.foldername(name))[1] = (select auth.uid())::text
              and priv.entrega_editable(((storage.foldername(name))[2])::bigint));
create policy carpetas_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'carpetas' and (storage.foldername(name))[1] = (select auth.uid())::text
         and priv.entrega_editable(((storage.foldername(name))[2])::bigint));
