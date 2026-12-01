-- 015 · Apagar el modo prueba fallaba con "UPDATE requires a WHERE clause":
-- la API de Supabase (pg_safeupdate) exige WHERE en todo UPDATE. La tabla tiene una sola fila.
CREATE OR REPLACE FUNCTION public.fijar_modo_prueba(p_activo boolean)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  if not priv.es_admin() then raise exception 'Solo el administrador cambia el modo prueba'; end if;
  update public.configuracion set modo_prueba = coalesce(p_activo, false) where id is not null;
end $function$;
