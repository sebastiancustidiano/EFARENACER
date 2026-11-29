-- 005_practica_y_notas.sql · Aula Virtual EFA Renacer · v0.1 · 29/11/2026
-- Etapa 2b + 2c: práctica autocorregida (opción múltiple, verdadero/falso, respuesta corta) y notas por cuatrimestre.
-- NO correr sin aprobación del docente.
--
-- Práctica:
--   * La respuesta correcta y la explicación viven en items_clave: el alumno nunca las lee antes de responder.
--   * La corrección la hace el servidor (rendir_practica). Intentos ilimitados o con máximo.
--   * El docente elige en cada práctica si cuenta para la nota (cuenta_nota). Si cuenta, vale el MEJOR intento
--     y entra en el promedio de "Trabajo" del cuatrimestre indicado.
-- Notas (planilla oficial):
--   * Por cuatrimestre: Carpeta (completitud 0-6 sugerida por visados + prolijidad 0-4, mínimo 1), Examen, Trabajo
--     (promedio de trabajos cargados a mano + prácticas que cuentan). Nota = promedio simple (2 decimales);
--     Promedio del cuatrimestre = redondeo al entero, desde ,50 sube. Promedio Términos = promedio de los dos enteros.
--   * Toda nota se agrega con autor y fecha; corregir = agregar una nueva (historial completo).
--   * El alumno ve sus notas de un cuatrimestre solo cuando el docente lo publica.
--   * La nota definitiva la decide el docente; la planilla marca a quienes no llegan a 7.

-- =====================================================================
-- Práctica autocorregida
-- =====================================================================
alter table public.actividades drop constraint actividades_tipo_check;
alter table public.actividades add constraint actividades_tipo_check check (tipo in ('tarea_carpeta','practica'));
alter table public.actividades
  add column cuenta_nota        boolean  not null default false,
  add column intentos_max       smallint check (intentos_max is null or intentos_max between 1 and 20),
  add column mostrar_correccion boolean  not null default true,
  add column periodo_id         bigint   references public.periodos(id) on delete restrict;
alter table public.actividades add constraint actividades_cuenta_nota_check
  check (not cuenta_nota or (tipo = 'practica' and periodo_id is not null));

create table public.items (
  id           bigint generated always as identity primary key,
  actividad_id bigint   not null references public.actividades(id) on delete restrict,
  orden        smallint not null,
  tipo         text     not null check (tipo in ('opcion','vf','corta')),
  enunciado    text     not null,
  opciones     jsonb,                                   -- solo 'opcion': ["texto a", "texto b", ...]
  puntaje      smallint not null default 1 check (puntaje > 0),
  unique (actividad_id, orden),
  check (tipo <> 'opcion' or (jsonb_typeof(opciones) = 'array' and jsonb_array_length(opciones) between 2 and 6))
);

-- SOLO docente y servidor. opcion: índice (0, 1, …); vf: true/false; corta: ["respuesta", "variante aceptada", …]
create table public.items_clave (
  item_id     bigint primary key references public.items(id) on delete restrict,
  correcta    jsonb  not null,
  explicacion text
);

create table public.intentos (
  id           bigint generated always as identity primary key,
  actividad_id bigint       not null references public.actividades(id) on delete restrict,
  alumno_id    bigint       not null references public.alumnos(id) on delete restrict,
  numero       smallint     not null,
  entregado_en timestamptz  not null default now(),
  puntaje      numeric(6,2) not null,
  puntaje_max  numeric(6,2) not null,
  nota         numeric(4,2) not null,
  unique (actividad_id, alumno_id, numero)
);

create table public.respuestas_intento (
  intento_id bigint  not null references public.intentos(id) on delete restrict,
  item_id    bigint  not null references public.items(id) on delete restrict,
  valor      jsonb,
  correcta   boolean not null,
  primary key (intento_id, item_id)
);

create index on public.items (actividad_id);
create index on public.intentos (alumno_id);
create index on public.respuestas_intento (item_id);
create index on public.actividades (periodo_id);

-- =====================================================================
-- Notas
-- =====================================================================
create table public.trabajos_calificables (
  id         bigint generated always as identity primary key,
  dictado_id bigint not null references public.dictados(id) on delete restrict,
  periodo_id bigint not null references public.periodos(id) on delete restrict,
  titulo     text   not null check (length(trim(titulo)) > 0),
  creado_en  timestamptz not null default now(),
  unique (dictado_id, periodo_id, titulo)
);

create table public.notas_trabajo (
  id         bigint generated always as identity primary key,
  trabajo_id bigint not null references public.trabajos_calificables(id) on delete restrict,
  alumno_id  bigint not null references public.alumnos(id) on delete restrict,
  nota       numeric(4,2) check (nota between 1 and 10),   -- null = se borró la nota
  docente_id bigint not null references public.docentes(id) on delete restrict,
  fecha      timestamptz not null default now()
);

create table public.notas_periodo (
  id                  bigint generated always as identity primary key,
  dictado_id          bigint not null references public.dictados(id) on delete restrict,
  periodo_id          bigint not null references public.periodos(id) on delete restrict,
  alumno_id           bigint not null references public.alumnos(id) on delete restrict,
  carpeta_completitud numeric(3,1) check (carpeta_completitud between 0 and 6),
  carpeta_prolijidad  numeric(3,1) check (carpeta_prolijidad between 0 and 4),
  examen              numeric(4,2) check (examen between 1 and 10),
  observacion         text check (length(observacion) <= 500),
  docente_id          bigint not null references public.docentes(id) on delete restrict,
  fecha               timestamptz not null default now()
);

create table public.examenes_finales (
  id         bigint generated always as identity primary key,
  dictado_id bigint not null references public.dictados(id) on delete restrict,
  alumno_id  bigint not null references public.alumnos(id) on delete restrict,
  instancia  text   not null check (instancia in ('diciembre','marzo')),
  nota       numeric(4,2) check (nota between 1 and 10),
  docente_id bigint not null references public.docentes(id) on delete restrict,
  fecha      timestamptz not null default now()
);

create table public.publicaciones_notas (
  dictado_id bigint not null references public.dictados(id) on delete restrict,
  periodo_id bigint not null references public.periodos(id) on delete restrict,
  publicada  boolean not null default false,
  fecha      timestamptz not null default now(),
  primary key (dictado_id, periodo_id)
);

create index on public.notas_trabajo (trabajo_id, alumno_id, fecha desc);
create index on public.notas_periodo (dictado_id, periodo_id, alumno_id, fecha desc);
create index on public.examenes_finales (dictado_id, alumno_id, instancia, fecha desc);

-- =====================================================================
-- Funciones auxiliares
-- =====================================================================
create or replace function priv.normalizar(t text) returns text
language sql immutable set search_path = '' as $$
  select lower(trim(regexp_replace(translate(coalesce(t, ''), 'ÁÉÍÓÚÜáéíóúü', 'AEIOUUaeiouu'), '\s+', ' ', 'g')));
$$;

create or replace function priv.dicta_actividad(a_id bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select priv.dicta_clase((select clase_id from public.actividades where id = a_id));
$$;

create or replace function priv.actividad_visible_alumno(a_id bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select priv.clase_visible_alumno((select clase_id from public.actividades where id = a_id));
$$;

-- Cuatrimestre al que pertenece una actividad: el indicado, o el que contiene la fecha de la clase.
create or replace function priv.periodo_de_actividad(a_id bigint) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(a.periodo_id, (
    select p.id from public.periodos p
    join public.dictados d on d.id = c.dictado_id
    join public.cursos cu on cu.id = d.curso_id
    where p.ciclo_id = cu.ciclo_id
      and coalesce(c.fecha, c.publicada_en::date) between p.fecha_inicio and p.fecha_fin
    limit 1))
  from public.actividades a join public.clases c on c.id = a.clase_id
  where a.id = a_id;
$$;

revoke all on all functions in schema priv from public, anon;
grant execute on all functions in schema priv to authenticated, service_role;

-- =====================================================================
-- Práctica: rendir (corrige en el servidor) y ver un intento
-- =====================================================================
create or replace function public.rendir_practica(p_actividad bigint, p_respuestas jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_alumno bigint := priv.mi_alumno_id();
  a record; it record;
  v_n int; v_intento bigint; v_puntaje numeric := 0; v_max numeric := 0; v_ok boolean; v_valor jsonb;
  v_detalle jsonb := '[]'::jsonb; v_nota numeric;
begin
  if v_alumno is null then raise exception 'Solo para alumnos'; end if;
  select * into a from public.actividades where id = p_actividad;
  if a.id is null or a.tipo <> 'practica' or not priv.actividad_visible_alumno(p_actividad) then
    raise exception 'Práctica no disponible';
  end if;
  select count(*) into v_n from public.intentos where actividad_id = p_actividad and alumno_id = v_alumno;
  if a.intentos_max is not null and v_n >= a.intentos_max then
    raise exception 'Ya usaste los % intentos de esta práctica', a.intentos_max;
  end if;
  if a.vence_en is not null and now() > a.vence_en and a.cuenta_nota then
    raise exception 'La práctica ya venció';
  end if;
  -- 1) Corrige todo en memoria
  for it in select i.*, k.correcta, k.explicacion from public.items i
            join public.items_clave k on k.item_id = i.id
            where i.actividad_id = p_actividad order by i.orden loop
    v_valor := p_respuestas -> (it.id::text);
    v_ok := coalesce(case it.tipo
      when 'opcion' then jsonb_typeof(v_valor) = 'number' and v_valor = it.correcta
      when 'vf'     then jsonb_typeof(v_valor) = 'boolean' and v_valor = it.correcta
      when 'corta'  then jsonb_typeof(v_valor) = 'string' and exists (
                           select 1 from jsonb_array_elements_text(it.correcta) r
                           where priv.normalizar(r) = priv.normalizar(v_valor #>> '{}'))
    end, false);
    v_max := v_max + it.puntaje;
    if v_ok then v_puntaje := v_puntaje + it.puntaje; end if;
    v_detalle := v_detalle || jsonb_build_object('item_id', it.id, 'valor', v_valor, 'correcta', v_ok,
      'respuesta_correcta', case when a.mostrar_correccion then case it.tipo when 'corta' then it.correcta -> 0 else it.correcta end end,
      'explicacion', case when a.mostrar_correccion then it.explicacion end);
  end loop;
  if v_max = 0 then raise exception 'La práctica no tiene preguntas'; end if;
  v_nota := greatest(1, round(10 * v_puntaje / v_max, 2));

  -- 2) Guarda el intento (no se modifica nunca) y sus respuestas
  insert into public.intentos (actividad_id, alumno_id, numero, puntaje, puntaje_max, nota)
  values (p_actividad, v_alumno, v_n + 1, v_puntaje, v_max, v_nota) returning id into v_intento;
  insert into public.respuestas_intento (intento_id, item_id, valor, correcta)
  select v_intento, (d ->> 'item_id')::bigint, d -> 'valor', (d ->> 'correcta')::boolean from jsonb_array_elements(v_detalle) d;
  v_detalle := (select coalesce(jsonb_agg(d - 'valor'), '[]'::jsonb) from jsonb_array_elements(v_detalle) d);

  return jsonb_build_object('intento_id', v_intento, 'numero', v_n + 1, 'puntaje', v_puntaje, 'puntaje_max', v_max,
    'nota', v_nota, 'quedan', case when a.intentos_max is null then null else a.intentos_max - v_n - 1 end,
    'detalle', v_detalle);
end $$;

-- Detalle de un intento propio (o de un alumno del docente), con correcciones si la práctica las muestra.
create or replace function public.detalle_intento(p_intento bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v record; v_mostrar boolean;
begin
  select i.*, a.mostrar_correccion into v from public.intentos i join public.actividades a on a.id = i.actividad_id where i.id = p_intento;
  if v.id is null or not (v.alumno_id = priv.mi_alumno_id() or priv.dicta_actividad(v.actividad_id)) then
    raise exception 'Intento no disponible';
  end if;
  v_mostrar := v.mostrar_correccion or priv.dicta_actividad(v.actividad_id);
  return jsonb_build_object('intento_id', v.id, 'numero', v.numero, 'puntaje', v.puntaje, 'puntaje_max', v.puntaje_max, 'nota', v.nota,
    'detalle', (select coalesce(jsonb_agg(jsonb_build_object('item_id', r.item_id, 'valor', r.valor, 'correcta', r.correcta,
        'respuesta_correcta', case when v_mostrar then case it.tipo when 'corta' then k.correcta -> 0 else k.correcta end end,
        'explicacion', case when v_mostrar then k.explicacion end) order by it.orden), '[]'::jsonb)
      from public.respuestas_intento r join public.items it on it.id = r.item_id join public.items_clave k on k.item_id = it.id
      where r.intento_id = v.id));
end $$;

-- =====================================================================
-- Notas: carga (docente) y lectura (planilla docente / mis notas)
-- =====================================================================
create or replace function priv.docente_del_dictado(p_dictado bigint) returns bigint
language plpgsql stable security definer set search_path = '' as $$
declare v_doc bigint := priv.mi_docente_id();
begin
  if v_doc is null or not priv.dicta(p_dictado) then raise exception 'Solo el docente de la materia puede cargar notas'; end if;
  return v_doc;
end $$;

create or replace function priv.alumno_del_dictado(p_dictado bigint, p_alumno bigint) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.inscripciones i join public.dictados d on d.curso_id = i.curso_id
                 where d.id = p_dictado and i.alumno_id = p_alumno) then
    raise exception 'El alumno no está en este curso';
  end if;
end $$;

-- Guarda la nota del cuatrimestre de un alumno (agrega una fila; la última vale). Campos null = sin cargar.
create or replace function public.guardar_nota_periodo(p_dictado bigint, p_periodo bigint, p_alumno bigint,
  p_completitud numeric, p_prolijidad numeric, p_examen numeric, p_observacion text default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_doc bigint := priv.docente_del_dictado(p_dictado); v_id bigint;
begin
  perform priv.alumno_del_dictado(p_dictado, p_alumno);
  if not exists (select 1 from public.periodos p join public.cursos c on c.ciclo_id = p.ciclo_id join public.dictados d on d.curso_id = c.id
                 where p.id = p_periodo and d.id = p_dictado) then raise exception 'Cuatrimestre inválido'; end if;
  insert into public.notas_periodo (dictado_id, periodo_id, alumno_id, carpeta_completitud, carpeta_prolijidad, examen, observacion, docente_id)
  values (p_dictado, p_periodo, p_alumno, p_completitud, p_prolijidad, p_examen, nullif(trim(coalesce(p_observacion, '')), ''), v_doc)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.crear_trabajo(p_dictado bigint, p_periodo bigint, p_titulo text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  perform priv.docente_del_dictado(p_dictado);
  insert into public.trabajos_calificables (dictado_id, periodo_id, titulo) values (p_dictado, p_periodo, trim(p_titulo)) returning id into v_id;
  return v_id;
end $$;

create or replace function public.guardar_nota_trabajo(p_trabajo bigint, p_alumno bigint, p_nota numeric) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_dictado bigint; v_doc bigint; v_id bigint;
begin
  select dictado_id into v_dictado from public.trabajos_calificables where id = p_trabajo;
  v_doc := priv.docente_del_dictado(v_dictado);
  perform priv.alumno_del_dictado(v_dictado, p_alumno);
  insert into public.notas_trabajo (trabajo_id, alumno_id, nota, docente_id) values (p_trabajo, p_alumno, p_nota, v_doc) returning id into v_id;
  return v_id;
end $$;

create or replace function public.guardar_examen_final(p_dictado bigint, p_alumno bigint, p_instancia text, p_nota numeric) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_doc bigint := priv.docente_del_dictado(p_dictado); v_id bigint;
begin
  perform priv.alumno_del_dictado(p_dictado, p_alumno);
  insert into public.examenes_finales (dictado_id, alumno_id, instancia, nota, docente_id) values (p_dictado, p_alumno, p_instancia, p_nota, v_doc) returning id into v_id;
  return v_id;
end $$;

create or replace function public.publicar_notas(p_dictado bigint, p_periodo bigint, p_publicar boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform priv.docente_del_dictado(p_dictado);
  insert into public.publicaciones_notas (dictado_id, periodo_id, publicada) values (p_dictado, p_periodo, p_publicar)
  on conflict (dictado_id, periodo_id) do update set publicada = excluded.publicada, fecha = now();
end $$;

-- Cálculo de la planilla de un cuatrimestre (una fila por alumno regular del curso).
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
    where c.dictado_id = p_dictado and c.estado = 'publicada' and ac.tipo = 'tarea_carpeta'
      and priv.periodo_de_actividad(ac.id) = p_periodo
  ), np as (
    select distinct on (n.alumno_id) n.* from public.notas_periodo n
    where n.dictado_id = p_dictado and n.periodo_id = p_periodo order by n.alumno_id, n.fecha desc, n.id desc
  ), nt as (
    select distinct on (n.trabajo_id, n.alumno_id) n.alumno_id, t.titulo, n.nota
    from public.notas_trabajo n join public.trabajos_calificables t on t.id = n.trabajo_id
    where t.dictado_id = p_dictado and t.periodo_id = p_periodo order by n.trabajo_id, n.alumno_id, n.fecha desc, n.id desc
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
      case when b.tareas_total > 0 then round(6.0 * b.tareas_visadas / b.tareas_total, 1) end as completitud_sugerida,
      case when b.carpeta_completitud is not null and b.carpeta_prolijidad is not null
           then greatest(1, b.carpeta_completitud + b.carpeta_prolijidad) end as carpeta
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

-- Planilla para el docente.
create or replace function public.planilla(p_dictado bigint, p_periodo bigint)
returns table (alumno_id bigint, legajo text, apellido text, nombre text, foto_ruta text,
  tareas_total int, tareas_visadas int, completitud_sugerida numeric, carpeta_completitud numeric, carpeta_prolijidad numeric,
  carpeta numeric, examen numeric, trabajo numeric, trabajos jsonb, nota numeric, promedio int, observacion text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform priv.docente_del_dictado(p_dictado);
  return query select * from priv.calcular_planilla(p_dictado, p_periodo);
end $$;

-- Resumen anual para el docente: promedios de los dos cuatrimestres, Promedio Términos y exámenes.
create or replace function public.planilla_anual(p_dictado bigint)
returns table (alumno_id bigint, legajo text, apellido text, nombre text, prom1 int, prom2 int,
  promedio_terminos numeric, llega boolean, diciembre numeric, marzo numeric)
language plpgsql stable security definer set search_path = '' as $$
declare v_p1 bigint; v_p2 bigint;
begin
  perform priv.docente_del_dictado(p_dictado);
  select p.id into v_p1 from public.periodos p join public.cursos c on c.ciclo_id = p.ciclo_id join public.dictados d on d.curso_id = c.id where d.id = p_dictado and p.orden = 1;
  select p.id into v_p2 from public.periodos p join public.cursos c on c.ciclo_id = p.ciclo_id join public.dictados d on d.curso_id = c.id where d.id = p_dictado and p.orden = 2;
  return query
  with a as (select * from priv.calcular_planilla(p_dictado, v_p1)),
       b as (select * from priv.calcular_planilla(p_dictado, v_p2)),
       ex as (select distinct on (e.alumno_id, e.instancia) e.alumno_id, e.instancia, e.nota from public.examenes_finales e
              where e.dictado_id = p_dictado order by e.alumno_id, e.instancia, e.fecha desc, e.id desc)
  select a.alumno_id, a.legajo, a.apellido, a.nombre, a.promedio, b.promedio,
         case when a.promedio is not null and b.promedio is not null then round((a.promedio + b.promedio) / 2.0, 2) end,
         case when a.promedio is not null and b.promedio is not null then (a.promedio + b.promedio) / 2.0 >= 7 end,
         (select nota from ex where ex.alumno_id = a.alumno_id and instancia = 'diciembre'),
         (select nota from ex where ex.alumno_id = a.alumno_id and instancia = 'marzo')
  from a left join b on b.alumno_id = a.alumno_id order by a.apellido, a.nombre;
end $$;

-- Notas del alumno: solo cuatrimestres publicados.
create or replace function public.mis_notas()
returns table (materia text, periodo text, orden smallint, carpeta numeric, examen numeric, trabajo numeric, trabajos jsonb, nota numeric, promedio int)
language plpgsql stable security definer set search_path = '' as $$
declare v_alumno bigint := priv.mi_alumno_id();
begin
  if v_alumno is null then return; end if;
  return query
  select m.nombre, p.nombre, p.orden, pl.carpeta, pl.examen, pl.trabajo, pl.trabajos, pl.nota, pl.promedio
  from public.inscripciones i
  join public.dictados d on d.curso_id = i.curso_id
  join public.materias m on m.id = d.materia_id
  join public.cursos c on c.id = d.curso_id
  join public.periodos p on p.ciclo_id = c.ciclo_id
  join public.publicaciones_notas pub on pub.dictado_id = d.id and pub.periodo_id = p.id and pub.publicada
  cross join lateral (select * from priv.calcular_planilla(d.id, p.id) x where x.alumno_id = v_alumno) pl
  where i.alumno_id = v_alumno
  order by p.orden;
end $$;

revoke all on function public.rendir_practica(bigint, jsonb), public.detalle_intento(bigint),
  public.guardar_nota_periodo(bigint, bigint, bigint, numeric, numeric, numeric, text), public.crear_trabajo(bigint, bigint, text),
  public.guardar_nota_trabajo(bigint, bigint, numeric), public.guardar_examen_final(bigint, bigint, text, numeric),
  public.publicar_notas(bigint, bigint, boolean), public.planilla(bigint, bigint), public.planilla_anual(bigint), public.mis_notas()
  from public, anon;
grant execute on function public.rendir_practica(bigint, jsonb), public.detalle_intento(bigint),
  public.guardar_nota_periodo(bigint, bigint, bigint, numeric, numeric, numeric, text), public.crear_trabajo(bigint, bigint, text),
  public.guardar_nota_trabajo(bigint, bigint, numeric), public.guardar_examen_final(bigint, bigint, text, numeric),
  public.publicar_notas(bigint, bigint, boolean), public.planilla(bigint, bigint), public.planilla_anual(bigint), public.mis_notas()
  to authenticated;
revoke all on function priv.calcular_planilla(bigint, bigint), priv.docente_del_dictado(bigint), priv.alumno_del_dictado(bigint, bigint)
  from public, anon, authenticated;

-- =====================================================================
-- Integridad, auditoría, permisos y RLS
-- =====================================================================
create or replace function priv.notas_solo_agregan() returns trigger
language plpgsql set search_path = '' as $$
begin raise exception 'Las notas no se modifican ni se borran: se carga una nueva y queda el historial'; end $$;
create trigger notas_trabajo_bloqueo    before update or delete on public.notas_trabajo    for each row execute function priv.notas_solo_agregan();
create trigger notas_periodo_bloqueo    before update or delete on public.notas_periodo    for each row execute function priv.notas_solo_agregan();
create trigger examenes_finales_bloqueo before update or delete on public.examenes_finales for each row execute function priv.notas_solo_agregan();
create trigger intentos_bloqueo         before update or delete on public.intentos         for each row execute function priv.notas_solo_agregan();

do $$
declare t text;
begin
  foreach t in array array['items','items_clave','trabajos_calificables','notas_trabajo','notas_periodo','examenes_finales','publicaciones_notas'] loop
    execute format('create trigger %I after insert or update or delete on public.%I
                    for each row execute function priv.auditar()', t || '_auditoria', t);
  end loop;
end $$;

revoke all on public.items, public.items_clave, public.intentos, public.respuestas_intento, public.trabajos_calificables,
  public.notas_trabajo, public.notas_periodo, public.examenes_finales, public.publicaciones_notas from anon;
revoke truncate, references, trigger on public.items, public.items_clave, public.intentos, public.respuestas_intento,
  public.trabajos_calificables, public.notas_trabajo, public.notas_periodo, public.examenes_finales, public.publicaciones_notas from authenticated;
-- Intentos y notas: solo por funciones
revoke insert, update, delete on public.intentos, public.respuestas_intento, public.trabajos_calificables, public.notas_trabajo,
  public.notas_periodo, public.examenes_finales, public.publicaciones_notas from authenticated;

alter table public.items                 enable row level security;
alter table public.items_clave           enable row level security;
alter table public.intentos              enable row level security;
alter table public.respuestas_intento    enable row level security;
alter table public.trabajos_calificables enable row level security;
alter table public.notas_trabajo         enable row level security;
alter table public.notas_periodo         enable row level security;
alter table public.examenes_finales      enable row level security;
alter table public.publicaciones_notas   enable row level security;

create policy items_leer   on public.items for select to authenticated
  using (priv.dicta_actividad(actividad_id) or priv.actividad_visible_alumno(actividad_id));
create policy items_alta   on public.items for insert to authenticated with check (priv.dicta_actividad(actividad_id));
create policy items_editar on public.items for update to authenticated using (priv.dicta_actividad(actividad_id)) with check (priv.dicta_actividad(actividad_id));

-- La clave: SOLO el docente de la materia. El alumno no tiene ninguna política.
create policy clave_docente_leer  on public.items_clave for select to authenticated
  using (priv.dicta_actividad((select actividad_id from public.items where id = item_id)));
create policy clave_docente_alta  on public.items_clave for insert to authenticated
  with check (priv.dicta_actividad((select actividad_id from public.items where id = item_id)));
create policy clave_docente_editar on public.items_clave for update to authenticated
  using (priv.dicta_actividad((select actividad_id from public.items where id = item_id)))
  with check (priv.dicta_actividad((select actividad_id from public.items where id = item_id)));

create policy intentos_leer on public.intentos for select to authenticated
  using (alumno_id = (select priv.mi_alumno_id()) or priv.dicta_actividad(actividad_id));
create policy respuestas_intento_leer on public.respuestas_intento for select to authenticated
  using (exists (select 1 from public.intentos i where i.id = intento_id
                 and (i.alumno_id = (select priv.mi_alumno_id()) or priv.dicta_actividad(i.actividad_id))));

create policy trabajos_leer      on public.trabajos_calificables for select to authenticated using (priv.dicta(dictado_id));
create policy notas_trabajo_leer on public.notas_trabajo for select to authenticated
  using (priv.dicta((select dictado_id from public.trabajos_calificables where id = trabajo_id)));
create policy notas_periodo_leer on public.notas_periodo for select to authenticated using (priv.dicta(dictado_id));
create policy examenes_leer      on public.examenes_finales for select to authenticated using (priv.dicta(dictado_id));
create policy publicaciones_leer on public.publicaciones_notas for select to authenticated using (priv.dicta(dictado_id));
