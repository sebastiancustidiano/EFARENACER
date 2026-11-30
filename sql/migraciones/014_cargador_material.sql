-- 014_cargador_material.sql · Aula Virtual EFA Renacer · 30/11/2026
-- Cargador automático de material (pedido de Seba 30/11): Claude deja los archivos CIFRADOS
-- (AES-256-GCM) en la carpeta carga/ del repositorio, junto con un manifiesto también cifrado que dice
-- a qué clase va cada uno. La Edge Function cargar-material los baja, los descifra, los sube al
-- bucket "material" y los registra en recursos. Solo carga lo que está cifrado con la clave del aula:
-- sin la clave no se puede armar un manifiesto válido. Cada manifiesto se usa una sola vez.
-- La clave vive en una tabla que no ve nadie desde la web (solo el servidor).

create extension if not exists pg_net with schema extensions;

create table public.claves_servidor (
  nombre text primary key,
  valor  text not null
);
alter table public.claves_servidor enable row level security;
revoke all on public.claves_servidor from anon, authenticated;

create table public.cargas_material (
  id       uuid primary key,
  hecha_en timestamptz not null default now(),
  detalle  jsonb
);
alter table public.cargas_material enable row level security;
revoke all on public.cargas_material from anon, authenticated;
