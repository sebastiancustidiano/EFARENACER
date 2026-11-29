#!/usr/bin/env python3
"""Pruebas de 010 (corregir, baja y eliminación de alumnos). Base LOCAL descartable. Debe terminar en "TODO OK"."""
import json, sys, uuid
from pathlib import Path
import psycopg2

DSN = sys.argv[1] if len(sys.argv) > 1 else "host=/tmp/pgtest port=5499 user=postgres"
BASE = "aula_prueba_010"
RAIZ = Path(__file__).resolve().parents[1]
adm = psycopg2.connect(DSN + " dbname=postgres"); adm.autocommit = True
with adm.cursor() as c: c.execute(f"drop database if exists {BASE}"); c.execute(f"create database {BASE}")
adm.close()
cx = psycopg2.connect(DSN + f" dbname={BASE}"); cx.autocommit = True
def correr(r):
    with cx.cursor() as c: c.execute(Path(r).read_text(encoding="utf-8"))
correr(RAIZ / "pruebas/00_simulador_supabase.sql")
correr(RAIZ / "migraciones/001_etapa1_fundamentos.sql")
U = {k: str(uuid.uuid4()) for k in ["seba", "doc2", "a4a", "a4b", "a5", "a4baja"]}
with cx.cursor() as c:
    for k, v in U.items(): c.execute("insert into auth.users (id, email) values (%s, %s)", (v, f"{k}@x.invalid"))
    c.execute("select public.alta_docente(%s, 'S', 'C', true)", (U["seba"],))
for m in ["002_datos_iniciales", "003_etapa2a_clases_tareas", "004_foto_perfil", "005_practica_y_notas",
          "006_trabajos_editar", "007_carpeta_estrellas", "008_encuentros", "009_consultas", "010_corregir_alumnos"]:
    correr(RAIZ / f"migraciones/{m}.sql")
ID = {}
with cx.cursor() as c:
    c.execute("select public.alta_docente(%s, 'D', 'P', false)", (U["doc2"],))
    c.execute("select id from public.cursos where anio_curso = 4"); c4 = c.fetchone()[0]
    c.execute("select id from public.cursos where anio_curso = 5"); c5 = c.fetchone()[0]
    c.execute("update public.dictados set docente_id = (select id from public.docentes where user_id = %s) where curso_id = %s returning id", (U["doc2"], c4)); ID["d4"] = c.fetchone()[0]
    c.execute("select id from public.dictados where curso_id = %s", (c5,)); ID["d5"] = c.fetchone()[0]
    for k, cu in [("a4a", c4), ("a4b", c4), ("a5", c5), ("a4baja", c4)]:
        c.execute("select public.siguiente_legajo(%s)", (cu,)); leg = c.fetchone()[0]
        c.execute("select public.alta_alumno(%s, %s, %s, 'A', %s) ", (U[k], leg, k, cu)); ID[k] = c.fetchone()[0]
    c.execute("update public.alumnos set activo = false where id = %s", (ID["a4baja"],))
    c.execute("insert into public.clases (dictado_id, numero, titulo, estado) values (%s, 1, 'Abierta', 'publicada') returning id", (ID["d4"],)); ID["c1"] = c.fetchone()[0]
    c.execute("insert into public.clases (dictado_id, numero, titulo) values (%s, 2, 'Futura') returning id", (ID["d4"],)); ID["c2"] = c.fetchone()[0]
    c.execute("insert into public.clases (dictado_id, numero, titulo) values (%s, 3, 'Pasada') returning id", (ID["d4"],)); ID["c3"] = c.fetchone()[0]
    c.execute("insert into public.clases (dictado_id, numero, titulo) values (%s, 1, 'De 5.°') returning id", (ID["d5"],)); ID["c5"] = c.fetchone()[0]

res = []
def como(c, q):
    c.execute("set local role authenticated"); c.execute("select set_config('request.jwt.claims', %s, true)", (json.dumps({"sub": U[q]}),))
def falla(c, sql, a=()):
    c.execute("savepoint s")
    try: c.execute(sql, a)
    except psycopg2.Error as e: c.execute("rollback to savepoint s"); return True, (e.pgerror or '').splitlines()[0]
    c.execute("release savepoint s"); return False, "no falló"
def uno(c, sql, a=()): c.execute(sql, a); return c.fetchone()[0]
def igual(a, b): return a == b, f"obtenido {a!r}, esperado {b!r}"
def prueba(n, persistir=False):
    def d(fn):
        cx.autocommit = False; c = cx.cursor()
        try: ok, det = fn(c)
        except Exception as e: ok, det = False, f"excepción: {e}".splitlines()[0]
        finally: (cx.commit() if persistir and ok else cx.rollback()); c.close(); cx.autocommit = True
        res.append((ok, n, det)); return fn
    return d


@prueba("corregir: el admin corrige apellido y nombre (y limpia espacios)")
def _(c):
    como(c, "seba"); c.execute("select public.corregir_alumno(%s, '  Aguirre ', 'Ulises   Exequiel')", (ID["a4a"],))
    return igual(uno(c, "select apellido || '|' || nombre from public.perfiles p join public.alumnos a on a.user_id = p.user_id where a.id = %s", (ID["a4a"],)), "Aguirre|Ulises Exequiel")

@prueba("corregir: un docente que no es admin no puede; el alumno tampoco")
def _(c):
    como(c, "doc2"); a = falla(c, "select public.corregir_alumno(%s, 'X', 'Y')", (ID["a4a"],))[0]
    como(c, "a4a"); b = falla(c, "select public.corregir_alumno(%s, 'X', 'Y')", (ID["a4a"],))[0]
    return igual((a, b), (True, True))

@prueba("corregir: vacío o con números → mensaje claro")
def _(c):
    como(c, "seba"); a = falla(c, "select public.corregir_alumno(%s, '', 'Ana')", (ID["a4a"],)); b = falla(c, "select public.corregir_alumno(%s, 'Pérez2', 'Ana')", (ID["a4a"],))
    return igual(('Escribí' in a[1], 'números' in b[1]), (True, True))

@prueba("corregir: el legajo no se puede tocar")
def _(c):
    c.execute("reset role"); return igual(falla(c, "update public.alumnos set legajo = '203099' where id = %s", (ID["a4a"],))[0], True)

@prueba("baja: sale de la planilla y no puede consultar; reactivar lo devuelve", persistir=False)
def _(c):
    p = uno(c, "select id from public.periodos where orden = 1")
    como(c, "seba"); c.execute("select public.baja_alumno(%s, true)", (ID["a4b"],))
    como(c, "doc2"); en_planilla = uno(c, "select count(*) from public.planilla(%s, %s) where alumno_id = %s", (ID["d4"], p, ID["a4b"]))
    como(c, "a4b"); no_consulta = falla(c, "select public.nueva_consulta(%s, 'x', 'hola')", (ID["d4"],))[0]
    como(c, "seba"); c.execute("select public.baja_alumno(%s, false)", (ID["a4b"],))
    c.execute("reset role"); c.execute("select a.activo, i.estado, i.fecha_baja from public.alumnos a join public.inscripciones i on i.alumno_id = a.id where a.id = %s", (ID["a4b"],))
    return igual((en_planilla, no_consulta, c.fetchone()), (0, True, (True, "regular", None)))

@prueba("baja: un docente que no es admin no puede")
def _(c): como(c, "doc2"); return igual(falla(c, "select public.baja_alumno(%s, true)", (ID["a4b"],))[0], True)

@prueba("eliminar: un usuario de la app no puede llamar a la función (solo el servidor)")
def _(c):
    como(c, "seba"); return igual(falla(c, "select public.eliminar_alumno_sin_actividad(%s, null)", (ID["a5"],))[0], True)

@prueba("eliminar: con actividad se niega y explica por qué")
def _(c):
    como(c, "a4a"); c.execute("select public.nueva_consulta(%s, 'x', 'hola')", (ID["d4"],))
    c.execute("reset role"); c.execute("set local role service_role")
    r = falla(c, "select public.eliminar_alumno_sin_actividad(%s, null)", (ID["a4a"],))
    return igual((r[0], 'consultas' in r[1]), (True, True))

@prueba("eliminar: sin actividad borra inscripción, legajo y perfil; queda en auditoría", persistir=True)
def _(c):
    uid = uno(c, "select user_id from public.alumnos where id = %s", (ID["a5"],))
    c.execute("update public.perfiles set foto_ruta = %s where user_id = %s", (f"{uid}/f.jpg", uid))
    c.execute("set local role service_role")
    devuelto = uno(c, "select public.eliminar_alumno_sin_actividad(%s, null)", (ID["a5"],))
    c.execute("reset role")
    quedan = uno(c, "select (select count(*) from public.alumnos where id = %s) + (select count(*) from public.perfiles where user_id = %s) + (select count(*) from public.inscripciones where alumno_id = %s)", (ID["a5"], uid, ID["a5"]))
    foto = uno(c, "select count(*) from public.fotos_por_borrar where ruta = %s", (f"{uid}/f.jpg",))
    aud = uno(c, "select count(*) from public.auditoria where tabla = 'alumnos' and accion = 'DELETE'")
    return igual((str(devuelto) == uid, quedan, foto, aud >= 1), (True, 0, 1, True))

@prueba("alta después de eliminar: el legajo siguiente se calcula bien")
def _(c):
    cu = uno(c, "select id from public.cursos where anio_curso = 5")
    return igual(uno(c, "select public.siguiente_legajo(%s)", (cu,))[-2:], "01")

@prueba("base: RLS en todas las tablas")
def _(c): return igual(uno(c, "select count(*) from pg_tables where schemaname = 'public' and not rowsecurity"), 0)

f = [r for r in res if not r[0]]
for ok, n, d in res: print("OK   " if ok else "FALLA", n, "" if ok else f"→ {d}")
print(f"\n{len(res) - len(f)}/{len(res)} pruebas OK"); print("TODO OK" if not f else "HAY FALLAS"); sys.exit(1 if f else 0)
