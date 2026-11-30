#!/usr/bin/env python3
"""Pruebas de 013 (modo prueba, encuentro de examen, eliminar clase, resetear consultas, eliminar alumno con actividad).
Base LOCAL descartable. Debe terminar en "TODO OK"."""
import json, sys, uuid
from decimal import Decimal as D
from pathlib import Path
import psycopg2

DSN = sys.argv[1] if len(sys.argv) > 1 else "host=/tmp/pgtest port=5499 user=postgres"
BASE = "aula_prueba_013"
RAIZ = Path(__file__).resolve().parents[1]
adm = psycopg2.connect(DSN + " dbname=postgres"); adm.autocommit = True
with adm.cursor() as c: c.execute(f"drop database if exists {BASE}"); c.execute(f"create database {BASE}")
adm.close()
cx = psycopg2.connect(DSN + f" dbname={BASE}"); cx.autocommit = True
def correr(r):
    with cx.cursor() as c: c.execute(Path(r).read_text(encoding="utf-8"))
correr(RAIZ / "pruebas/00_simulador_supabase.sql")
correr(RAIZ / "migraciones/001_etapa1_fundamentos.sql")
U = {k: str(uuid.uuid4()) for k in ["seba", "otro", "a4a", "a4b"]}
with cx.cursor() as c:
    for k, v in U.items(): c.execute("insert into auth.users (id, email) values (%s, %s)", (v, f"{k}@x.invalid"))
    c.execute("select public.alta_docente(%s, 'S', 'C', true)", (U["seba"],))
    c.execute("select public.alta_docente(%s, 'O', 'D', false)", (U["otro"],))
for m in ["002_datos_iniciales", "003_etapa2a_clases_tareas", "004_foto_perfil", "005_practica_y_notas", "006_trabajos_editar",
          "007_carpeta_estrellas", "008_encuentros", "009_consultas", "010_corregir_alumnos", "011_nota_por_trabajo", "012_carpeta_automatica", "013_modo_prueba_examen_borrados"]:
    correr(RAIZ / f"migraciones/{m}.sql")
ID = {}
with cx.cursor() as c:
    c.execute("select id from public.cursos where anio_curso = 4"); c4 = c.fetchone()[0]
    c.execute("select id from public.dictados where curso_id = %s", (c4,)); ID["d4"] = c.fetchone()[0]
    c.execute("select p.id from public.periodos p join public.cursos cu on cu.ciclo_id = p.ciclo_id where cu.id = %s and p.orden = 1", (c4,)); ID["p1"] = c.fetchone()[0]
    c.execute("select id from public.docentes where user_id = %s", (U["seba"],)); ID["doc"] = c.fetchone()[0]
    c.execute("select ciclo_id from public.cursos where id = %s", (c4,)); ciclo = c.fetchone()[0]
    c.execute("select fecha_inicio from public.ciclos_lectivos where id = %s", (ciclo,)); f0 = c.fetchone()[0]
    c.execute("insert into public.encuentros (ciclo_id, fecha) values (%s, %s) returning id", (ciclo, f0)); ID["enc"] = c.fetchone()[0]
    for k in ["a4a", "a4b"]:
        c.execute("select public.siguiente_legajo(%s)", (c4,)); leg = c.fetchone()[0]
        c.execute("select public.alta_alumno(%s, %s, %s, 'A', %s)", (U[k], leg, k, c4)); ID[k] = c.fetchone()[0]
    for n, (t, e) in enumerate([("Con trabajo", "publicada"), ("Borrador", "borrador")], 1):
        c.execute("insert into public.clases (dictado_id, numero, titulo, estado) values (%s, %s, %s, %s) returning id", (ID["d4"], n, t, e)); ID[f"c{n}"] = c.fetchone()[0]
        c.execute("insert into public.recursos (clase_id, tipo, titulo, ruta) values (%s, 'apunte', 'A', %s)", (ID[f"c{n}"], f"1/{n}/apunte.pdf"))
        ins = "insert into public.actividades (clase_id, tipo, titulo, consigna, orden, cuenta_nota, periodo_id) values (%s, %s, %s, 'x', %s, true, %s) returning id"
        c.execute(ins, (ID[f"c{n}"], 'tarea_carpeta', 'Tarea', 1, ID["p1"])); ID[f"t{n}"] = c.fetchone()[0]
        c.execute(ins, (ID[f"c{n}"], 'practica', 'Práctica', 2, ID["p1"])); ID[f"p{n}"] = c.fetchone()[0]
        c.execute("insert into public.items (actividad_id, orden, tipo, enunciado) values (%s, 1, 'vf', 'x') returning id", (ID[f"p{n}"],)); ID[f"i{n}"] = c.fetchone()[0]
        c.execute("insert into public.items_clave (item_id, correcta) values (%s, 'true')", (ID[f"i{n}"],))
    c.execute("insert into public.entregas (actividad_id, alumno_id, estado, entregada_en) values (%s,%s,'entregada',now()) returning id", (ID["t1"], ID["a4a"])); ID["e"] = c.fetchone()[0]
    c.execute("insert into public.entrega_fotos (entrega_id, ruta) values (%s, 'x/foto1.jpg')", (ID["e"],))
    c.execute("insert into public.devoluciones (entrega_id, docente_id, resultado) values (%s, %s, 'rehacer')", (ID["e"], ID["doc"]))
    c.execute("insert into public.intentos (actividad_id, alumno_id, numero, puntaje, puntaje_max, nota) values (%s,%s,1,1,1,10) returning id", (ID["p1"], ID["a4a"])); it = c.fetchone()[0]
    c.execute("insert into public.respuestas_intento (intento_id, item_id, valor, correcta) values (%s, %s, 'true', true)", (it, ID["i1"]))
    for cl in (ID["c1"], None):
        c.execute("insert into public.consultas (dictado_id, alumno_id, clase_id, asunto) values (%s,%s,%s,'Duda') returning id", (ID["d4"], ID["a4b"], cl)); q = c.fetchone()[0]
        c.execute("insert into public.mensajes_consulta (consulta_id, autor, texto) values (%s, 'alumno', 'hola')", (q,))
    c.execute("insert into public.notas_periodo (dictado_id, periodo_id, alumno_id, examen, docente_id) values (%s,%s,%s,8,%s)", (ID["d4"], ID["p1"], ID["a4b"], ID["doc"]))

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


@prueba("marcar examen: el admin sí, el alumno no; el alumno lo ve")
def _(c):
    como(c, "a4a"); a = falla(c, "select public.marcar_examen(%s, true)", (ID["enc"],))[0]
    como(c, "seba"); c.execute("select public.marcar_examen(%s, true)", (ID["enc"],))
    como(c, "a4a"); v = uno(c, "select es_examen from public.encuentros where id = %s", (ID["enc"],))
    return igual((a, v), (True, True))

@prueba("modo prueba: arranca prendido, solo el admin lo cambia, todos lo leen")
def _(c):
    como(c, "a4a"); leer = uno(c, "select modo_prueba from public.configuracion")
    a = falla(c, "select public.fijar_modo_prueba(false)")[0]
    como(c, "otro"); b = falla(c, "select public.fijar_modo_prueba(false)")[0]
    como(c, "seba"); c.execute("select public.fijar_modo_prueba(false)"); v = uno(c, "select modo_prueba from public.configuracion")
    return igual((leer, a, b, v), (True, True, True, False))

@prueba("eliminar clase sin actividad: borra actividades, ítems, claves y material, y devuelve la ruta")
def _(c):
    como(c, "seba"); r = uno(c, "select public.eliminar_clase(%s)", (ID["c2"],))
    c.execute("reset role")
    n = uno(c, "select (select count(*) from public.clases where id = %s) + (select count(*) from public.actividades where clase_id = %s) + (select count(*) from public.items where id = %s) + (select count(*) from public.items_clave where item_id = %s)", (ID["c2"], ID["c2"], ID["i2"], ID["i2"]))
    return igual((r, n), (["1/2/apunte.pdf"], 0))

@prueba("eliminar clase con trabajos de alumnos y sin modo prueba → rechazado")
def _(c):
    como(c, "seba"); c.execute("select public.fijar_modo_prueba(false)")
    a = falla(c, "select public.eliminar_clase(%s)", (ID["c1"],))
    return igual((a[0], 'Despublicala' in a[1]), (True, True))

@prueba("alumno y docente de otra materia no pueden eliminar una clase")
def _(c):
    como(c, "a4a"); a = falla(c, "select public.eliminar_clase(%s)", (ID["c2"],))[0]
    como(c, "otro"); b = falla(c, "select public.eliminar_clase(%s)", (ID["c2"],))[0]
    return igual((a, b), (True, True))

@prueba("en modo prueba se elimina la clase con todo: entregas, fotos (a la cola), devoluciones, intentos, consultas de la clase")
def _(c):
    como(c, "seba"); c.execute("select public.eliminar_clase(%s)", (ID["c1"],))
    c.execute("reset role")
    q = lambda s: uno(c, s)
    r = (q("select count(*) from public.entregas"), q("select count(*) from public.entrega_fotos"), q("select count(*) from public.devoluciones"),
         q("select count(*) from public.intentos"), q("select count(*) from public.respuestas_intento"),
         q("select count(*) from public.consultas"), q("select count(*) from public.mensajes_consulta"),
         q("select count(*) from public.fotos_por_borrar where bucket = 'carpetas' and ruta = 'x/foto1.jpg'"))
    return igual(r, (0, 0, 0, 0, 0, 1, 1, 1))

@prueba("fuera de estas funciones, las notas, intentos, devoluciones y mensajes siguen sin poder borrarse")
def _(c):
    a = falla(c, "delete from public.notas_periodo")[0]; b = falla(c, "delete from public.intentos")[0]
    d = falla(c, "delete from public.devoluciones")[0]; e = falla(c, "delete from public.mensajes_consulta")[0]
    return igual((a, b, d, e), (True, True, True, True))

@prueba("la marca de purga se apaga al terminar la eliminación, y después no se puede borrar una nota")
def _(c):
    como(c, "seba"); c.execute("select public.eliminar_clase(%s)", (ID["c1"],))
    m = uno(c, "select coalesce(current_setting('aula.purga', true), '')")
    c.execute("reset role"); a = falla(c, "delete from public.notas_periodo")[0]
    return igual((m, a), ("off", True))

@prueba("resetear consultas: el admin sí (devuelve cuántas); alumno y docente común no")
def _(c):
    como(c, "a4a"); a = falla(c, "select public.resetear_consultas(%s)", (ID["d4"],))[0]
    como(c, "otro"); b = falla(c, "select public.resetear_consultas(%s)", (ID["d4"],))[0]
    como(c, "seba"); n = uno(c, "select public.resetear_consultas(%s)", (ID["d4"],))
    c.execute("reset role"); r = uno(c, "select count(*) from public.consultas") + uno(c, "select count(*) from public.mensajes_consulta")
    return igual((a, b, n, r), (True, True, 2, 0))

@prueba("eliminar alumno con actividad sin modo prueba → rechazado")
def _(c):
    c.execute("update public.configuracion set modo_prueba = false")
    a = falla(c, "select public.eliminar_alumno_sin_actividad(%s, %s)", (ID["a4b"], U["seba"]))
    return igual((a[0], 'dalo de baja' in a[1]), (True, True))

@prueba("en modo prueba se elimina el alumno con notas y consultas; devuelve su usuario", persistir=True)
def _(c):
    u = uno(c, "select public.eliminar_alumno_sin_actividad(%s, %s)", (ID["a4b"], U["seba"]))
    r = (uno(c, "select count(*) from public.alumnos where id = %s", (ID["a4b"],)), uno(c, "select count(*) from public.notas_periodo where alumno_id = %s", (ID["a4b"],)),
         uno(c, "select count(*) from public.consultas where alumno_id = %s", (ID["a4b"],)), uno(c, "select count(*) from public.inscripciones where alumno_id = %s", (ID["a4b"],)))
    return igual((str(u), r), (U["a4b"], (0, 0, 0, 0)))

@prueba("el alumno no puede llamar a la eliminación directa")
def _(c):
    como(c, "a4a"); return igual(falla(c, "select public.eliminar_alumno_sin_actividad(%s, %s)", (ID["a4a"], U["a4a"]))[0], True)

@prueba("todo queda en la auditoría")
def _(c): return igual(uno(c, "select count(*) > 0 from public.auditoria where tabla in ('clases','configuracion','encuentros')"), True)

ok = sum(r[0] for r in res)
for r in res: print(("OK  " if r[0] else "FALLA ") + r[1] + ("" if r[0] else f"  → {r[2]}"))
print(f"{ok}/{len(res)} pruebas OK"); print("TODO OK" if ok == len(res) else "HAY FALLAS")
