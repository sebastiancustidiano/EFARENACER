-- 002_datos_iniciales.sql · Aula Virtual EFA Renacer · v0.2 · 29/11/2026
-- Datos institucionales mínimos. Correr DESPUÉS de 001 y DESPUÉS de dar de alta a Seba como docente admin
-- (ver docs/ETAPA1_PUESTA_EN_MARCHA.md, paso 4). NO correr sin aprobación.
-- Las fechas marcadas "CONFIRMAR" son provisorias: cambialas antes de correr.

begin;

insert into public.escuelas (nombre, localidad)
values ('E.F.A. "Renacer" IS 47', 'Pago Alegre, Saladas, Corrientes');

insert into public.ciclos_lectivos (escuela_id, anio, fecha_inicio, fecha_fin)
select id, 2027, date '2027-03-01', date '2027-12-20'          -- CONFIRMAR fechas del ciclo 2027
from public.escuelas;

insert into public.periodos (ciclo_id, orden, nombre, fecha_inicio, fecha_fin)
select cl.id, p.orden, p.nombre, p.ini, p.fin
from public.ciclos_lectivos cl,
     (values (1::smallint, '1.er cuatrimestre', date '2027-03-01', date '2027-07-09'),   -- CONFIRMAR
             (2::smallint, '2.° cuatrimestre',  date '2027-07-26', date '2027-12-20'))   -- CONFIRMAR
       as p(orden, nombre, ini, fin)
where cl.anio = 2027;

-- Nombres oficiales (programas del Proyecto)
insert into public.materias (nombre, anio_curso, codigo) values
  ('Economía', 4, 'ECO4'),
  ('Derecho del Trabajador y de la Seguridad Social', 5, 'DER5'),
  ('Comercialización de Productos Agropecuarios', 6, 'COM6'),
  ('Economía Agropecuaria Solidaria, Sociocomunitaria y Desarrollo Local', 7, 'EAS7');

-- Una división por año
insert into public.cursos (ciclo_id, anio_curso, division, nombre)
select cl.id, a, 'U', a || '.° año ' || cl.anio
from public.ciclos_lectivos cl, generate_series(4, 7) a
where cl.anio = 2027;

-- Cada materia en su curso, dictada por el docente admin (Seba)
insert into public.dictados (curso_id, materia_id, docente_id)
select c.id, m.id, (select id from public.docentes where es_admin order by id limit 1)
from public.cursos c
join public.materias m on m.anio_curso = c.anio_curso
join public.ciclos_lectivos cl on cl.id = c.ciclo_id and cl.anio = 2027;

do $$ begin
  if (select count(*) from public.dictados) <> 4 then
    raise exception 'Falta el docente admin: corré antes alta_docente(...) (paso 4)';
  end if;
end $$;

commit;
