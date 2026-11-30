#!/usr/bin/env python3
"""Prepara una carga de material para la función cargar-material (014).

Uso:  python3 herramientas/cargar_material.py CLAVE_B64 clase_id:tipo:ruta [clase_id:tipo:ruta ...]
  tipo = apunte | guia_docente | presentacion | otro
La clave se lee de la base (tabla claves_servidor, nombre 'material'); nunca se guarda en el repo.
Deja en carga/ los archivos cifrados y el manifiesto, e imprime el nombre del manifiesto.
Después: commit + push, y desde la base:
  select net.http_post(url := '<proyecto>/functions/v1/cargar-material',
    headers := '{"Content-Type":"application/json","Authorization":"Bearer <anon>"}',
    body := '{"ref":"<commit>","manifiesto":"<nombre>"}');
Y al terminar, borrar los .enc de carga/.
"""
import base64, json, os, sys, uuid
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

clave = AESGCM(base64.b64decode(sys.argv[1]))
os.makedirs('carga', exist_ok=True)
def cifrar(datos, nombre):
    iv = os.urandom(12)
    with open(f'carga/{nombre}', 'wb') as f: f.write(iv + clave.encrypt(iv, datos, None))
items = []
for arg in sys.argv[2:]:
    clase, tipo, ruta = arg.split(':', 2)
    n = os.urandom(8).hex() + '.enc'; cifrar(open(ruta, 'rb').read(), n)
    nombre = os.path.basename(ruta)
    items.append({'clase_id': int(clase), 'tipo': tipo, 'titulo': nombre.rsplit('.', 1)[0], 'archivo': n, 'nombre': nombre})
m = os.urandom(8).hex() + '.enc'
cifrar(json.dumps({'id': str(uuid.uuid4()), 'items': items}).encode(), m)
print(m)
