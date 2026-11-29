# Aula EFA Renacer · Arquitectura y operación

> **Aviso 29/11/2026 — documento parcialmente superado.** Rige el Registro de decisiones del Proyecto (`claude/aula-virtual-decisiones.md`) y `docs/ETAPA1_PUESTA_EN_MARCHA.md`. Quedan superadas: §2 cadena de construcción (pasa a web modular), §4 modelo de datos (reemplazado por `sql/migraciones/001_etapa1_fundamentos.sql`), §3 email técnico `.local`, §7.C alta de alumnos (legajos y Edge Function `admin-usuarios`) y §8 plan por etapas. Sigue vigente §6: chatbot sin IA. Reescritura completa: pendiente.
Versión inicial (plantilla) · 28/11/2026 · Decisión 29/11: chatbot solo modo A (sin IA) · Derivada del diseño de La XVII (laxvii.com.ar).

## 1. Objetivo
Sitio privado donde:
- El docente (Seba) publica **trabajos clase a clase**, cada uno con consigna, material y **preguntas**.
- Cada alumno entra con usuario y clave, ve **solo los trabajos de su curso**, responde las preguntas y recibe devolución.
- Un **chatbot de opciones prearmadas (sin IA)** ayuda a encontrar trabajos ("¿qué hay para hoy?", "¿qué me falta entregar?") y a ubicarse dentro de cada trabajo.

## 2. Arquitectura (igual que La XVII)
| Pieza | Herramienta | Rol |
|---|---|---|
| Web | Un solo `index.html` estático en **GitHub Pages** | Interfaz. No contiene datos: todo se pide a la base después del login. |
| Dominio / CDN | **Cloudflare** (opcional) | Subdominio propio, HTTPS, caché. |
| Base, login, archivos | **Supabase** (Postgres + Auth + Storage) | Usuarios, cursos, trabajos, preguntas, respuestas. Seguridad por **RLS**. |
| App en el celular | **PWA** (`manifest.webmanifest` + `sw.js`) | "Instalar en el celular", ícono propio. |

Principio heredado: **el HTML es público aunque esté detrás del login** (cualquiera puede leer el código fuente). Por eso no lleva datos; la seguridad real está en las políticas RLS de Supabase.

## 3. Roles y acceso
- **docente** (admin): ve y edita todo; ve respuestas de todos; carga devoluciones y notas.
- **alumno**: ve trabajos *publicados* de *su curso*; crea y edita *sus* respuestas hasta la fecha de cierre; ve *su* devolución.
- Usuarios: los crea el docente. Login con **usuario + clave** (por debajo, Supabase usa un email técnico tipo `usuario@aula-efa.local`; los alumnos no necesitan mail). Clave inicial entregada en papel; cambio de clave desde "Ayuda".
- Clases de `<body>` para mostrar/ocultar: `locked`, `booting`, `is-docente` (patrón La XVII).

## 4. Modelo de datos (ver `sql/01_esquema_base.sql`)
| Tabla | Contenido | Quién lee |
|---|---|---|
| `cursos` | id, nombre ("3º A"), año lectivo, materia | todos los logueados |
| `perfiles` | user_id, nombre, apellido, curso_id, rol | el propio alumno; docente todos |
| `trabajos` | curso_id, clase_n, fecha, título, tema, consigna (markdown), material (links), fecha_entrega, publicado | alumno: publicados de su curso |
| `preguntas` | trabajo_id, orden, enunciado, tipo (`abierta`/`opcion`), opciones | alumno vía vista `preguntas_alumno` |
| `preguntas_clave` | pregunta_id, respuesta_correcta, criterio | **solo docente** |
| `respuestas` | pregunta_id, alumno_id, texto/opción, enviada_en | alumno: las suyas; docente: todas |
| `devoluciones` | respuesta_id, comentario, nota (opcional) | alumno: las suyas; docente: todas |

Reglas de datos:
- La respuesta correcta **nunca** está en `preguntas`; está en `preguntas_clave`.
- Un trabajo con `publicado = false` no existe para el alumno (borrador del docente).
- Después de `fecha_entrega`, el alumno ya no puede modificar respuestas (lo controla un trigger, no el HTML).

## 5. La web
Secciones dentro del login (alumno):
1. **Inicio**: saludo por nombre, "Trabajo de hoy", contador de pendientes.
2. **Mis trabajos**: lista por clase (Clase 1, 2, 3…), con estado: *pendiente / entregado / con devolución / cerrado*. Filtro por tema.
3. **Trabajo**: consigna, material, preguntas con caja de respuesta, botón "Guardar" y "Entregar". Devolución del docente debajo de cada pregunta cuando exista.
4. **Ayuda**: instalar en el celular, cambiar clave, "algo no funciona".

Secciones del docente (`is-docente`):
5. **Corrección**: por trabajo → por alumno → respuestas lado a lado con la clave; campo de devolución y nota.
6. **Seguimiento**: tabla curso × trabajo (entregó / no entregó). Exportable.
7. **Usuarios**: alta de alumnos y reseteo de clave (vía función de servidor, nunca desde el HTML).

Estilo: letra grande y legible, alto contraste, pensado primero para celular (muchos alumnos usan el teléfono y conexión rural inestable). Liviano: sin imágenes pesadas, cacheo con el service worker.

Cadena de construcción (mismo método que La XVII):
- Fuente `fuente/index.html` → parches `build/*_patch.py` con **reemplazos con aserciones** (fallan si el texto base cambió o si ya estaban aplicados) → `build/build.py` → `publicado/index.html`.
- Test con Playwright y Supabase simulado: `build/test_aula.js`. Debe dar **todo OK** y **"Errores de pagina: ninguno"**.
- Publicación: subir `publicado/index.html` a GitHub; verificar con `/?v=<número>`.

## 6. Chatbot (modo A · árbol de opciones, sin IA, sin costo)
Decisión 29/11: **no se usa IA**. No hay Edge Function, ni clave de API, ni registro de consultas.

Funcionamiento (mismo patrón que «El Pirata» de La XVII):
- Botón flotante abajo a la derecha, solo con sesión iniciada. Personaje a elegir (ej. hornero o chajá), avatar webp de 192 px embebido desde `build/chat_avatar.webp.b64`.
- El alumno **elige botones**, no escribe (salvo el buscador, que filtra localmente).
- Responde solo con datos que la web ya cargó tras el login: `trabajos`, `preguntas_alumno`, `respuestas` y `devoluciones` propias. No consulta nada nuevo ni ve nada que el alumno no pueda ver.
- Letra grande, botones grandes, pensado para celular.
- Siempre visibles: «⟵ Volver» y «🏠 Inicio».

Árbol:
- 📅 **¿Qué hay para hoy?** → trabajo de la última clase publicada: título, fecha de entrega, «faltan N días» → [Abrir trabajo].
- 📋 **¿Qué me falta entregar?** → pendientes ordenados por fecha de entrega (los vencidos aparte, en rojo) → [Abrir] en cada uno. Si no hay: «¡Estás al día!».
- 🔎 **Buscar un trabajo**
  - Por número de clase → botones Clase 1, 2, 3…
  - Por tema → botones con los temas cargados (ej. suelos, sandía, costos) + cuadro de texto que filtra título y tema.
- ✅ **Mis entregas** → por trabajo: entregado / borrador / sin empezar / con devolución → [Ver devolución].
- 📖 **Dentro de un trabajo** (aparece cuando el alumno está en uno):
  - ¿Qué tengo que hacer? → consigna resumida y cantidad de preguntas.
  - ¿Cuándo vence? → fecha y hora de entrega.
  - ¿Qué me falta responder? → preguntas sin respuesta → [Ir a la pregunta].
  - Ver material → links del trabajo.
  - ¿Cómo entrego? → explica «Guardar» vs. «Entregar».
- 🛟 **Ayuda** → instalar en el celular, cambiar clave, «no puedo entrar / algo no funciona» (avisale al profe en clase).

Prueba: `build/test_chatbot.js` (alumno al día, alumno con pendientes y vencidos, alumno sin trabajos, docente). Todo OK y «Errores de pagina: ninguno».

## 7. Procedimientos
### A. Cargar el trabajo de una clase (rutina semanal)
1. Seba pasa a Claude el material de la clase (el desarrollo que ya está en el Proyecto de clases).
2. Claude arma `trabajos/clase_NN.json`: `{curso, clase_n, fecha, titulo, tema, consigna, material[], fecha_entrega, preguntas[{orden, enunciado, tipo, opciones, respuesta_correcta, criterio}]}`.
3. Seba revisa el borrador.
4. `python3 build/gen_sql_trabajo.py trabajos/clase_NN.json` → `sql/trabajos/clase_NN.sql` (inserta en `trabajos`, `preguntas` y `preguntas_clave`, con `publicado = false`).
5. Con confirmación, se corre el SQL en Supabase. Seba lo publica (`publicado = true`) cuando quiere que los alumnos lo vean.
No se toca la web.

### B. Cambiar la web
Parche nuevo → `build.py` → `test_aula.js` (todo OK) → capturas a Seba → confirmación → GitHub → verificar en vivo.

### C. Alta de alumnos (inicio de año)
Planilla con nombre, apellido, curso → script genera usuarios y claves iniciales → **las claves quedan solo en el archivo de Seba, fuera del Proyecto**. No se vuelve a correr la generación (cambiaría las claves de todos); para un alumno nuevo se da de alta solo ese.

### D. Corrección
Desde "Corrección" en la web, o pidiendo a Claude un resumen de respuestas exportadas (CSV) para preparar devoluciones. Claude puede sugerir devoluciones; las firma y carga el docente.

## 8. Plan por etapas
1. **Etapa 1**: Supabase (esquema + RLS), login, Inicio, Mis trabajos, Trabajo con preguntas, carga por SQL. Test.
2. **Etapa 2**: Chatbot (modo A), PWA, panel de Corrección y Seguimiento.

## 9. Privacidad y uso con menores
- Autorización de la escuela antes de usar con alumnos; informar a las familias qué datos se guardan.
- Datos mínimos (Ley 25.326 de Protección de Datos Personales): nombre, apellido, curso, respuestas.
- Nada público en internet; nada de un alumno visible para otro.

## 10. Pendientes
- [ ] Definir dominio, cursos y materias.
- [ ] Crear proyecto Supabase (lo hace Seba, guiado).
- [ ] Revisar y correr `sql/01_esquema_base.sql`.
- [x] Chatbot: modo A, sin IA (29/11).
- [ ] Elegir personaje del chatbot.
- [ ] Escribir `gen_sql_trabajo.py`, `build.py` y `test_aula.js` (Etapa 1).
