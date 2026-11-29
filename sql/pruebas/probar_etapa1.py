#!/usr/bin/env python3
"""Pruebas de permisos (RLS) de la Etapa 1 · Aula Virtual EFA Renacer.

Corre contra un Postgres LOCAL y DESCARTABLE (nunca contra Supabase):
  python3 probar_etapa1.py "host=/tmp/pgtest port=5499 user=postgres"
Crea la base aula_prueba desde cero, carga el simulador, las migraciones y datos ficticios,
y verifica cada regla con alumnos y docentes simulados. Debe terminar en "TODO OK".
"""
import json, sys, uuid
from pathlib import Path
import psycopg2

DSN = sys.argv[1] if len(sys.argv) > 1 else "host=/tmp/pgtest port=5499 user=postgres"
BASE = "aula_prueba"
RAIZ = Path(__file__).resolve().parents[1]

# ---------- base descartable ----------
adm = psycopg2.connect(DSN + " dbname=postgres"); adm.autocommit = True
with adm.cursor() as c:
    c.execute(f"drop database if exists {BASE}")
    c.execute(f"create database {BASE}")
adm.close()
cx = psycopg2.connect(DSN + f" dbname={BASE}")
cx.autocommit = True

def correr(ruta):
    with cx.cursor() as c:
        c.execute(Path(ruta).read_text(encoding="utf-8"))

correr(RAIZ / "pruebas/00_simulador_supabase.sql")
correr(RAIZ / "migraciones/001_etapa1_fundamentos.sql")

U = {k: str(uuid.uuid4()) for k in ["seba", "doc2", "a4a", "a4b", "a5", "nuevo", "extra"]}
with cx.cursor() as c:
    for k, v in U.items():
        c.execute("insert into auth.users (id, email) values (%s, %s)", (v, f"{k}@prueba.invalid"))
    c.execute("select public.alta_docente(%s, 'Sebastián', 'Custidiano', true)", (U["seba"],))
correr(RAIZ / "migraciones/002_datos_iniciales.sql")

with cx.cursor() as c:
    c.execute("select public.alta_docente(%s, 'Docente', 'Prueba', false)", (U["doc2"],))
    c.execute("select id from public.cursos where anio_curso = 4"); c4 = c.fetchone()[0]
    c.execute("select id from public.cursos where anio_curso = 5"); c5 = c.fetchone()[0]
    c.execute("select id from public.cursos where anio_curso = 7"); c7 = c.fetchone()[0]
    # doc2 dicta 4.° (Economía)
    c.execute("update public.dictados set docente_id = (select id from public.docentes where user_id = %s) "
              "where curso_id = %s", (U["doc2"], c4))
    for k, curso, nom in [("a4a", c4, "Ana"), ("a4b", c4, "Beto"), ("a5", c5, "Carla")]:
        c.execute("select public.siguiente_legajo(%s)", (curso,)); leg = c.fetchone()[0]
        c.execute("select public.alta_alumno(%s, %s, %s, 'Ficticio', %s)", (U[k], leg, nom, curso))
    # Ciclo 2026 cerrado con Carla en 4.° (trayectoria)
    c.execute("insert into public.ciclos_lectivos (escuela_id, anio, fecha_inicio, fecha_fin, estado) "
              "select id, 2026, '2026-03-01', '2026-12-20', 'cerrado' from public.escuelas")
    c.execute("insert into public.cursos (ciclo_id, anio_curso, nombre) "
              "select id, 4, '4.° año 2026' from public.ciclos_lectivos where anio = 2026 returning id, ciclo_id")
    c4_26, ciclo26 = c.fetchone()
    c.execute("insert into public.inscripciones (alumno_id, curso_id, ciclo_id, estado) "
              "select id, %s, %s, 'regular' from public.alumnos where user_id = %s", (c4_26, ciclo26, U["a5"]))

# ---------- utilidades ----------
resultados = []

def prueba(nombre):
    def deco(fn):
        cx.autocommit = False
        c = cx.cursor()
        try:
            ok, detalle = fn(c)
        except Exception as e:  # una prueba que explota es una prueba fallada
            ok, detalle = False, f"excepción: {e}".splitlines()[0]
        finally:
            cx.rollback(); c.close(); cx.autocommit = True
        resultados.append((ok, nombre, detalle))
        return fn
    return deco

def como(c, quien):
    if quien == "anon":
        c.execute("set local role anon"); c.execute("select set_config('request.jwt.claims', '{}', true)")
    elif quien == "service":
        c.execute("set local role service_role"); c.execute("select set_config('request.jwt.claims', '{}', true)")
    else:
        c.execute("set local role authenticated")
        c.execute("select set_config('request.jwt.claims', %s, true)", (json.dumps({"sub": U[quien], "role": "authenticated"}),))

def cuenta(c, sql, args=()):
    c.execute(f"select count(*) from ({sql}) x", args); return c.fetchone()[0]

def filas(c, sql, args=()):
    c.execute(sql, args); return c.rowcount

def falla(c, sql, args=()):
    c.execute("savepoint s")
    try:
        c.execute(sql, args)
    except psycopg2.Error as e:
        c.execute("rollback to savepoint s")
        return True, e.pgerror.splitlines()[0] if e.pgerror else str(e)
    c.execute("release savepoint s")
    return False, f"no falló (filas: {c.rowcount})"

def igual(obtenido, esperado):
    return obtenido == esperado, f"obtenido {obtenido!r}, esperado {esperado!r}"

TABLAS = ["escuelas", "ciclos_lectivos", "periodos", "materias", "cursos", "perfiles",
          "docentes", "alumnos", "dictados", "inscripciones", "auditoria"]

# ---------- visitante sin login ----------
for t in TABLAS:
    @prueba(f"anon: no puede leer {t}")
    def _(c, t=t):
        como(c, "anon"); return falla(c, f"select * from public.{t}")

@prueba("anon: no puede pedir legajos")
def _(c):
    como(c, "anon"); return falla(c, "select public.siguiente_legajo(1)")

# ---------- alumno (Ana, 4.°) ----------
@prueba("alumno: ve solo su perfil")
def _(c):
    como(c, "a4a"); return igual(cuenta(c, "select * from public.perfiles"), 1)

@prueba("alumno: no ve el perfil de un compañero")
def _(c):
    como(c, "a4a"); return igual(cuenta(c, "select * from public.perfiles where user_id = %s", (U["a4b"],)), 0)

@prueba("alumno: ve solo su fila de alumnos (con legajo)")
def _(c):
    como(c, "a4a"); c.execute("select legajo from public.alumnos"); r = c.fetchall()
    return igual(r, [("203001",)])

@prueba("alumno: ve solo sus inscripciones")
def _(c):
    como(c, "a4a"); return igual(cuenta(c, "select * from public.inscripciones"), 1)

@prueba("alumno: ve solo su curso")
def _(c):
    como(c, "a4a"); c.execute("select nombre from public.cursos"); return igual(c.fetchall(), [("4.° año 2027",)])

@prueba("alumno de 5.°: ve su curso actual y el de 2026 (trayectoria)")
def _(c):
    como(c, "a5"); return igual(cuenta(c, "select * from public.cursos"), 2)

@prueba("alumno: ve solo el dictado de su curso")
def _(c):
    como(c, "a4a"); return igual(cuenta(c, "select * from public.dictados"), 1)

@prueba("alumno: lee el catálogo de materias")
def _(c):
    como(c, "a4a"); return igual(cuenta(c, "select * from public.materias"), 4)

@prueba("alumno: no ve la tabla docentes")
def _(c):
    como(c, "a4a"); return igual(cuenta(c, "select * from public.docentes"), 0)

@prueba("alumno: no ve la auditoría")
def _(c):
    como(c, "a4a"); return igual(cuenta(c, "select * from public.auditoria"), 0)

@prueba("alumno: no puede cambiar su nombre")
def _(c):
    como(c, "a4a"); return igual(filas(c, "update public.perfiles set nombre = 'X'"), 0)

@prueba("alumno: no puede cambiar su legajo")
def _(c):
    como(c, "a4a"); return igual(filas(c, "update public.alumnos set legajo = '203050'"), 0)

@prueba("alumno: no puede crearse otro perfil")
def _(c):
    como(c, "a4a")
    return falla(c, "insert into public.perfiles (user_id, rol, nombre, apellido) values (%s, 'docente', 'X', 'Y')", (U["extra"],))

@prueba("alumno: no puede hacerse docente")
def _(c):
    como(c, "a4a"); return falla(c, "insert into public.docentes (user_id, es_admin) values (%s, true)", (U["a4a"],))

@prueba("alumno: no puede inscribirse en otro curso")
def _(c):
    como(c, "a4a")
    return falla(c, "insert into public.inscripciones (alumno_id, curso_id, ciclo_id) "
                    "select a.id, cu.id, cu.ciclo_id from public.alumnos a, public.cursos cu where cu.anio_curso = 4")

@prueba("alumno: no puede borrar su alumno")
def _(c):
    como(c, "a4a"); return falla(c, "delete from public.alumnos")

@prueba("alumno: no puede vaciar tablas (TRUNCATE)")
def _(c):
    como(c, "a4a"); return falla(c, "truncate public.materias")

@prueba("alumno: no puede crear cursos")
def _(c):
    como(c, "a4a")
    return falla(c, "insert into public.cursos (ciclo_id, anio_curso, nombre) select id, 4, 'B' from public.ciclos_lectivos where anio = 2027")

@prueba("alumno: no puede pedir legajos ni dar altas")
def _(c):
    como(c, "a4a"); return falla(c, "select public.siguiente_legajo(1)")

@prueba("alumno: no puede llamar alta_alumno")
def _(c):
    como(c, "a4a")
    return falla(c, "select public.alta_alumno(%s, '203099', 'X', 'Y', 1)", (U["extra"],))

@prueba("alumno: es_admin() da falso")
def _(c):
    como(c, "a4a"); c.execute("select priv.es_admin(), priv.es_docente()"); return igual(c.fetchone(), (False, False))

# ---------- docente no admin (dicta solo 4.°) ----------
@prueba("docente: ve perfiles de sus alumnos y el propio (3)")
def _(c):
    como(c, "doc2"); return igual(cuenta(c, "select * from public.perfiles"), 3)

@prueba("docente: no ve alumnos de cursos donde no dicta")
def _(c):
    como(c, "doc2"); return igual(cuenta(c, "select * from public.alumnos where user_id = %s", (U["a5"],)), 0)

@prueba("docente: ve sus 2 alumnos")
def _(c):
    como(c, "doc2"); return igual(cuenta(c, "select * from public.alumnos"), 2)

@prueba("docente: ve solo inscripciones de sus alumnos")
def _(c):
    como(c, "doc2"); return igual(cuenta(c, "select * from public.inscripciones"), 2)

@prueba("docente: ve solo su dictado")
def _(c):
    como(c, "doc2"); return igual(cuenta(c, "select * from public.dictados"), 1)

@prueba("docente: no ve la auditoría")
def _(c):
    como(c, "doc2"); return igual(cuenta(c, "select * from public.auditoria"), 0)

@prueba("docente: no puede dar de baja alumnos (solo admin)")
def _(c):
    como(c, "doc2"); return igual(filas(c, "update public.alumnos set activo = false"), 0)

@prueba("docente: no puede crear cursos")
def _(c):
    como(c, "doc2")
    return falla(c, "insert into public.cursos (ciclo_id, anio_curso, division, nombre) select id, 4, 'B', 'x' from public.ciclos_lectivos where anio = 2027")

@prueba("docente: no puede hacerse admin")
def _(c):
    como(c, "doc2"); return igual(filas(c, "update public.docentes set es_admin = true"), 0)

@prueba("docente desactivado: pierde el acceso a alumnos")
def _(c):
    c.execute("update public.perfiles set activo = false where user_id = %s", (U["doc2"],))
    como(c, "doc2"); return igual(cuenta(c, "select * from public.alumnos"), 0)

# ---------- admin (Seba) ----------
@prueba("admin: ve todos los perfiles (5)")
def _(c):
    como(c, "seba"); return igual(cuenta(c, "select * from public.perfiles"), 5)

@prueba("admin: ve todos los alumnos (3)")
def _(c):
    como(c, "seba"); return igual(cuenta(c, "select * from public.alumnos"), 3)

@prueba("admin: da de baja lógica y queda auditado con su usuario")
def _(c):
    como(c, "seba")
    n = filas(c, "update public.alumnos set activo = false where user_id = %s", (U["a4b"],))
    c.execute("select actor_id::text, antes->>'activo', despues->>'activo' from public.auditoria "
              "where tabla = 'alumnos' and accion = 'UPDATE' order by id desc limit 1")
    return igual((n, c.fetchone()), (1, (U["seba"], "true", "false")))

@prueba("admin: no puede cambiar un legajo")
def _(c):
    como(c, "seba"); return falla(c, "update public.alumnos set legajo = '203050' where user_id = %s", (U["a4a"],))

@prueba("admin: no puede cambiar el rol de un perfil")
def _(c):
    como(c, "seba"); return falla(c, "update public.perfiles set rol = 'docente' where user_id = %s", (U["a4a"],))

@prueba("admin: no puede borrar alumnos (baja lógica)")
def _(c):
    como(c, "seba"); return falla(c, "delete from public.alumnos where user_id = %s", (U["a4a"],))

@prueba("admin: no puede borrar perfiles")
def _(c):
    como(c, "seba"); return falla(c, "delete from public.perfiles where user_id = %s", (U["a4a"],))

@prueba("admin: crea un curso y queda auditado")
def _(c):
    como(c, "seba")
    c.execute("insert into public.cursos (ciclo_id, anio_curso, division, nombre) "
              "select id, 4, 'B', '4.° B 2027' from public.ciclos_lectivos where anio = 2027")
    return igual(cuenta(c, "select * from public.auditoria where tabla = 'cursos' and despues->>'division' = 'B'"), 1)

@prueba("admin: lee la auditoría")
def _(c):
    como(c, "seba"); n = cuenta(c, "select * from public.auditoria"); return n > 0, f"{n} filas"

@prueba("admin: no puede modificar la auditoría")
def _(c):
    como(c, "seba"); return falla(c, "update public.auditoria set accion = 'X'")

@prueba("admin: no puede borrar la auditoría")
def _(c):
    como(c, "seba"); return falla(c, "delete from public.auditoria")

@prueba("admin: no puede inscribir dos veces al mismo alumno en un ciclo")
def _(c):
    como(c, "seba")
    return falla(c, "insert into public.inscripciones (alumno_id, curso_id, ciclo_id) "
                    "select a.id, cu.id, cu.ciclo_id from public.alumnos a, public.cursos cu "
                    "where a.user_id = %s and cu.anio_curso = 5 and cu.nombre like '%%2027'", (U["a4a"],))

@prueba("admin: curso y ciclo de la inscripción deben coincidir")
def _(c):
    como(c, "seba")
    return falla(c, "insert into public.inscripciones (alumno_id, curso_id, ciclo_id) "
                    "select a.id, (select id from public.cursos where nombre = '4.° año 2027'), "
                    "(select id from public.ciclos_lectivos where anio = 2026) "
                    "from public.alumnos a where a.user_id = %s", (U["a4b"],))

@prueba("admin: no puede asignar una materia de otro año al curso")
def _(c):
    como(c, "seba")
    return falla(c, "update public.dictados set materia_id = (select id from public.materias where codigo = 'DER5') "
                    "where curso_id = (select id from public.cursos where nombre = '4.° año 2027')")

@prueba("admin: no puede dar altas desde el navegador (solo servidor)")
def _(c):
    como(c, "seba"); return falla(c, "select public.siguiente_legajo(1)")

# ---------- servidor (Edge Function con service_role) ----------
@prueba("servidor: próximo legajo de 4.° 2027 = 203003")
def _(c):
    como(c, "service")
    c.execute("select public.siguiente_legajo((select id from public.cursos where nombre = '4.° año 2027'))")
    return igual(c.fetchone()[0], "203003")

@prueba("servidor: primer legajo de 7.° 2027 = 202701")
def _(c):
    como(c, "service")
    c.execute("select public.siguiente_legajo((select id from public.cursos where nombre = '7.° año 2027'))")
    return igual(c.fetchone()[0], "202701")

@prueba("servidor: rechaza legajo de otra promoción")
def _(c):
    como(c, "service")
    return falla(c, "select public.alta_alumno(%s, '202901', 'X', 'Y', (select id from public.cursos where nombre = '4.° año 2027'))", (U["nuevo"],))

@prueba("servidor: no da altas en un ciclo cerrado")
def _(c):
    como(c, "service")
    return falla(c, "select public.alta_alumno(%s, '202901', 'X', 'Y', (select id from public.cursos where nombre = '4.° año 2026'))", (U["nuevo"],))

@prueba("servidor: alta completa (perfil + alumno + inscripción) auditada con el actor")
def _(c):
    como(c, "service")
    c.execute("select public.alta_alumno(%s, '203003', ' Dario ', 'Ficticio', "
              "(select id from public.cursos where nombre = '4.° año 2027'), %s)", (U["nuevo"], U["seba"]))
    c.execute("reset role")
    c.execute("select p.nombre, a.legajo, (select count(*) from public.inscripciones i where i.alumno_id = a.id), "
              "(select count(*) from public.auditoria au where au.actor_id = %s and au.tabla in ('perfiles','alumnos','inscripciones')) "
              "from public.perfiles p join public.alumnos a using (user_id) where p.user_id = %s", (U["seba"], U["nuevo"]))
    return igual(c.fetchone(), ("Dario", "203003", 1, 3))

@prueba("servidor: tope de 99 legajos por promoción")
def _(c):
    c.execute("insert into public.perfiles (user_id, rol, nombre, apellido) values (%s, 'alumno', 'X', 'Y')", (U["extra"],))
    c.execute("insert into public.alumnos (user_id, legajo, anio_egreso) values (%s, '203099', 2030)", (U["extra"],))
    como(c, "service")
    return falla(c, "select public.siguiente_legajo((select id from public.cursos where nombre = '4.° año 2027'))")

@prueba("base: legajo con formato inválido se rechaza")
def _(c):
    c.execute("insert into public.perfiles (user_id, rol, nombre, apellido) values (%s, 'alumno', 'X', 'Y')", (U["extra"],))
    return falla(c, "insert into public.alumnos (user_id, legajo, anio_egreso) values (%s, '2030100', 2030)", (U["extra"],))

@prueba("base: borrar la cuenta de un alumno no borra sus datos (restrict)")
def _(c):
    return falla(c, "delete from auth.users where id = %s", (U["a4a"],))

@prueba("base: borrar un curso con alumnos se rechaza (restrict)")
def _(c):
    return falla(c, "delete from public.cursos where nombre = '4.° año 2027'")

@prueba("base: funciones priv no ejecutables por anon")
def _(c):
    como(c, "anon"); return falla(c, "select priv.es_admin()")

@prueba("base: RLS activo en todas las tablas de public")
def _(c):
    c.execute("select count(*) filter (where not rowsecurity), count(*) from pg_tables where schemaname = 'public'")
    sin, total = c.fetchone(); return igual((sin, total), (0, len(TABLAS)))

# ---------- informe ----------
fallas = [r for r in resultados if not r[0]]
for ok, nombre, det in resultados:
    print(("OK   " if ok else "FALLA"), nombre, "" if ok else f"→ {det}")
print(f"\n{len(resultados) - len(fallas)}/{len(resultados)} pruebas OK")
print("TODO OK" if not fallas else "HAY FALLAS")
sys.exit(1 if fallas else 0)
