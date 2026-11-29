# Kit de arranque · Aula virtual EFA Renacer
Plantilla derivada de la arquitectura de La XVII (laxvii.com.ar), adaptada a un aula para alumnos con trabajos clase a clase, preguntas por trabajo y un chatbot de ayuda.

## Qué hay adentro
| Archivo | Para qué |
|---|---|
| `INSTRUCCIONES_DEL_PROYECTO.md` | Pegar en **Instrucciones** del Proyecto de la EFA. |
| `docs/ARQUITECTURA_Y_OPERACION.md` | Documento clave: arquitectura, reglas, modelo de datos, chatbot, procedimientos. Subir a **Conocimiento**. |
| `sql/01_esquema_base.sql` | Esquema inicial de Supabase (tablas, vista sin respuestas correctas, políticas RLS). Subir a **Conocimiento**. No correrlo sin revisarlo. |

## Cómo usarlo
1. Abrí el Proyecto donde tenés el desarrollo de las clases de la EFA.
2. En **Instrucciones**, agregá (o pegá al final de lo que ya tenés) el contenido de `INSTRUCCIONES_DEL_PROYECTO.md`.
3. En **Conocimiento**, subí `docs/ARQUITECTURA_Y_OPERACION.md` y `sql/01_esquema_base.sql`.
4. Primera conversación de trabajo, pedí: *"Leé ARQUITECTURA_Y_OPERACION.md y arranquemos por la Etapa 1 del plan"*.

## Ya decidido
- Chatbot: modo A, árbol de opciones sin IA (29/11).

## Qué decidir antes de arrancar (Claude te lo va a preguntar)
- Dominio (subdominio propio o `usuario.github.io`).
- Cursos/años que entran y cuántos alumnos por curso.
- Si las respuestas de los alumnos llevan nota o solo devolución.
- Autorización de la escuela para usar la plataforma con alumnos menores.
