#!/usr/bin/env python3
"""Pruebas de 008 (encuentros y desbloqueo programado) y 009 (consultas). Base LOCAL descartable. Debe terminar en "TODO OK"."""
import json, sys, uuid
from pathlib import Path
import psycopg2

DSN = sys.argv[1] if len(sys.argv) > 1 else "host=/tmp/pgtest port=5499 user=postgres"
BASE = "aula_prueba_0809"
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
          "006_trabajos_editar", "007_carpeta_estrellas", "008_encuentros", "009_consultas"]:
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

# ── 008: encuentros ──
@prueba("encuentros: el admin carga fechas del ciclo", persistir=True)
def _(c):
    como(c, "seba")
    for f in ["2027-03-08", "2027-03-15", "2027-04-05"]: c.execute("select public.agregar_encuentro(%s)", (f,))
    return igual(uno(c, "select count(*) from public.encuentros"), 3)

@prueba("encuentros: fecha repetida o fuera del ciclo → mensaje claro")
def _(c):
    como(c, "seba"); a = falla(c, "select public.agregar_encuentro('2027-03-08')"); b = falla(c, "select public.agregar_encuentro('2030-01-01')")
    return igual(('ya está cargado' in a[1], 'ningún ciclo' in b[1]), (True, True))

@prueba("encuentros: un docente no admin y un alumno no pueden cargar")
def _(c):
    como(c, "doc2"); a = falla(c, "select public.agregar_encuentro('2027-05-03')")[0]
    como(c, "a4a"); b = falla(c, "select public.agregar_encuentro('2027-05-03')")[0]
    d = falla(c, "insert into public.encuentros (ciclo_id, fecha) values (1, '2027-05-03')")[0]
    return igual((a, b, d), (True, True, True))

@prueba("encuentros: el alumno ve el calendario")
def _(c): como(c, "a4a"); return igual(uno(c, "select count(*) from public.encuentros"), 3)

@prueba("programar: la clase se abre a las 6:00 hora argentina")
def _(c):
    como(c, "doc2"); h = uno(c, "select public.programar_clase(%s, '2027-03-08')", (ID["c2"],))
    return igual(uno(c, "select to_char(%s at time zone 'America/Argentina/Buenos_Aires', 'YYYY-MM-DD HH24:MI')", (h,)), "2027-03-08 06:00")

@prueba("programar: antes de la hora el alumno no la ve; la fecha de la clase queda la del encuentro", persistir=True)
def _(c):
    como(c, "doc2"); c.execute("select public.programar_clase(%s, '2099-03-09')", (ID["c2"],))
    c.execute("select public.programar_clase(%s, '2020-03-09')", (ID["c3"],))
    como(c, "a4a"); vis = sorted(r[0] for r in (c.execute("select titulo from public.clases"), c.fetchall())[1])
    return igual(vis, ["Abierta", "Pasada"])

@prueba("programar: una clase programada y ya vencida se ve; sus tareas cuentan en la planilla")
def _(c):
    p = uno(c, "select id from public.periodos where orden = 1")
    c.execute("insert into public.actividades (clase_id, titulo, consigna, periodo_id) values (%s, 'T', 'x', %s), (%s, 'T2', 'x', %s)", (ID["c3"], p, ID["c2"], p))
    como(c, "doc2"); t = uno(c, "select tareas_total from public.planilla(%s, %s) where alumno_id = %s", (ID["d4"], p, ID["a4a"]))
    return igual(t, 1)

@prueba("programar: otro docente no puede programar clases ajenas")
def _(c): como(c, "doc2"); return igual(falla(c, "select public.programar_clase(%s, '2027-03-08')", (ID["c5"],))[0], True)

@prueba("programar: el alumno no puede programar")
def _(c): como(c, "a4a"); return igual(falla(c, "select public.programar_clase(%s, '2027-03-08')", (ID["c2"],))[0], True)

@prueba("programar: volver a borrador limpia la hora de desbloqueo")
def _(c):
    como(c, "doc2"); c.execute("update public.clases set estado = 'borrador' where id = %s", (ID["c3"],))
    c.execute("select desbloquear_el, publicada_en from public.clases where id = %s", (ID["c3"],)); r = c.fetchone()
    como(c, "a4a"); n = uno(c, "select count(*) from public.clases where id = %s", (ID["c3"],))
    return igual((r, n), ((None, None), 0))

# ── 009: consultas ──
@prueba("consultas: el alumno pregunta sobre una clase abierta", persistir=True)
def _(c):
    como(c, "a4a"); ID["q1"] = uno(c, "select public.nueva_consulta(%s, 'Precio máximo', 'No entiendo el precio máximo', %s)", (ID["d4"], ID["c1"]))
    c.execute("select asunto, ultimo_autor, leida_docente from public.consultas where id = %s", (ID["q1"],))
    return igual(c.fetchone(), ("Precio máximo", "alumno", False))

@prueba("consultas: el compañero no ve la consulta ni sus mensajes")
def _(c):
    como(c, "a4b"); return igual((uno(c, "select count(*) from public.consultas"), uno(c, "select count(*) from public.mensajes_consulta")), (0, 0))

@prueba("consultas: el compañero no puede responder en el hilo ajeno")
def _(c): como(c, "a4b"); return igual(falla(c, "select public.responder_consulta(%s, 'hola')", (ID["q1"],))[0], True)

@prueba("consultas: el docente de otra materia no la ve")
def _(c):
    c.execute("update public.dictados set docente_id = (select id from public.docentes where user_id = %s) where id = %s", (U["doc2"], ID["d5"]))
    c.execute("update public.dictados set docente_id = (select id from public.docentes where user_id = %s) where id = %s", (U["seba"], ID["d4"]))
    como(c, "doc2"); return igual(uno(c, "select count(*) from public.consultas"), 0)

@prueba("consultas: el docente la ve sin leer, responde y queda sin leer para el alumno", persistir=True)
def _(c):
    como(c, "doc2"); antes = uno(c, "select count(*) from public.consultas where not leida_docente")
    c.execute("select public.responder_consulta(%s, 'Es un tope que fija el Estado: no se puede vender más caro.')", (ID["q1"],))
    c.execute("select ultimo_autor, leida_alumno, leida_docente from public.consultas where id = %s", (ID["q1"],))
    return igual((antes, c.fetchone()), (1, ("docente", False, True)))

@prueba("consultas: el alumno lee la respuesta y la marca leída", persistir=True)
def _(c):
    como(c, "a4a"); c.execute("select autor, texto from public.mensajes_consulta where consulta_id = %s order by id", (ID["q1"],)); m = c.fetchall()
    c.execute("select public.marcar_consulta_leida(%s)", (ID["q1"],))
    return igual(([x[0] for x in m], uno(c, "select leida_alumno from public.consultas where id = %s", (ID["q1"],))), (["alumno", "docente"], True))

@prueba("consultas: el alumno repregunta y vuelve a quedar sin leer para el docente")
def _(c):
    como(c, "a4a"); c.execute("select public.responder_consulta(%s, 'Gracias, ¿y el precio mínimo?')", (ID["q1"],))
    return igual(uno(c, "select leida_docente from public.consultas where id = %s", (ID["q1"],)), False)

@prueba("consultas: no se puede consultar en otra materia, ni sobre una clase no abierta")
def _(c):
    como(c, "a4a")
    a = falla(c, "select public.nueva_consulta(%s, 'x', 'x')", (ID["d5"],))[0]
    b = falla(c, "select public.nueva_consulta(%s, 'x', 'x', %s)", (ID["d4"], ID["c2"]))[0]
    return igual((a, b), (True, True))

@prueba("consultas: un alumno dado de baja no puede consultar")
def _(c): como(c, "a4baja"); return igual(falla(c, "select public.nueva_consulta(%s, 'x', 'x')", (ID["d4"],))[0], True)

@prueba("consultas: mensajes vacíos no")
def _(c): como(c, "a4a"); return igual(falla(c, "select public.nueva_consulta(%s, 'x', '   ')", (ID["d4"],))[0], True)

@prueba("consultas: no se escribe directo en las tablas ni se borra nada")
def _(c):
    como(c, "a4a")
    a = falla(c, "insert into public.consultas (dictado_id, alumno_id, asunto) values (%s, %s, 'x')", (ID["d4"], ID["a4a"]))[0]
    b = falla(c, "insert into public.mensajes_consulta (consulta_id, autor, texto) values (%s, 'docente', 'falso')", (ID["q1"],))[0]
    c.execute("reset role"); d = falla(c, "delete from public.mensajes_consulta")[0]; e = falla(c, "update public.mensajes_consulta set texto = 'x'")[0]
    return igual((a, b, d, e), (True, True, True, True))

@prueba("consultas: límite de 30 mensajes por día")
def _(c):
    como(c, "a4b")
    q = uno(c, "select public.nueva_consulta(%s, 'x', 'uno')", (ID["d4"],))
    for _ in range(29): c.execute("select public.responder_consulta(%s, 'otro')", (q,))
    r = falla(c, "select public.responder_consulta(%s, 'uno más')", (q,))
    return igual((r[0], 'límite' in r[1]), (True, True))

@prueba("consultas: auditoría registra los mensajes")
def _(c): return igual(uno(c, "select count(*) > 0 from public.auditoria where tabla = 'mensajes_consulta'"), True)

# ── corregir fechas ──
@prueba("mover encuentro: arrastra clases programadas y vencimientos", persistir=True)
def _(c):
    como(c, "seba"); e = uno(c, "select public.agregar_encuentro('2027-06-07')"); ID["enc_mov"] = e
    como(c, "doc2"); c.execute("update public.clases set estado = 'borrador' where id = %s", (ID["c2"],))
    c.execute("select public.programar_clase(%s, '2027-06-07')", (ID["c2"],))
    c.execute("reset role")
    c.execute("""insert into public.actividades (clase_id, titulo, consigna, orden, vence_en)
                 values (%s, 'Estadía', 'x', 5, ('2027-06-07'::date + time '06:00') at time zone 'America/Argentina/Buenos_Aires') returning id""", (ID["c2"],)); ID["act_mov"] = c.fetchone()[0]
    como(c, "seba"); n = uno(c, "select public.mover_encuentro(%s, '2027-06-14')", (e,))
    c.execute("reset role")
    c.execute("select fecha::text, to_char(desbloquear_el at time zone 'America/Argentina/Buenos_Aires', 'YYYY-MM-DD HH24:MI') from public.clases where id = %s", (ID["c2"],)); cl = c.fetchone()
    v = uno(c, "select to_char(vence_en at time zone 'America/Argentina/Buenos_Aires', 'YYYY-MM-DD HH24:MI') from public.actividades where id = %s", (ID["act_mov"],))
    return igual((n, cl, v), (1, ("2027-06-14", "2027-06-14 06:00"), "2027-06-14 06:00"))

@prueba("mover encuentro: no deja pisar otra fecha cargada ni salir del ciclo")
def _(c):
    como(c, "seba"); a = falla(c, "select public.mover_encuentro(%s, '2027-03-08')", (ID["enc_mov"],)); b = falla(c, "select public.mover_encuentro(%s, '2031-01-01')", (ID["enc_mov"],))
    return igual(('Ya hay un encuentro' in a[1], 'ningún ciclo' in b[1]), (True, True))

@prueba("mover encuentro: solo el admin")
def _(c): como(c, "doc2"); return igual(falla(c, "select public.mover_encuentro(%s, '2027-06-21')", (ID["enc_mov"],))[0], True)

@prueba("quitar encuentro con clases programadas: avisa en vez de borrar")
def _(c): como(c, "seba"); r = falla(c, "select public.quitar_encuentro(%s)", (ID["enc_mov"],)); return igual((r[0], 'cambiá la fecha' in r[1]), (True, True))

@prueba("reprogramar: una clase programada se puede pasar a otro encuentro")
def _(c):
    como(c, "doc2"); c.execute("select public.programar_clase(%s, '2027-04-05')", (ID["c2"],))
    return igual(uno(c, "select fecha::text from public.clases where id = %s", (ID["c2"],)), "2027-04-05")

@prueba("fecha de clase publicada: el docente la corrige; el alumno no")
def _(c):
    como(c, "doc2"); c.execute("update public.clases set fecha = '2027-03-16' where id = %s", (ID["c1"],)); n = c.rowcount
    como(c, "a4a"); c.execute("update public.clases set fecha = '2027-01-01' where id = %s", (ID["c1"],)); m = c.rowcount
    return igual((n, m), (1, 0))

@prueba("base: RLS en todas las tablas")
def _(c): return igual(uno(c, "select count(*) from pg_tables where schemaname = 'public' and not rowsecurity"), 0)

f = [r for r in res if not r[0]]
for ok, n, d in res: print("OK   " if ok else "FALLA", n, "" if ok else f"→ {d}")
print(f"\n{len(res) - len(f)}/{len(res)} pruebas OK"); print("TODO OK" if not f else "HAY FALLAS"); sys.exit(1 if f else 0)
