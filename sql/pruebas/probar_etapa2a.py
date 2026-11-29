#!/usr/bin/env python3
"""Pruebas de permisos de la Etapa 2a (clases, material, tareas con foto, devoluciones).

Base LOCAL y DESCARTABLE (nunca Supabase):
  python3 probar_etapa2a.py "host=/tmp/pgtest port=5499 user=postgres"
Debe terminar en "TODO OK".
"""
import json, sys, uuid
from pathlib import Path
import psycopg2

DSN = sys.argv[1] if len(sys.argv) > 1 else "host=/tmp/pgtest port=5499 user=postgres"
BASE = "aula_prueba_2a"
RAIZ = Path(__file__).resolve().parents[1]

adm = psycopg2.connect(DSN + " dbname=postgres"); adm.autocommit = True
with adm.cursor() as c:
    c.execute(f"drop database if exists {BASE}"); c.execute(f"create database {BASE}")
adm.close()
cx = psycopg2.connect(DSN + f" dbname={BASE}"); cx.autocommit = True

def correr(ruta):
    with cx.cursor() as c: c.execute(Path(ruta).read_text(encoding="utf-8"))

correr(RAIZ / "pruebas/00_simulador_supabase.sql")
correr(RAIZ / "migraciones/001_etapa1_fundamentos.sql")
U = {k: str(uuid.uuid4()) for k in ["seba", "doc2", "a4a", "a4b", "a5"]}
with cx.cursor() as c:
    for k, v in U.items():
        c.execute("insert into auth.users (id, email) values (%s, %s)", (v, f"{k}@prueba.invalid"))
    c.execute("select public.alta_docente(%s, 'Sebastián', 'Custidiano', true)", (U["seba"],))
correr(RAIZ / "migraciones/002_datos_iniciales.sql")
correr(RAIZ / "migraciones/003_etapa2a_clases_tareas.sql")

ID = {}
with cx.cursor() as c:
    c.execute("select public.alta_docente(%s, 'Docente', 'Prueba', false)", (U["doc2"],))
    c.execute("select id from public.cursos where anio_curso = 4"); c4 = c.fetchone()[0]
    c.execute("select id from public.cursos where anio_curso = 5"); c5 = c.fetchone()[0]
    c.execute("update public.dictados set docente_id = (select id from public.docentes where user_id = %s) where curso_id = %s returning id", (U["doc2"], c4))
    ID["d4"] = c.fetchone()[0]
    c.execute("select id from public.dictados where curso_id = %s", (c5,)); ID["d5"] = c.fetchone()[0]
    for k, curso in [("a4a", c4), ("a4b", c4), ("a5", c5)]:
        c.execute("select public.siguiente_legajo(%s)", (curso,)); leg = c.fetchone()[0]
        c.execute("select public.alta_alumno(%s, %s, %s, 'Ficticio', %s)", (U[k], leg, k, curso))
    # 4.°: clase 1 publicada (tarea vigente + tarea vencida), clase 2 en borrador
    c.execute("insert into public.clases (dictado_id, numero, titulo, contenido, estado) values (%s, 1, 'Oferta y demanda', 'Texto', 'publicada') returning id, publicada_en", (ID["d4"],))
    ID["c1"], pub = c.fetchone(); ID["c1_publicada"] = pub is not None
    c.execute("insert into public.clases (dictado_id, numero, titulo) values (%s, 2, 'Borrador') returning id", (ID["d4"],)); ID["c2"] = c.fetchone()[0]
    c.execute("insert into public.actividades (clase_id, titulo, consigna, vence_en) values (%s, 'Tarea 1', 'Copiá el cuadro', now() + interval '7 days') returning id", (ID["c1"],)); ID["t1"] = c.fetchone()[0]
    c.execute("insert into public.actividades (clase_id, titulo, consigna, vence_en, fotos_max) values (%s, 'Tarea vencida', 'x', now() - interval '1 day', 1) returning id", (ID["c1"],)); ID["tv"] = c.fetchone()[0]
    c.execute("insert into public.actividades (clase_id, titulo, consigna) values (%s, 'Tarea borrador', 'x') returning id", (ID["c2"],)); ID["t2"] = c.fetchone()[0]
    for tipo, nombre in [("apunte", "apunte.pdf"), ("guia_docente", "guia.pdf")]:
        ruta = f"{ID['d4']}/{ID['c1']}/{nombre}"
        c.execute("insert into public.recursos (clase_id, tipo, titulo, ruta) values (%s, %s, %s, %s)", (ID["c1"], tipo, nombre, ruta))
        c.execute("insert into storage.objects (bucket_id, name) values ('material', %s)", (ruta,))
    # 5.°: clase publicada con entrega ya hecha por a5
    c.execute("insert into public.clases (dictado_id, numero, titulo, estado) values (%s, 1, 'Contrato de trabajo', 'publicada') returning id", (ID["d5"],)); ID["c5"] = c.fetchone()[0]
    c.execute("insert into public.actividades (clase_id, titulo, consigna) values (%s, 'Tarea 5', 'x') returning id", (ID["c5"],)); ID["t5"] = c.fetchone()[0]

resultados = []

def como(c, quien):
    if quien == "anon":
        c.execute("set local role anon"); c.execute("select set_config('request.jwt.claims', '{}', true)")
    else:
        c.execute("set local role authenticated")
        c.execute("select set_config('request.jwt.claims', %s, true)", (json.dumps({"sub": U[quien], "role": "authenticated"}),))

def falla(c, sql, args=()):
    c.execute("savepoint s")
    try:
        c.execute(sql, args)
    except psycopg2.Error as e:
        c.execute("rollback to savepoint s"); return True, (e.pgerror or str(e)).splitlines()[0]
    c.execute("release savepoint s"); return False, f"no falló (filas: {c.rowcount})"

def uno(c, sql, args=()):
    c.execute(sql, args); return c.fetchone()[0]

def igual(a, b): return a == b, f"obtenido {a!r}, esperado {b!r}"

def prueba(nombre, persistir=False):
    """persistir=True: confirma los cambios (para encadenar el flujo de entrega)."""
    def deco(fn):
        cx.autocommit = False; c = cx.cursor()
        try: ok, det = fn(c)
        except Exception as e: ok, det = False, f"excepción: {e}".splitlines()[0]
        finally:
            (cx.commit() if persistir and ok else cx.rollback()); c.close(); cx.autocommit = True
        resultados.append((ok, nombre, det)); return fn
    return deco

def subir_foto(c, quien, entrega, n):
    ruta = f"{U[quien]}/{entrega}/foto{n}.jpg"
    c.execute("insert into storage.objects (bucket_id, name) values ('carpetas', %s)", (ruta,))
    return uno(c, "select public.registrar_foto(%s, %s, 120000)", (entrega, ruta)), ruta

# ---------------- visitante ----------------
for t in ["clases", "recursos", "actividades", "entregas", "entrega_fotos", "devoluciones"]:
    @prueba(f"anon: no lee {t}")
    def _(c, t=t): como(c, "anon"); return falla(c, f"select * from public.{t}")

@prueba("anon: no lee archivos")
def _(c):
    como(c, "anon"); r = falla(c, "select 1 from storage.objects where bucket_id in ('material','carpetas') and (select count(*) from storage.objects) > 0")
    return (True, "rechazado") if r[0] else igual(uno(c, "select count(*) from storage.objects"), 0)

# ---------------- alumno: lectura ----------------
@prueba("base: publicar una clase registra la fecha")
def _(c): return igual(ID["c1_publicada"], True)

@prueba("alumno: ve solo la clase publicada de su curso")
def _(c): como(c, "a4a"); c.execute("select titulo from public.clases"); return igual(c.fetchall(), [("Oferta y demanda",)])

@prueba("alumno: no ve actividades de clases en borrador")
def _(c): como(c, "a4a"); return igual(uno(c, "select count(*) from public.actividades where id = %s", (ID["t2"],)), 0)

@prueba("alumno: ve el apunte pero no la guía docente")
def _(c): como(c, "a4a"); c.execute("select tipo from public.recursos"); return igual(c.fetchall(), [("apunte",)])

@prueba("alumno: en Storage solo puede abrir el apunte")
def _(c):
    como(c, "a4a"); c.execute("select name from storage.objects where bucket_id = 'material'")
    return igual([r[0].split('/')[-1] for r in c.fetchall()], ["apunte.pdf"])

@prueba("alumno de 5.°: no ve clases de 4.°")
def _(c): como(c, "a5"); c.execute("select titulo from public.clases"); return igual(c.fetchall(), [("Contrato de trabajo",)])

@prueba("alumno: no puede crear clases")
def _(c): como(c, "a4a"); return falla(c, "insert into public.clases (dictado_id, numero, titulo) values (%s, 9, 'x')", (ID["d4"],))

@prueba("alumno: no puede subir material")
def _(c): como(c, "a4a"); return falla(c, "insert into storage.objects (bucket_id, name) values ('material', %s)", (f"{ID['d4']}/{ID['c1']}/x.pdf",))

@prueba("alumno: no puede abrir entrega de tarea en borrador")
def _(c): como(c, "a4a"); return falla(c, "select public.mi_entrega(%s)", (ID["t2"],))

@prueba("alumno: no puede escribir entregas directo")
def _(c): como(c, "a4a"); return falla(c, "insert into public.entregas (actividad_id, alumno_id) select %s, id from public.alumnos", (ID["t1"],))

# ---------------- flujo de entrega (se encadena) ----------------
@prueba("alumno: abre su entrega (borrador)", persistir=True)
def _(c):
    como(c, "a4a"); ID["e1"] = uno(c, "select public.mi_entrega(%s)", (ID["t1"],))
    return igual(uno(c, "select estado from public.entregas where id = %s", (ID["e1"],)), "borrador")

@prueba("alumno: abrirla de nuevo devuelve la misma")
def _(c): como(c, "a4a"); return igual(uno(c, "select public.mi_entrega(%s)", (ID["t1"],)), ID["e1"])

@prueba("alumno: no puede entregar sin foto")
def _(c): como(c, "a4a"); return falla(c, "select public.entregar(%s)", (ID["e1"],))

@prueba("alumno: no puede registrar foto en carpeta ajena")
def _(c): como(c, "a4a"); return falla(c, "select public.registrar_foto(%s, %s, 1)", (ID["e1"], f"{U['a4b']}/{ID['e1']}/x.jpg"))

@prueba("alumno: no puede subir archivo a carpeta de otro")
def _(c): como(c, "a4a"); return falla(c, "insert into storage.objects (bucket_id, name) values ('carpetas', %s)", (f"{U['a4b']}/{ID['e1']}/x.jpg",))

@prueba("alumno: sube 3 fotos", persistir=True)
def _(c):
    como(c, "a4a")
    for n in (1, 2, 3): subir_foto(c, "a4a", ID["e1"], n)
    return igual(uno(c, "select count(*) from public.entrega_fotos where entrega_id = %s", (ID["e1"],)), 3)

@prueba("alumno: no puede pasar de 3 fotos")
def _(c): como(c, "a4a"); c.execute("insert into storage.objects (bucket_id, name) values ('carpetas', %s)", (f"{U['a4a']}/{ID['e1']}/foto4.jpg",)); return falla(c, "select public.registrar_foto(%s, %s, 1)", (ID["e1"], f"{U['a4a']}/{ID['e1']}/foto4.jpg"))

@prueba("alumno: puede quitar una foto y su archivo mientras no entregó")
def _(c):
    como(c, "a4a"); f = uno(c, "select id from public.entrega_fotos where entrega_id = %s order by id limit 1", (ID["e1"],))
    ruta = uno(c, "select public.quitar_foto(%s)", (f,))
    c.execute("delete from storage.objects where bucket_id = 'carpetas' and name = %s", (ruta,))
    return igual(c.rowcount, 1)

@prueba("compañero: no ve la entrega, las fotos ni los archivos")
def _(c):
    como(c, "a4b")
    return igual((uno(c, "select count(*) from public.entregas"), uno(c, "select count(*) from public.entrega_fotos"),
                  uno(c, "select count(*) from storage.objects where bucket_id = 'carpetas'")), (0, 0, 0))

@prueba("compañero: no puede entregar por otro")
def _(c): como(c, "a4b"); return falla(c, "select public.entregar(%s)", (ID["e1"],))

@prueba("alumno: entrega con hora del servidor, en término", persistir=True)
def _(c):
    como(c, "a4a"); c.execute("select public.entregar(%s, 'Hice el cuadro')", (ID["e1"],))
    c.execute("select estado, entregada_en is not null, fuera_de_termino, comentario_alumno from public.entregas where id = %s", (ID["e1"],))
    return igual(c.fetchone(), ("entregada", True, False, "Hice el cuadro"))

@prueba("alumno: entregada ya no admite fotos")
def _(c): como(c, "a4a"); return falla(c, "select public.registrar_foto(%s, %s, 1)", (ID["e1"], f"{U['a4a']}/{ID['e1']}/otra.jpg"))

@prueba("alumno: entregada ya no deja quitar fotos")
def _(c):
    como(c, "a4a"); f = uno(c, "select id from public.entrega_fotos where entrega_id = %s limit 1", (ID["e1"],))
    return falla(c, "select public.quitar_foto(%s)", (f,))

@prueba("alumno: entregada ya no deja borrar archivos")
def _(c):
    como(c, "a4a"); c.execute("delete from storage.objects where bucket_id = 'carpetas'")
    return igual(c.rowcount, 0)

@prueba("alumno: no puede corregirse")
def _(c): como(c, "a4a"); return falla(c, "select public.devolver(%s, 'visada')", (ID["e1"],))

@prueba("alumno: entrega vencida queda fuera de término")
def _(c):
    como(c, "a4a"); e = uno(c, "select public.mi_entrega(%s)", (ID["tv"],)); subir_foto(c, "a4a", e, 1)
    c.execute("select public.entregar(%s)", (e,))
    return igual(uno(c, "select fuera_de_termino from public.entregas where id = %s", (e,)), True)

# ---------------- docente ----------------
@prueba("docente: ve sus clases (publicada y borrador), no las de 5.°")
def _(c): como(c, "doc2"); return igual(uno(c, "select count(*) from public.clases"), 2)

@prueba("docente: ve apunte y guía")
def _(c): como(c, "doc2"); return igual(uno(c, "select count(*) from public.recursos"), 2)

@prueba("docente: ve la entrega y las fotos de su alumno")
def _(c):
    como(c, "doc2")
    return igual((uno(c, "select count(*) from public.entregas where id = %s", (ID["e1"],)),
                  uno(c, "select count(*) from storage.objects where bucket_id = 'carpetas' and name like %s", (f"{U['a4a']}/{ID['e1']}/%",))), (1, 3))

@prueba("docente: puede subir material a su clase")
def _(c): como(c, "doc2"); c.execute("insert into storage.objects (bucket_id, name) values ('material', %s)", (f"{ID['d4']}/{ID['c1']}/nuevo.pdf",)); return igual(c.rowcount, 1)

@prueba("docente: no puede subir material a otra materia")
def _(c): como(c, "doc2"); return falla(c, "insert into storage.objects (bucket_id, name) values ('material', %s)", (f"{ID['d5']}/{ID['c5']}/x.pdf",))

@prueba("docente: no puede crear clases en otra materia")
def _(c): como(c, "doc2"); return falla(c, "insert into public.clases (dictado_id, numero, titulo) values (%s, 9, 'x')", (ID["d5"],))

@prueba("docente: publica la clase 2")
def _(c):
    como(c, "doc2"); c.execute("update public.clases set estado = 'publicada' where id = %s", (ID["c2"],))
    return igual(uno(c, "select publicada_en is not null from public.clases where id = %s", (ID["c2"],)), True)

@prueba("docente: pide rehacer", persistir=True)
def _(c):
    como(c, "doc2"); c.execute("select public.devolver(%s, 'rehacer', 'Falta el título')", (ID["e1"],))
    return igual(uno(c, "select estado from public.entregas where id = %s", (ID["e1"],)), "rehacer")

@prueba("alumno: ve la devolución con el comentario")
def _(c): como(c, "a4a"); return igual(uno(c, "select comentario from public.devoluciones"), "Falta el título")

@prueba("alumno: rehace (agrega foto) y vuelve a entregar", persistir=True)
def _(c):
    como(c, "a4a")
    f = uno(c, "select id from public.entrega_fotos where entrega_id = %s order by id limit 1", (ID["e1"],))
    ruta = uno(c, "select public.quitar_foto(%s)", (f,))
    c.execute("delete from storage.objects where bucket_id = 'carpetas' and name = %s", (ruta,))
    subir_foto(c, "a4a", ID["e1"], 9); c.execute("select public.entregar(%s)", (ID["e1"],))
    return igual(uno(c, "select estado from public.entregas where id = %s", (ID["e1"],)), "entregada")

@prueba("docente: visa la entrega", persistir=True)
def _(c):
    como(c, "doc2"); c.execute("select public.devolver(%s, 'visada', 'Muy bien')", (ID["e1"],))
    return igual((uno(c, "select estado from public.entregas where id = %s", (ID["e1"],)),
                  uno(c, "select count(*) from public.devoluciones where entrega_id = %s", (ID["e1"],))), ("visada", 2))

@prueba("docente: no puede corregir dos veces una entrega visada")
def _(c): como(c, "doc2"); return falla(c, "select public.devolver(%s, 'rehacer')", (ID["e1"],))

@prueba("docente: las devoluciones no se modifican")
def _(c): como(c, "seba"); return falla(c, "update public.devoluciones set comentario = 'x'")

@prueba("docente: no ve entregas de 5.° ni puede corregirlas")
def _(c):
    c.execute("set local role authenticated")
    c.execute("select set_config('request.jwt.claims', %s, true)", (json.dumps({"sub": U["a5"]}),))
    e5 = uno(c, "select public.mi_entrega(%s)", (ID["t5"],))
    como(c, "doc2")
    return igual((uno(c, "select count(*) from public.entregas where id = %s", (e5,)), falla(c, "select public.devolver(%s, 'visada')", (e5,))[0]), (0, True))

@prueba("docente: no puede corregir un borrador")
def _(c):
    como(c, "a4b"); e = uno(c, "select public.mi_entrega(%s)", (ID["t1"],))
    como(c, "doc2"); return falla(c, "select public.devolver(%s, 'visada')", (e,))

@prueba("admin: ve todas las clases")
def _(c): como(c, "seba"); return igual(uno(c, "select count(*) from public.clases"), 3)

@prueba("auditoría: registra la entrega y las devoluciones")
def _(c):
    return igual(uno(c, "select count(*) >= 3 from public.auditoria where tabla in ('entregas','devoluciones') and registro_id = %s or (tabla = 'devoluciones')", (str(ID["e1"]),)), True)

@prueba("base: RLS activo en todas las tablas nuevas")
def _(c):
    c.execute("select count(*) from pg_tables where schemaname = 'public' and not rowsecurity"); return igual(c.fetchone()[0], 0)

fallas = [r for r in resultados if not r[0]]
for ok, n, d in resultados: print(("OK   " if ok else "FALLA"), n, "" if ok else f"→ {d}")
print(f"\n{len(resultados) - len(fallas)}/{len(resultados)} pruebas OK")
print("TODO OK" if not fallas else "HAY FALLAS")
sys.exit(1 if fallas else 0)
