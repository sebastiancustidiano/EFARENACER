# Etapa 1 · Puesta en marcha (v0.2 · 29/11/2026)

Base: Registro de decisiones del Proyecto (29/11) + diagnóstico del 28/11 (bloques A, B y G) + decisión del kit: chatbot sin IA.
Nada de esto se corrió todavía en Supabase. Cada paso con ⚠ requiere tu confirmación.

## Qué contiene la Etapa 1
| Pieza | Archivo | Estado |
|---|---|---|
| Esquema A (escuela, ciclos, cuatrimestres, materias, cursos), B (perfiles, docentes, alumnos con legajo, dictados, inscripciones), G (auditoría) + RLS | `sql/migraciones/001_etapa1_fundamentos.sql` | Probado 69/69 en base descartable |
| Datos iniciales: escuela, ciclo 2027, 2 cuatrimestres, 4 materias oficiales, 4 cursos, dictados | `sql/migraciones/002_datos_iniciales.sql` | Fechas a confirmar |
| Pruebas de permisos | `sql/pruebas/probar_etapa1.py` + `00_simulador_supabase.sql` | Correr antes de cada cambio |
| Altas de alumnos y reseteo de clave | `supabase/functions/admin-usuarios/` | Borrador; falta dominio |
| Cambio de clave obligatorio en el primer ingreso | `supabase/functions/cambiar-clave/` | Borrador |
| Pantallas de ingreso y cambio de clave (web modular) | — | Próximo paso |

`sql/obsoleto/01_esquema_base.sql` (plantilla La XVII) queda solo como referencia: **no se corre**.

## Reglas que garantiza la base (cada una tiene su prueba)
- Visitante sin login: no lee nada.
- Alumno: ve solo su perfil, su legajo, sus inscripciones (incluidos años anteriores), su curso y el dictado de su curso. No ve compañeros, docentes ni auditoría. No modifica nada.
- Docente: ve solo a los alumnos de los cursos donde dicta. Si se lo desactiva, pierde el acceso.
- Admin (Seba): ve y edita todo, pero no puede cambiar legajos ni roles, ni borrar personas (baja lógica), ni tocar la auditoría.
- Altas y legajos solo desde el servidor. Legajo = año de egreso + 01 a 99 (4.° en 2027 → 203001). Tope 99 por promoción.
- Nada se borra en cascada: borrar una cuenta o un curso con alumnos se rechaza.
- Todo alta, cambio o baja queda en auditoría con autor y fecha.

## Pasos (los de seguridad los hacés vos, guiado)
1. ⚠ **Crear el proyecto** `aula-efa-renacer` en tu organización Pro, región São Paulo (sa-east-1), instancia Micro. Guardá la contraseña de la base en tu gestor, no en el Proyecto.
2. **Cerrar el registro libre**: Authentication → Sign In / Providers → desactivar "Allow new users to sign up". Así solo el admin crea cuentas.
3. ⚠ **Correr `001_etapa1_fundamentos.sql`** (SQL Editor, o lo aplico yo con tu confirmación).
4. ⚠ **Darte de alta como docente admin**: Authentication → Users → Add user (tu email y una clave tuya). Copiá el UID y corré en el SQL Editor:
   `select public.alta_docente('<UID>', 'Sebastián', 'Custidiano', true);`
5. ⚠ Confirmar fechas y **correr `002_datos_iniciales.sql`**.
6. **Revisar el asesor de seguridad**: Advisors → Security. Pasame lo que marque.
7. Cuando definas el dominio: desplegar las Edge Functions y cargar el secreto `ALUMNOS_EMAIL_DOMINIO`.

## Cómo correr las pruebas (en una base local, nunca en Supabase)
```
python3 sql/pruebas/probar_etapa1.py "host=<socket> port=<puerto> user=postgres"
```
Debe terminar en `TODO OK`.

## Pendientes de decisión
- Dominio (define el email técnico de los alumnos: `legajo@alumnos.<dominio>`).
- Fechas del ciclo 2027 y de cada cuatrimestre.
- Cuántos alumnos por curso (para revisar el tope de 99 legajos por promoción).
- Autorización de la escuela y nota a las familias, antes de cargar alumnos reales.
- Reescribir `ARQUITECTURA_Y_OPERACION.md` e `INSTRUCCIONES_DEL_PROYECTO.md` con el modelo nuevo (hoy describen la plantilla).
