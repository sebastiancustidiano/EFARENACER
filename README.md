# Aula virtual · E.F.A. "Renacer" IS 47

Aula virtual de la Escuela de la Familia Agrícola "Renacer" (Pago Alegre, Saladas, Corrientes).

- `web/` — la aplicación (Vite, JavaScript sin framework). Se publica sola en GitHub Pages al subir cambios a `main`.
- `sql/` — migraciones de la base (Supabase) y pruebas de permisos.
- `supabase/functions/` — funciones de servidor (altas de alumnos, cambio de clave).
- `docs/` — arquitectura y puesta en marcha.

La web no contiene datos: todo se pide a la base después del ingreso, y la seguridad está en las reglas (RLS) de Supabase.
