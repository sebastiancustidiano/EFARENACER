-- 018 · Material de tipo Video (link de YouTube) · 6/12/2026
-- El recurso de video no tiene archivo en el almacenamiento: la ruta guarda el link
-- (https://www.youtube.com/watch?v=<id>&clase=<clase_id>) y la web lo muestra embebido.
alter table public.recursos drop constraint recursos_tipo_check;
alter table public.recursos add constraint recursos_tipo_check
  check (tipo = any (array['apunte', 'guia_docente', 'presentacion', 'otro', 'video']));
alter table public.recursos add constraint recursos_video_link_check
  check (tipo <> 'video' or ruta ~ '^https://www\.youtube\.com/watch\?v=[A-Za-z0-9_-]{11}&clase=[0-9]+$');
