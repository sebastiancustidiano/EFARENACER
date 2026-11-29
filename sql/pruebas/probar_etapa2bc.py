#!/usr/bin/env python3
"""Pruebas de la Etapa 2b+2c (práctica autocorregida y notas). Base LOCAL descartable. Debe terminar en "TODO OK"."""
import json, sys, uuid
from decimal import Decimal as D
from pathlib import Path
import psycopg2

DSN = sys.argv[1] if len(sys.argv) > 1 else "host=/tmp/pgtest port=5499 user=postgres"
BASE = "aula_prueba_2bc"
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
for m in ["002_datos_iniciales", "003_etapa2a_clases_tareas", "004_foto_perfil", "005_practica_y_notas", "006_trabajos_editar", "007_carpeta_estrellas"]:
    correr(RAIZ / f"migraciones/{m}.sql")
ID = {}
with cx.cursor() as c:
    c.execute("select public.alta_docente(%s, 'D', 'P', false)", (U["doc2"],))
    c.execute("select id from public.cursos where anio_curso = 4"); c4 = c.fetchone()[0]
    c.execute("select id from public.cursos where anio_curso = 5"); c5 = c.fetchone()[0]
    c.execute("update public.dictados set docente_id = (select id from public.docentes where user_id = %s) where curso_id = %s returning id", (U["doc2"], c4)); ID["d4"] = c.fetchone()[0]
    c.execute("select id from public.dictados where curso_id = %s", (c5,)); ID["d5"] = c.fetchone()[0]
    c.execute("select id from public.periodos where orden = 1"); ID["p1"] = c.fetchone()[0]
    c.execute("select id from public.periodos where orden = 2"); ID["p2"] = c.fetchone()[0]
    for k, cu in [("a4a", c4), ("a4b", c4), ("a5", c5)]:
        c.execute("select public.siguiente_legajo(%s)", (cu,)); leg = c.fetchone()[0]
        c.execute("select public.alta_alumno(%s, %s, %s, 'A', %s) ", (U[k], leg, k, cu)); ID[k] = c.fetchone()[0]
    c.execute("insert into public.clases (dictado_id, numero, fecha, titulo, estado) values (%s, 1, '2027-04-10', 'Mercado', 'publicada') returning id", (ID["d4"],)); ID["c1"] = c.fetchone()[0]
    c.execute("insert into public.actividades (clase_id, titulo, consigna) values (%s, 'Tarea', 'x') returning id", (ID["c1"],)); ID["tarea"] = c.fetchone()[0]
    c.execute("""insert into public.actividades (clase_id, tipo, titulo, consigna, cuenta_nota, intentos_max, periodo_id, orden)
                 values (%s, 'practica', 'Práctica que cuenta', 'Respondé', true, 2, %s, 2) returning id""", (ID["c1"], ID["p1"])); ID["pr"] = c.fetchone()[0]
    c.execute("""insert into public.actividades (clase_id, tipo, titulo, consigna, orden, mostrar_correccion)
                 values (%s, 'practica', 'Repaso', 'Repasá', 3, false) returning id""", (ID["c1"],)); ID["rep"] = c.fetchone()[0]
    items = [("opcion", "¿Qué pasa con el precio si hay mucha oferta?", json.dumps(["Sube", "Baja", "No cambia"]), "1", "Con más oferta, el precio baja."),
             ("vf", "El equilibrio es donde se cruzan oferta y demanda.", None, "true", "Correcto."),
             ("corta", "¿Cómo se llama el punto donde se cruzan las curvas?", None, json.dumps(["punto de equilibrio", "equilibrio"]), "Es el equilibrio.")]
    ID["items"] = []
    for n, (t, e, o, k, x) in enumerate(items, 1):
        c.execute("insert into public.items (actividad_id, orden, tipo, enunciado, opciones) values (%s, %s, %s, %s, %s) returning id", (ID["pr"], n, t, e, o)); i = c.fetchone()[0]
        c.execute("insert into public.items_clave (item_id, correcta, explicacion) values (%s, %s, %s)", (i, k, x)); ID["items"].append(i)
    c.execute("insert into public.items (actividad_id, orden, tipo, enunciado) values (%s, 1, 'vf', 'x') returning id", (ID["rep"],)); i = c.fetchone()[0]
    c.execute("insert into public.items_clave (item_id, correcta, explicacion) values (%s, 'false', 'secreto')", (i,)); ID["item_rep"] = i
    # 5.°: práctica de otra materia
    c.execute("insert into public.clases (dictado_id, numero, titulo, estado) values (%s, 1, 'Contrato', 'publicada') returning id", (ID["d5"],)); c5c = c.fetchone()[0]
    c.execute("insert into public.actividades (clase_id, tipo, titulo, consigna) values (%s, 'practica', 'P5', 'x') returning id", (c5c,)); ID["pr5"] = c.fetchone()[0]
    c.execute("insert into public.items (actividad_id, orden, tipo, enunciado) values (%s, 1, 'vf', 'x') returning id", (ID["pr5"],)); i5 = c.fetchone()[0]
    c.execute("insert into public.items_clave (item_id, correcta) values (%s, 'true')", (i5,))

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
I = ID["items"]
bien = json.dumps({str(I[0]): 1, str(I[1]): True, str(I[2]): "  Punto de EQUILIBRIO "})
mal = json.dumps({str(I[0]): 0, str(I[1]): False, str(I[2]): "no sé"})

# ---------- práctica ----------
@prueba("alumno: ve las preguntas")
def _(c): como(c, "a4a"); return igual(uno(c, "select count(*) from public.items"), 4)

@prueba("alumno: NO puede leer las respuestas correctas")
def _(c): como(c, "a4a"); return igual(uno(c, "select count(*) from public.items_clave"), 0)

@prueba("alumno: no puede escribir intentos directo")
def _(c): como(c, "a4a"); return falla(c, "insert into public.intentos (actividad_id, alumno_id, numero, puntaje, puntaje_max, nota) values (%s, %s, 1, 3, 3, 10)", (ID["pr"], ID["a4a"]))

@prueba("alumno: rinde mal → nota mínima 1 y detalle con correcciones", persistir=True)
def _(c):
    como(c, "a4a"); r = uno(c, "select public.rendir_practica(%s, %s)", (ID["pr"], mal))
    return igual((r["nota"], r["quedan"], r["detalle"][0]["respuesta_correcta"], "valor" in r["detalle"][0]), (1, 1, 1, False))

@prueba("alumno: rinde bien (acepta mayúsculas, espacios y variantes) → 10", persistir=True)
def _(c):
    como(c, "a4a"); r = uno(c, "select public.rendir_practica(%s, %s)", (ID["pr"], bien))
    return igual((r["puntaje"], r["nota"], r["quedan"]), (3, 10, 0))

@prueba("alumno: no puede pasar el máximo de intentos")
def _(c): como(c, "a4a"); return falla(c, "select public.rendir_practica(%s, %s)", (ID["pr"], bien))

@prueba("alumno: repaso sin corrección visible no muestra la respuesta")
def _(c):
    como(c, "a4a"); r = uno(c, "select public.rendir_practica(%s, %s)", (ID["rep"], json.dumps({str(ID["item_rep"]): True})))
    return igual((r["detalle"][0]["respuesta_correcta"], r["detalle"][0]["explicacion"], r["quedan"]), (None, None, None))

@prueba("alumno: ve su intento anterior con detalle")
def _(c):
    como(c, "a4a"); i = uno(c, "select id from public.intentos where numero = 1 and actividad_id = %s", (ID["pr"],))
    return igual(len(uno(c, "select public.detalle_intento(%s)", (i,))["detalle"]), 3)

@prueba("compañero: no ve los intentos ajenos")
def _(c): como(c, "a4b"); return igual(uno(c, "select count(*) from public.intentos"), 0)

@prueba("compañero: no puede ver el detalle de un intento ajeno")
def _(c):
    i = uno(c, "select id from public.intentos limit 1"); como(c, "a4b"); return falla(c, "select public.detalle_intento(%s)", (i,))

@prueba("intentos: no se modifican")
def _(c): return falla(c, "update public.intentos set nota = 10")

@prueba("alumno de 5.°: no puede rendir la práctica de 4.°")
def _(c): como(c, "a5"); return falla(c, "select public.rendir_practica(%s, %s)", (ID["pr"], bien))

@prueba("docente: ve las claves y los intentos de su materia")
def _(c): como(c, "doc2"); return igual((uno(c, "select count(*) from public.items_clave"), uno(c, "select count(*) from public.intentos")), (4, 2))

@prueba("docente: no ve la clave de otra materia")
def _(c): como(c, "doc2"); return igual(uno(c, "select count(*) from public.items_clave k join public.items i on i.id = k.item_id where i.actividad_id = %s", (ID["pr5"],)), 0)

@prueba("base: práctica que cuenta exige cuatrimestre")
def _(c): return falla(c, "insert into public.actividades (clase_id, tipo, titulo, consigna, cuenta_nota) values (%s, 'practica', 'x', 'x', true)", (ID["c1"],))

# ---------- notas ----------
@prueba("alumno: no puede cargar notas")
def _(c): como(c, "a4a"); return falla(c, "select public.guardar_nota_periodo(%s, %s, %s, 5, 5, 10)", (ID["d4"], ID["p1"], ID["a4a"]))

@prueba("alumno: no puede ver la planilla")
def _(c): como(c, "a4a"); return falla(c, "select * from public.planilla(%s, %s)", (ID["d4"], ID["p1"]))

@prueba("docente: no puede cargar notas en otra materia")
def _(c): como(c, "doc2"); return falla(c, "select public.guardar_nota_periodo(%s, %s, %s, 5, 5, 10)", (ID["d5"], ID["p1"], ID["a5"]))

@prueba("docente: no puede cargar nota a un alumno de otro curso")
def _(c): como(c, "doc2"); return falla(c, "select public.guardar_nota_periodo(%s, %s, %s, 5, 5, 10)", (ID["d4"], ID["p1"], ID["a5"]))

@prueba("docente: carga carpeta, examen y un trabajo", persistir=True)
def _(c):
    como(c, "doc2")
    c.execute("select public.guardar_nota_periodo(%s, %s, %s, 5, 3, 8, 'Bien')", (ID["d4"], ID["p1"], ID["a4a"]))
    t = uno(c, "select public.crear_trabajo(%s, %s, 'TP de campo')", (ID["d4"], ID["p1"]))
    c.execute("select public.guardar_nota_trabajo(%s, %s, 7)", (t, ID["a4a"]))
    return True, ""

@prueba("planilla: carpeta 8, trabajo = promedio(7, mejor práctica 10) = 8.5, nota 8.17, promedio 8")
def _(c):
    como(c, "doc2"); c.execute("select carpeta, trabajo, nota, promedio, jsonb_array_length(trabajos) from public.planilla(%s, %s) where alumno_id = %s", (ID["d4"], ID["p1"], ID["a4a"]))
    return igual(c.fetchone(), (D("8.0"), D("8.50"), D("8.17"), 8, 2))

@prueba("planilla: completitud sugerida según tareas visadas")
def _(c):
    como(c, "a4a"); e = uno(c, "select public.mi_entrega(%s)", (ID["tarea"],))
    c.execute("insert into storage.objects (bucket_id, name) values ('carpetas', %s)", (f"{U['a4a']}/{e}/f.jpg",))
    c.execute("select public.registrar_foto(%s, %s, 1)", (e, f"{U['a4a']}/{e}/f.jpg")); c.execute("select public.entregar(%s)", (e,))
    como(c, "doc2"); c.execute("select public.devolver(%s, 'visada')", (e,))
    c.execute("select tareas_total, tareas_visadas, completitud_sugerida from public.planilla(%s, %s) where alumno_id = %s", (ID["d4"], ID["p1"], ID["a4a"]))
    return igual(c.fetchone(), (1, 1, D("5")))

@prueba("planilla: corregir una nota agrega historial y vale la última")
def _(c):
    como(c, "doc2"); c.execute("select public.guardar_nota_periodo(%s, %s, %s, 5, 5, 9)", (ID["d4"], ID["p1"], ID["a4a"]))
    c.execute("select examen, carpeta from public.planilla(%s, %s) where alumno_id = %s", (ID["d4"], ID["p1"], ID["a4a"]))
    return igual((c.fetchone(), uno(c, "select count(*) from public.notas_periodo where alumno_id = %s", (ID["a4a"],))), ((D("9.00"), D("10.0")), 2))

@prueba("notas: no se modifican ni se borran")
def _(c): return falla(c, "update public.notas_periodo set examen = 10")

@prueba("redondeo: 6,50 sube a 7 y 6,49 queda en 6")
def _(c):
    c.execute("select floor(6.50 + 0.5)::int, floor(6.49 + 0.5)::int"); return igual(c.fetchone(), (7, 6))

@prueba("alumno: antes de publicar no ve notas")
def _(c): como(c, "a4a"); return igual(uno(c, "select count(*) from public.mis_notas()"), 0)

@prueba("alumno: no puede leer las tablas de notas directo")
def _(c): como(c, "a4a"); return igual((uno(c, "select count(*) from public.notas_periodo"), uno(c, "select count(*) from public.notas_trabajo")), (0, 0))

@prueba("docente: publica el 1.er cuatrimestre", persistir=True)
def _(c): como(c, "doc2"); c.execute("select public.publicar_notas(%s, %s, true)", (ID["d4"], ID["p1"])); return True, ""

@prueba("alumno: ve su nota publicada")
def _(c):
    como(c, "a4a"); c.execute("select materia, carpeta, examen, trabajo, nota, promedio from public.mis_notas()")
    return igual(c.fetchall(), [("Economía", D("8.0"), D("8.00"), D("8.50"), D("8.17"), 8)])

@prueba("compañero: ve solo su fila (vacía de notas)")
def _(c):
    como(c, "a4b"); c.execute("select nota from public.mis_notas()"); return igual(c.fetchall(), [(None,)])

@prueba("anual: promedio términos y quién no llega a 7")
def _(c):
    como(c, "doc2")
    for a, cc, pp, ex in [("a4a", 4, 2, 6), ("a4b", 3, 1, 5)]:
        c.execute("select public.guardar_nota_periodo(%s, %s, %s, %s, %s, %s)", (ID["d4"], ID["p2"], ID[a], cc, pp, ex))
    t = uno(c, "select public.crear_trabajo(%s, %s, 'TP2')", (ID["d4"], ID["p2"]))
    c.execute("select public.guardar_nota_trabajo(%s, %s, 6)", (t, ID["a4a"]))
    c.execute("select public.guardar_examen_final(%s, %s, 'diciembre', 7)", (ID["d4"], ID["a4b"]))
    c.execute("select legajo, prom1, prom2, promedio_terminos, llega, diciembre from public.planilla_anual(%s) order by legajo", (ID["d4"],))
    filas = c.fetchall()
    # a4a: p1 = 8 ; p2 = (6 + 6 + 6)/3 = 6 → (8+6)/2 = 7 → llega. a4b: sin p1 completo → null
    return igual([(f[1], f[2], f[3], f[4], f[5]) for f in filas], [(8, 6, D("7.00"), True, None), (None, None, None, None, D("7.00"))])

@prueba("auditoría: registra las notas")
def _(c): return igual(uno(c, "select count(*) > 0 from public.auditoria where tabla = 'notas_periodo'"), True)

@prueba("base: RLS en todas las tablas")
def _(c): return igual(uno(c, "select count(*) from pg_tables where schemaname = 'public' and not rowsecurity"), 0)

# ── 006: renombrar y eliminar trabajos ──
def tp(c, titulo="TP de campo"): return uno(c, "select id from public.trabajos_calificables where titulo = %s and eliminado_en is null", (titulo,))

@prueba("006: el docente renombra un trabajo y la nota sigue")
def _(c):
    t = tp(c); como(c, "doc2"); c.execute("select public.renombrar_trabajo(%s, ' TP de campo: mandioca ')", (t,))
    c.execute("select trabajo, trabajos from public.planilla(%s, %s) where alumno_id = %s", (ID["d4"], ID["p1"], ID["a4a"])); tr, js = c.fetchone()
    return igual((tr, sorted(x["titulo"] for x in js)), (D("8.50"), ["Práctica que cuenta", "TP de campo: mandioca"]))

@prueba("006: un docente no puede tocar trabajos de otra materia")
def _(c):
    como(c, "seba"); t = uno(c, "select public.crear_trabajo(%s, %s, 'TP de 5.°')", (ID["d5"], ID["p1"])); como(c, "doc2")
    return igual((falla(c, "select public.renombrar_trabajo(%s, 'x')", (t,))[0], falla(c, "select public.eliminar_trabajo(%s)", (t,))[0]), (True, True))

@prueba("006: el alumno no puede renombrar ni eliminar")
def _(c):
    t = tp(c); como(c, "a4a")
    return igual((falla(c, "select public.renombrar_trabajo(%s, 'x')", (t,))[0], falla(c, "select public.eliminar_trabajo(%s)", (t,))[0]), (True, True))

@prueba("006: nombre repetido o vacío → mensaje claro")
def _(c):
    t = tp(c); como(c, "doc2")
    a = falla(c, "select public.crear_trabajo(%s, %s, 'tp de campo')", (ID["d4"], ID["p1"]))
    b = falla(c, "select public.renombrar_trabajo(%s, '   ')", (t,))
    return igual((a[0], 'Ya hay un trabajo' in a[1], b[0], 'Escribí un nombre' in b[1]), (True, True, True, True))

@prueba("006: eliminar saca el trabajo del promedio y conserva sus notas", persistir=True)
def _(c):
    t = tp(c); como(c, "doc2"); c.execute("select public.eliminar_trabajo(%s)", (t,))
    c.execute("select trabajo from public.planilla(%s, %s) where alumno_id = %s", (ID["d4"], ID["p1"], ID["a4a"])); tr = c.fetchone()[0]
    notas = uno(c, "select count(*) from public.notas_trabajo where trabajo_id = %s", (t,))
    return igual((tr, notas), (D("10.00"), 1))

@prueba("006: un trabajo eliminado no admite notas ni cambios; el nombre se puede reusar")
def _(c):
    t = uno(c, "select id from public.trabajos_calificables where eliminado_en is not null limit 1"); como(c, "doc2")
    a = falla(c, "select public.guardar_nota_trabajo(%s, %s, 9)", (t, ID["a4a"]))[0]
    b = falla(c, "select public.renombrar_trabajo(%s, 'otro')", (t,))[0]
    n = uno(c, "select public.crear_trabajo(%s, %s, 'TP de campo')", (ID["d4"], ID["p1"])) is not None
    return igual((a, b, n), (True, True, True))


# ── 007: carpeta con estrellas ──
@prueba("007: completitud y prolijidad solo de 1 a 5 estrellas enteras")
def _(c):
    como(c, "doc2"); q = "select public.guardar_nota_periodo(%s, %s, %s, %s, %s, 8)"
    r = [falla(c, q, (ID["d4"], ID["p1"], ID["a4a"], cc, pp)) for cc, pp in [(6, 3), (0, 3), (3, 6), (2.5, 3)]]
    return igual([(x[0], 'estrellas' in x[1]) for x in r], [(True, True)] * 4)

@prueba("007: carpeta = suma de estrellas (1+1 = 2, 5+5 = 10)")
def _(c):
    como(c, "doc2"); out = []
    for cc, pp in [(1, 1), (5, 5), (3, 4)]:
        c.execute("select public.guardar_nota_periodo(%s, %s, %s, %s, %s, 8)", (ID["d4"], ID["p1"], ID["a4b"], cc, pp))
        out.append(uno(c, "select carpeta from public.planilla(%s, %s) where alumno_id = %s", (ID["d4"], ID["p1"], ID["a4b"])))
    return igual(out, [D("2"), D("10"), D("7")])

@prueba("007: sugerida sin tareas visadas = 1 estrella")
def _(c):
    como(c, "doc2"); return igual(uno(c, "select completitud_sugerida from public.planilla(%s, %s) where alumno_id = %s", (ID["d4"], ID["p1"], ID["a4b"])), D("1"))

f = [r for r in res if not r[0]]
for ok, n, d in res: print("OK   " if ok else "FALLA", n, "" if ok else f"→ {d}")
print(f"\n{len(res) - len(f)}/{len(res)} pruebas OK"); print("TODO OK" if not f else "HAY FALLAS"); sys.exit(1 if f else 0)
