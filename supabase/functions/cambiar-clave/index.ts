// cambiar-clave · Edge Function · Aula Virtual EFA Renacer · v0.2 (borrador, sin desplegar)
// Cambio de clave del propio usuario. Apaga la marca "debe_cambiar_clave" (en app_metadata,
// que el usuario no puede tocar desde el navegador). La web obliga a pasar por acá en el primer ingreso.
// Pedido (POST, con la sesión del usuario): { "clave_nueva": "..." }
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return json({ error: "Sesión vencida: volvé a entrar" }, 401);

  let clave = "";
  try { clave = String((await req.json()).clave_nueva ?? ""); } catch { /* pedido inválido */ }
  if (clave.length < 8) return json({ error: "La clave tiene que tener al menos 8 caracteres" }, 400);
  if (/^\d+$/.test(clave)) return json({ error: "La clave no puede ser solo números" }, 400);
  const { data: al } = await admin.from("alumnos").select("legajo").eq("user_id", data.user.id).maybeSingle();
  if (al && clave.includes(al.legajo)) return json({ error: "La clave no puede contener tu legajo" }, 400);

  const { error: e2 } = await admin.auth.admin.updateUserById(data.user.id, {
    password: clave,
    app_metadata: { ...(data.user.app_metadata ?? {}), debe_cambiar_clave: false },
  });
  if (e2) return json({ error: e2.message }, 500);
  return json({ ok: true }); // la web debe refrescar la sesión para leer la marca nueva
});
