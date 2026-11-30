// cargar-material · Edge Function · Aula Virtual EFA Renacer · v0.1 · 30/11/2026
// Sube a una clase el material que Claude dejó CIFRADO en la carpeta carga/ del repositorio.
//
// Pedido (POST): { "ref": "<commit>", "manifiesto": "<archivo>.enc" }
// El manifiesto (cifrado) es: { "id": "<uuid>", "items": [{ "clase_id": 2, "tipo": "apunte",
//   "titulo": "Apunte_…", "archivo": "<archivo>.enc", "nombre": "Apunte_….pdf" }] }
// Cifrado: AES-256-GCM, archivo = 12 bytes de IV + texto cifrado con etiqueta.
// Seguridad: solo se carga lo que se pudo descifrar con la clave del aula (tabla claves_servidor,
// que solo lee el servidor). Cada manifiesto se usa una vez (tabla cargas_material).
// Si la clase ya tenía un material con el mismo título, se reemplaza.
import { createClient } from "npm:@supabase/supabase-js@2";

const REPO = "https://raw.githubusercontent.com/sebastiancustidiano/EFARENACER";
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
const TIPOS = new Set(["apunte", "guia_docente", "presentacion", "otro"]);
const MIME: Record<string, string> = { pdf: "application/pdf", html: "text/html", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg" };
const seguro = (s: string) => /^[\w.-]{1,120}$/.test(s);

async function claveAula(): Promise<CryptoKey> {
  const { data, error } = await admin.from("claves_servidor").select("valor").eq("nombre", "material").single();
  if (error || !data) throw new Error("Falta la clave del material");
  const bytes = Uint8Array.from(atob(data.valor), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["decrypt"]);
}

async function bajar(ref: string, archivo: string, clave: CryptoKey): Promise<Uint8Array> {
  const r = await fetch(`${REPO}/${ref}/carga/${archivo}`);
  if (!r.ok) throw new Error(`No se pudo bajar ${archivo} (${r.status})`);
  const b = new Uint8Array(await r.arrayBuffer());
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12) }, clave, b.slice(12)));
  } catch {
    throw new Error(`${archivo}: no está cifrado con la clave del aula`);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);
  let pedido: { ref?: string; manifiesto?: string };
  try { pedido = await req.json(); } catch { return json({ error: "Pedido inválido" }, 400); }
  const ref = String(pedido.ref ?? ""), nombreMan = String(pedido.manifiesto ?? "");
  if (!/^[0-9a-f]{7,40}$/.test(ref) || !seguro(nombreMan)) return json({ error: "Pedido inválido" }, 400);

  let man: { id: string; items: Array<{ clase_id: number; tipo: string; titulo: string; archivo: string; nombre: string }> };
  try {
    const clave = await claveAula();
    man = JSON.parse(new TextDecoder().decode(await bajar(ref, nombreMan, clave)));
    const { error: eUso } = await admin.from("cargas_material").insert({ id: man.id, detalle: { ref, manifiesto: nombreMan } });
    if (eUso) return json({ error: "Ese manifiesto ya se usó" }, 409);

    const hechos = [], errores = [];
    for (const it of man.items) {
      try {
        if (!TIPOS.has(it.tipo) || !seguro(it.archivo) || !seguro(it.nombre)) throw new Error("Ítem inválido");
        const { data: clase } = await admin.from("clases").select("id, dictado_id").eq("id", it.clase_id).single();
        if (!clase) throw new Error(`Clase ${it.clase_id} no encontrada`);
        const contenido = await bajar(ref, it.archivo, clave);
        const ext = it.nombre.split(".").pop()!.toLowerCase();
        const ruta = `${clase.dictado_id}/${clase.id}/${Date.now()}-${it.nombre}`;
        const up = await admin.storage.from("material").upload(ruta, contenido, { contentType: MIME[ext] ?? "application/octet-stream" });
        if (up.error) throw new Error(up.error.message);
        // reemplaza el material anterior con el mismo título
        const { data: viejos } = await admin.from("recursos").select("id, ruta").eq("clase_id", clase.id).eq("titulo", it.titulo);
        const { error: eIns } = await admin.from("recursos").insert({ clase_id: clase.id, tipo: it.tipo, titulo: it.titulo, ruta, peso: contenido.length });
        if (eIns) { await admin.storage.from("material").remove([ruta]); throw new Error(eIns.message); }
        if (viejos?.length) {
          await admin.from("recursos").delete().in("id", viejos.map((v) => v.id));
          await admin.storage.from("material").remove(viejos.map((v) => v.ruta));
        }
        hechos.push({ clase: clase.id, titulo: it.titulo, reemplazados: viejos?.length ?? 0 });
      } catch (e) { errores.push({ clase: it.clase_id, titulo: it.titulo, error: (e as Error).message }); }
    }
    await admin.from("cargas_material").update({ detalle: { ref, manifiesto: nombreMan, hechos, errores } }).eq("id", man.id);
    return json({ hechos, errores });
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
