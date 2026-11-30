// admin-usuarios · Edge Function · Aula Virtual EFA Renacer · v0.4
// Altas de alumnos y reseteo de clave. Solo la puede usar un docente ADMIN activo.
// Las claves iniciales se devuelven UNA vez para imprimir: no se guardan en la base, ni en logs, ni en el repo.
//
// Variables de entorno (Supabase → Edge Functions → Secrets):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY  (las pone Supabase)
//   ALUMNOS_EMAIL_DOMINIO (opcional; por defecto alumnos.profeseba.com.ar)
//
// Pedidos (POST, con la sesión del docente en Authorization: Bearer <token>):
//   { "accion": "alta_alumnos", "curso_id": 1, "alumnos": [{ "apellido": "Pérez", "nombre": "Ana" }] }
//   { "accion": "resetear_clave", "legajo": "203001" }
//   { "accion": "limpiar_fotos" }   (borra los archivos en cola: fotos de perfil de bajas y fotos de carpeta de lo eliminado)
//   { "accion": "eliminar_alumnos", "alumnos": [12, 13] }   (sin actividad; con actividad solo en modo prueba)
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// Dominio técnico fijo (no es secreto). Se puede sobrescribir con el secreto ALUMNOS_EMAIL_DOMINIO.
const DOMINIO = Deno.env.get("ALUMNOS_EMAIL_DOMINIO") ?? "alumnos.profeseba.com.ar";
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// Clave inicial legible para imprimir: sin letras ni números que se confundan (0/O, 1/l/I)
const ALFABETO = "abcdefghjkmnpqrstuvwxyz23456789";
function claveInicial(largo = 8): string {
  const bytes = crypto.getRandomValues(new Uint8Array(largo));
  return Array.from(bytes, (b) => ALFABETO[b % ALFABETO.length]).join("");
}

async function verificarAdmin(req: Request): Promise<string | null> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return null;
  const { data: d } = await admin
    .from("docentes")
    .select("es_admin, perfiles!inner(activo)")
    .eq("user_id", data.user.id)
    .maybeSingle();
  // deno-lint-ignore no-explicit-any
  return d && d.es_admin && (d as any).perfiles?.activo ? data.user.id : null;
}

async function altaAlumno(cursoId: number, apellido: string, nombre: string, actor: string) {
  const { data: legajo, error: e1 } = await admin.rpc("siguiente_legajo", { p_curso_id: cursoId });
  if (e1) throw new Error(e1.message);
  const clave = claveInicial();
  const { data: cuenta, error: e2 } = await admin.auth.admin.createUser({
    email: `${legajo}@${DOMINIO}`,
    password: clave,
    email_confirm: true,
    app_metadata: { rol: "alumno", debe_cambiar_clave: true },
  });
  if (e2 || !cuenta.user) throw new Error(e2?.message ?? "No se pudo crear la cuenta");
  const { error: e3 } = await admin.rpc("alta_alumno", {
    p_user_id: cuenta.user.id, p_legajo: legajo, p_nombre: nombre, p_apellido: apellido,
    p_curso_id: cursoId, p_actor: actor,
  });
  if (e3) {
    await admin.auth.admin.deleteUser(cuenta.user.id); // deshace la cuenta si falló el alta en la base
    throw new Error(e3.message);
  }
  return { legajo, apellido, nombre, clave };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);
  if (!DOMINIO) return json({ error: "Falta configurar ALUMNOS_EMAIL_DOMINIO" }, 500);

  const actor = await verificarAdmin(req);
  if (!actor) return json({ error: "Solo el docente administrador puede hacer esto" }, 403);

  let pedido: Record<string, unknown>;
  try { pedido = await req.json(); } catch { return json({ error: "Pedido inválido" }, 400); }

  if (pedido.accion === "alta_alumnos") {
    const cursoId = Number(pedido.curso_id);
    const lista = Array.isArray(pedido.alumnos) ? pedido.alumnos : [];
    if (!cursoId || lista.length === 0 || lista.length > 99) return json({ error: "Curso o lista inválidos" }, 400);
    const creados = [], errores = [];
    for (const a of lista as Array<{ apellido?: string; nombre?: string }>) {
      const apellido = (a.apellido ?? "").trim(), nombre = (a.nombre ?? "").trim();
      if (!apellido || !nombre) { errores.push({ apellido, nombre, error: "Falta apellido o nombre" }); continue; }
      try { creados.push(await altaAlumno(cursoId, apellido, nombre, actor)); }
      catch (e) { errores.push({ apellido, nombre, error: (e as Error).message }); }
    }
    return json({ creados, errores });
  }

  if (pedido.accion === "resetear_clave") {
    const legajo = String(pedido.legajo ?? "");
    const { data: al } = await admin.from("alumnos").select("user_id").eq("legajo", legajo).maybeSingle();
    if (!al) return json({ error: "Legajo inexistente" }, 404);
    const { data: u } = await admin.auth.admin.getUserById(al.user_id);
    const clave = claveInicial();
    const { error } = await admin.auth.admin.updateUserById(al.user_id, {
      password: clave,
      app_metadata: { ...(u?.user?.app_metadata ?? {}), debe_cambiar_clave: true },
    });
    if (error) return json({ error: error.message }, 500);
    await admin.from("auditoria").insert({ actor_id: actor, accion: "RESETEO_CLAVE", tabla: "auth.users", registro_id: legajo });
    return json({ legajo, clave });
  }

  // Borra del almacenamiento los archivos que quedaron en la cola: fotos de perfil de bajas,
  // fotos de carpeta de clases o alumnos eliminados en modo prueba.
  if (pedido.accion === "limpiar_fotos") {
    const { data: cola } = await admin.from("fotos_por_borrar").select("bucket, ruta").limit(500);
    let borradas = 0;
    for (const bucket of ["perfiles", "carpetas", "material"]) {
      const rutas = (cola ?? []).filter((f) => f.bucket === bucket).map((f) => f.ruta);
      if (!rutas.length) continue;
      const { error } = await admin.storage.from(bucket).remove(rutas);
      if (error) return json({ error: error.message }, 500);
      await admin.from("fotos_por_borrar").delete().eq("bucket", bucket).in("ruta", rutas);
      borradas += rutas.length;
    }
    return json({ borradas });
  }

  // Elimina alumnos. La base se niega si el alumno tiene actividad, salvo en modo prueba.
  if (pedido.accion === "eliminar_alumnos") {
    const ids = (Array.isArray(pedido.alumnos) ? pedido.alumnos : []).map(Number).filter((n) => Number.isInteger(n) && n > 0);
    if (ids.length === 0 || ids.length > 99) return json({ error: "Lista de alumnos inválida" }, 400);
    const eliminados: number[] = [], errores: Array<{ id: number; error: string }> = [];
    for (const id of ids) {
      const { data: userId, error } = await admin.rpc("eliminar_alumno_sin_actividad", { p_alumno: id, p_actor: actor });
      if (error) { errores.push({ id, error: error.message }); continue; }
      const { error: e2 } = await admin.auth.admin.deleteUser(userId as string);
      if (e2) { errores.push({ id, error: `Se borró del aula pero no su cuenta de acceso: ${e2.message}` }); continue; }
      eliminados.push(id);
    }
    return json({ eliminados, errores });
  }

  return json({ error: "Acción desconocida" }, 400);
});
