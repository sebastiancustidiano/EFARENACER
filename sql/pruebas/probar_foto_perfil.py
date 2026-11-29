#!/usr/bin/env python3
"""Pruebas de la foto de perfil (004). Base LOCAL descartable. Debe terminar en "TODO OK"."""
import json, sys, uuid
from pathlib import Path
import psycopg2

DSN = sys.argv[1] if len(sys.argv) > 1 else "host=/tmp/pgtest port=5499 user=postgres"
BASE = "aula_prueba_foto"
RAIZ = Path(__file__).resolve().parents[1]
adm = psycopg2.connect(DSN + " dbname=postgres"); adm.autocommit = True
with adm.cursor() as c: c.execute(f"drop database if exists {BASE}"); c.execute(f"create database {BASE}")
adm.close()
cx = psycopg2.connect(DSN + f" dbname={BASE}"); cx.autocommit = True
def correr(r):
    with cx.cursor() as c: c.execute(Path(r).read_text(encoding="utf-8"))
correr(RAIZ / "pruebas/00_simulador_supabase.sql")
correr(RAIZ / "migraciones/001_etapa1_fundamentos.sql")
U = {k: str(uuid.uuid4()) for k in ["seba", "doc2", "a4a", "a4b", "a5"]}
with cx.cursor() as c:
    for k, v in U.items(): c.execute("insert into auth.users (id, email) values (%s, %s)", (v, f"{k}@x.invalid"))
    c.execute("select public.alta_docente(%s, 'S', 'C', true)", (U["seba"],))
correr(RAIZ / "migraciones/002_datos_iniciales.sql")
correr(RAIZ / "migraciones/003_etapa2a_clases_tareas.sql")
correr(RAIZ / "migraciones/004_foto_perfil.sql")
with cx.cursor() as c:
    c.execute("select public.alta_docente(%s, 'D', 'P', false)", (U["doc2"],))
    c.execute("select id from public.cursos where anio_curso = 4"); c4 = c.fetchone()[0]
    c.execute("select id from public.cursos where anio_curso = 5"); c5 = c.fetchone()[0]
    c.execute("update public.dictados set docente_id = (select id from public.docentes where user_id = %s) where curso_id = %s", (U["doc2"], c4))
    for k, cu in [("a4a", c4), ("a4b", c4), ("a5", c5)]:
        c.execute("select public.siguiente_legajo(%s)", (cu,)); leg = c.fetchone()[0]
        c.execute("select public.alta_alumno(%s, %s, 'N', 'A', %s)", (U[k], leg, cu))

res = []
def como(c, q):
    if q == "anon": c.execute("set local role anon"); c.execute("select set_config('request.jwt.claims','{}',true)"); return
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
RUTA = f"{U['a4a']}/foto1.jpg"

@prueba("alumna: sube su foto a su carpeta y la registra", persistir=True)
def _(c):
    como(c, "a4a"); c.execute("insert into storage.objects (bucket_id, name) values ('perfiles', %s)", (RUTA,))
    anterior = uno(c, "select public.registrar_foto_perfil(%s)", (RUTA,))
    return igual((anterior, uno(c, "select foto_ruta from public.perfiles where user_id = %s", (U["a4a"],))), (None, RUTA))

@prueba("alumna: no puede subir a la carpeta de otro")
def _(c): como(c, "a4a"); return falla(c, "insert into storage.objects (bucket_id, name) values ('perfiles', %s)", (f"{U['a4b']}/x.jpg",))

@prueba("alumna: no puede registrar una ruta ajena")
def _(c): como(c, "a4a"); return falla(c, "select public.registrar_foto_perfil(%s)", (f"{U['a4b']}/x.jpg",))

@prueba("alumna: ve su propia foto")
def _(c): como(c, "a4a"); return igual(uno(c, "select count(*) from storage.objects where bucket_id = 'perfiles'"), 1)

@prueba("compañero del mismo curso: NO ve la foto")
def _(c): como(c, "a4b"); return igual(uno(c, "select count(*) from storage.objects where bucket_id = 'perfiles'"), 0)

@prueba("alumno de otro curso: NO ve la foto")
def _(c): como(c, "a5"); return igual(uno(c, "select count(*) from storage.objects where bucket_id = 'perfiles'"), 0)

@prueba("docente del curso: ve la foto")
def _(c): como(c, "doc2"); return igual(uno(c, "select count(*) from storage.objects where bucket_id = 'perfiles'"), 1)

@prueba("admin: ve la foto")
def _(c): como(c, "seba"); return igual(uno(c, "select count(*) from storage.objects where bucket_id = 'perfiles'"), 1)

@prueba("visitante: no ve fotos")
def _(c):
    como(c, "anon"); r = falla(c, "select 1 from storage.objects where bucket_id = 'perfiles'")
    return (True, "rechazado") if r[0] else igual(uno(c, "select count(*) from storage.objects where bucket_id = 'perfiles'"), 0)

@prueba("compañero: no puede borrar la foto de otro")
def _(c): como(c, "a4b"); c.execute("delete from storage.objects where bucket_id = 'perfiles'"); return igual(c.rowcount, 0)

@prueba("nadie ve la cola de fotos por borrar")
def _(c): como(c, "seba"); return falla(c, "select * from public.fotos_por_borrar")

@prueba("alumna: quita su foto y devuelve la ruta para borrar el archivo")
def _(c):
    como(c, "a4a"); r = uno(c, "select public.quitar_foto_perfil()")
    return igual((r, uno(c, "select foto_ruta from public.perfiles where user_id = %s", (U["a4a"],))), (RUTA, None))

@prueba("baja del alumno: la foto deja de mostrarse y queda en cola")
def _(c):
    como(c, "seba"); c.execute("update public.alumnos set activo = false where user_id = %s", (U["a4a"],))
    c.execute("reset role")
    return igual((uno(c, "select foto_ruta from public.perfiles where user_id = %s", (U["a4a"],)),
                  uno(c, "select count(*) from public.fotos_por_borrar where ruta = %s", (RUTA,))), (None, 1))

@prueba("egreso (inscripción): la foto deja de mostrarse y queda en cola")
def _(c):
    como(c, "seba"); c.execute("update public.inscripciones set estado = 'egresado' where alumno_id = (select id from public.alumnos where user_id = %s)", (U["a4a"],))
    c.execute("reset role")
    return igual(uno(c, "select count(*) from public.fotos_por_borrar where ruta = %s", (RUTA,)), 1)

@prueba("alumna dada de baja: no puede volver a registrar foto")
def _(c):
    c.execute("update public.perfiles set activo = false where user_id = %s", (U["a4a"],))
    como(c, "a4a"); return falla(c, "select public.registrar_foto_perfil(%s)", (f"{U['a4a']}/otra.jpg",))

f = [r for r in res if not r[0]]
for ok, n, d in res: print("OK   " if ok else "FALLA", n, "" if ok else f"→ {d}")
print(f"\n{len(res) - len(f)}/{len(res)} pruebas OK"); print("TODO OK" if not f else "HAY FALLAS"); sys.exit(1 if f else 0)
