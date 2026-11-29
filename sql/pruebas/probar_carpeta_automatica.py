#!/usr/bin/env python3
"""Pruebas de 011 + 012 (tareas con nota al visar → Carpeta automática; carpeta a mano; Trabajo = prácticas y trabajos; mis_trabajos).
Base LOCAL descartable. Debe terminar en "TODO OK"."""
import json, sys, uuid
from decimal import Decimal as D
from pathlib import Path
import psycopg2

DSN = sys.argv[1] if len(sys.argv) > 1 else "host=/tmp/pgtest port=5499 user=postgres"
BASE = "aula_prueba_012"
RAIZ = Path(__file__).resolve().parents[1]
adm = psycopg2.connect(DSN + " dbname=postgres"); adm.autocommit = True
with adm.cursor() as c: c.execute(f"drop database if exists {BASE}"); c.execute(f"create database {BASE}")
adm.close()
cx = psycopg2.connect(DSN + f" dbname={BASE}"); cx.autocommit = True
def correr(r):
    with cx.cursor() as c: c.execute(Path(r).read_text(encoding="utf-8"))
correr(RAIZ / "pruebas/00_simulador_supabase.sql")
correr(RAIZ / "migraciones/001_etapa1_fundamentos.sql")
U = {k: str(uuid.uuid4()) for k in ["seba", "a4a", "a4b"]}
with cx.cursor() as c:
    for k, v in U.items(): c.execute("insert into auth.users (id, email) values (%s, %s)", (v, f"{k}@x.invalid"))
    c.execute("select public.alta_docente(%s, 'S', 'C', true)", (U["seba"],))
for m in ["002_datos_iniciales", "003_etapa2a_clases_tareas", "004_foto_perfil", "005_practica_y_notas", "006_trabajos_editar",
          "007_carpeta_estrellas", "008_encuentros", "009_consultas", "010_corregir_alumnos", "011_nota_por_trabajo", "012_carpeta_automatica"]:
    correr(RAIZ / f"migraciones/{m}.sql")
ID = {}
with cx.cursor() as c:
    c.execute("select id from public.cursos where anio_curso = 4"); c4 = c.fetchone()[0]
    c.execute("select id from public.dictados where curso_id = %s", (c4,)); ID["d4"] = c.fetchone()[0]
    c.execute("select p.id from public.periodos p join public.cursos cu on cu.ciclo_id = p.ciclo_id where cu.id = %s and p.orden = 1", (c4,)); ID["p1"] = c.fetchone()[0]
    for k in ["a4a", "a4b"]:
        c.execute("select public.siguiente_legajo(%s)", (c4,)); leg = c.fetchone()[0]
        c.execute("select public.alta_alumno(%s, %s, %s, 'A', %s)", (U[k], leg, k, c4)); ID[k] = c.fetchone()[0]
    c.execute("insert into public.clases (dictado_id, numero, titulo, estado) values (%s, 1, 'Abierta', 'publicada') returning id", (ID["d4"],)); ID["c1"] = c.fetchone()[0]
    c.execute("insert into public.clases (dictado_id, numero, titulo) values (%s, 2, 'Borrador') returning id", (ID["d4"],)); ID["c2"] = c.fetchone()[0]
    ins = "insert into public.actividades (clase_id, tipo, titulo, consigna, orden, cuenta_nota, periodo_id) values (%s, %s, %s, 'x', %s, %s, %s) returning id"
    c.execute(ins, (ID["c1"], 'tarea_carpeta', 'Estadía 1', 1, True, ID["p1"])); ID["tarea"] = c.fetchone()[0]
    c.execute(ins, (ID["c1"], 'tarea_carpeta', 'Tarea sin nota', 2, False, None)); ID["tarea_sn"] = c.fetchone()[0]
    c.execute(ins, (ID["c1"], 'practica', 'Autoevaluación', 3, True, ID["p1"])); ID["auto"] = c.fetchone()[0]
    c.execute(ins, (ID["c2"], 'practica', 'Práctica de clase en borrador', 1, True, ID["p1"])); ID["oculta"] = c.fetchone()[0]
    c.execute(ins, (ID["c1"], 'practica', 'Integradora', 4, True, ID["p1"])); ID["integ"] = c.fetchone()[0]
    c.execute("update public.actividades set intentos_max = 2 where id = %s", (ID["integ"],))
    c.execute("insert into public.intentos (actividad_id, alumno_id, numero, puntaje, puntaje_max, nota) values (%s,%s,1,1,1,6)", (ID["integ"], ID["a4a"]))
    for k, (n1, n2) in {"a4a": (D("4"), D("8")), "a4b": (D("6"), None)}.items():
        c.execute("insert into public.intentos (actividad_id, alumno_id, numero, puntaje, puntaje_max, nota) values (%s,%s,1,1,1,%s)", (ID["auto"], ID[k], n1))
        if n2: c.execute("insert into public.intentos (actividad_id, alumno_id, numero, puntaje, puntaje_max, nota) values (%s,%s,2,1,1,%s)", (ID["auto"], ID[k], n2))
    c.execute("insert into public.intentos (actividad_id, alumno_id, numero, puntaje, puntaje_max, nota) values (%s,%s,1,1,1,10)", (ID["oculta"], ID["a4a"]))
    for k in ["a4a", "a4b"]:
        for t in ["tarea", "tarea_sn"]:
            c.execute("insert into public.entregas (actividad_id, alumno_id, estado, entregada_en) values (%s,%s,'entregada',now()) returning id", (ID[t], ID[k])); ID[f"e_{t}_{k}"] = c.fetchone()[0]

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

@prueba("visar una tarea que cuenta exige nota")
def _(c):
    como(c, "seba"); a = falla(c, "select public.devolver(%s, 'visada', null)", (ID["e_tarea_a4a"],))
    return igual((a[0], 'poné una nota' in a[1]), (True, True))

@prueba("nota fuera de 1–10, nota al pedir rehacer y nota en tarea que no cuenta → rechazadas")
def _(c):
    como(c, "seba")
    a = falla(c, "select public.devolver(%s, 'visada', null, 11)", (ID["e_tarea_a4a"],))[0]
    b = falla(c, "select public.devolver(%s, 'rehacer', 'mal', 5)", (ID["e_tarea_a4a"],))[0]
    d = falla(c, "select public.devolver(%s, 'visada', null, 7)", (ID["e_tarea_sn_a4a"],))[0]
    return igual((a, b, d), (True, True, True))

@prueba("el docente visa con nota; la tarea sin nota se visa como antes", persistir=True)
def _(c):
    como(c, "seba")
    c.execute("select public.devolver(%s, 'visada', 'Bien', 9)", (ID["e_tarea_a4a"],))
    c.execute("select public.devolver(%s, 'visada', null)", (ID["e_tarea_sn_a4a"],))
    c.execute("reset role")
    return igual(uno(c, "select nota from public.devoluciones where entrega_id = %s", (ID["e_tarea_a4a"],)), D("9.00"))

@prueba("un alumno no puede visar ni poner nota")
def _(c): como(c, "a4b"); return igual(falla(c, "select public.devolver(%s, 'visada', null, 10)", (ID["e_tarea_a4b"],))[0], True)

@prueba("planilla: Carpeta automática = nota de la tarea (9); Trabajo = autoevaluación (8) e integradora (6) → 7")
def _(c):
    como(c, "seba")
    c.execute("select carpeta_auto, carpeta, trabajo, tareas_con_nota, trabajos from public.planilla(%s, %s) where alumno_id = %s", (ID["d4"], ID["p1"], ID["a4a"]))
    ca, car, t, n, lista = c.fetchone()
    return igual((ca, car, t, n, sorted(x["tipo"] for x in lista)), (D("9.00"), D("9.00"), D("7.00"), 1, ["autoevaluacion", "carpeta", "practica"]))

@prueba("planilla: el alumno sin tarea visada no tiene carpeta automática; su Trabajo es su autoevaluación")
def _(c):
    como(c, "seba"); c.execute("select carpeta, trabajo from public.planilla(%s, %s) where alumno_id = %s", (ID["d4"], ID["p1"], ID["a4b"]))
    return igual(c.fetchone(), (None, D("6.00")))

@prueba("carpeta a mano: reemplaza a la automática; vacía, vuelve la automática")
def _(c):
    como(c, "seba")
    c.execute("select public.guardar_nota_periodo(%s, %s, %s, 7.5, 8, null)", (ID["d4"], ID["p1"], ID["a4a"]))
    a = uno(c, "select carpeta from public.planilla(%s, %s) where alumno_id = %s", (ID["d4"], ID["p1"], ID["a4a"]))
    n = uno(c, "select nota from public.planilla(%s, %s) where alumno_id = %s", (ID["d4"], ID["p1"], ID["a4a"]))
    c.execute("select public.guardar_nota_periodo(%s, %s, %s, null, 8, null)", (ID["d4"], ID["p1"], ID["a4a"]))
    b = uno(c, "select carpeta from public.planilla(%s, %s) where alumno_id = %s", (ID["d4"], ID["p1"], ID["a4a"]))
    return igual((a, n, b), (D("7.50"), D("7.50"), D("9.00")))

@prueba("carpeta a mano fuera de 1–10 → rechazada; un alumno no puede cargarla")
def _(c):
    como(c, "seba"); a = falla(c, "select public.guardar_nota_periodo(%s, %s, %s, 11, null, null)", (ID["d4"], ID["p1"], ID["a4a"]))
    como(c, "a4a"); b = falla(c, "select public.guardar_nota_periodo(%s, %s, %s, 10, null, null)", (ID["d4"], ID["p1"], ID["a4a"]))[0]
    return igual((a[0], 'Carpeta' in a[1], b), (True, True, True))

@prueba("mis_trabajos: el alumno ve sus notas con categoría y clase, sin las de clases cerradas")
def _(c):
    como(c, "a4a"); c.execute("select titulo, tipo, nota, clase_numero from public.mis_trabajos() order by titulo")
    return igual(c.fetchall(), [("Autoevaluación", "autoevaluacion", D("8.00"), 1), ("Estadía 1", "carpeta", D("9.00"), 1), ("Integradora", "practica", D("6.00"), 1)])

@prueba("mis_trabajos: cada alumno ve solo lo suyo")
def _(c):
    como(c, "a4b"); c.execute("select titulo, nota from public.mis_trabajos()")
    return igual(c.fetchall(), [("Autoevaluación", D("6.00"))])

@prueba("revisar: si se pide rehacer y se vuelve a visar, vale la última nota en Carpeta")
def _(c):
    c.execute("update public.entregas set estado = 'entregada' where id = %s", (ID["e_tarea_a4a"],))
    como(c, "seba"); c.execute("select public.devolver(%s, 'visada', null, 5)", (ID["e_tarea_a4a"],))
    c.execute("select carpeta, trabajo from public.planilla(%s, %s) where alumno_id = %s", (ID["d4"], ID["p1"], ID["a4a"])); r = c.fetchone()
    como(c, "a4a"); n = uno(c, "select nota from public.mis_trabajos() where tipo = 'carpeta'")
    return igual((r, n), ((D("5.00"), D("7.00")), D("5.00")))

@prueba("la nota de una devolución no se puede cambiar ni borrar")
def _(c):
    a = falla(c, "update public.devoluciones set nota = 10 where entrega_id = %s", (ID["e_tarea_a4a"],))[0]
    b = falla(c, "delete from public.devoluciones where entrega_id = %s", (ID["e_tarea_a4a"],))[0]
    return igual((a, b), (True, True))

@prueba("una tarea que cuenta sin cuatrimestre → rechazada")
def _(c):
    return igual(falla(c, "insert into public.actividades (clase_id, tipo, titulo, consigna, orden, cuenta_nota) values (%s, 'tarea_carpeta', 'x', 'x', 9, true)", (ID["c1"],))[0], True)

ok = sum(r[0] for r in res)
for r in res: print(("OK  " if r[0] else "FALLA ") + r[1] + ("" if r[0] else f"  → {r[2]}"))
print(f"{ok}/{len(res)} pruebas OK"); print("TODO OK" if ok == len(res) else "HAY FALLAS")
