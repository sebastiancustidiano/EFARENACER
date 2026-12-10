// Escapa texto que viene de la base antes de meterlo en HTML.
export function h(t) {
  return String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Lista pegada de Excel o escrita a mano: una persona por línea, "Apellido, Nombre"
// (o dos columnas de Excel separadas por tabulador). Devuelve filas con error si algo falta.
export function parsearLista(texto) {
  const limpiar = (t) => t.replace(/\s+/g, ' ').trim();
  const vistos = new Set();
  // Saca viñetas y numeración del principio de la línea: "• ", "- ", "* ", "1. ", "1) ", "12 - ".
  const sinVineta = (l) => l.replace(/^\s*(?:[•·▪◦‣●○■□➢➤►→*\-–—]+|\d{1,3}\s*[.)\-–—:]+)\s*/u, '');
  return texto.split(/\r?\n/).map((l) => sinVineta(l.trim())).filter(Boolean).map((linea) => {
    const partes = linea.includes('\t') ? linea.split('\t') : linea.split(',');
    const apellido = limpiar(partes[0] ?? '');
    const nombre = limpiar(partes.slice(1).join(' '));
    let error = null;
    if (!apellido || !nombre) error = 'Falta la coma entre apellido y nombre';
    else if (/\d/.test(apellido + nombre)) error = 'Tiene números';
    const clave = (apellido + '|' + nombre).toLowerCase();
    if (!error && vistos.has(clave)) error = 'Repetido en la lista';
    vistos.add(clave);
    return { linea, apellido, nombre, error };
  });
}

// Markdown mínimo y seguro (se escapa todo primero): # títulos, - listas, **negrita**, *itálica*, párrafos.
export function md(texto) {
  const lineas = h(texto ?? '').split(/\r?\n/);
  let html = '', lista = false, parrafo = [];
  const enlinea = (t) => t.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>');
  const cerrarP = () => { if (parrafo.length) { html += `<p>${enlinea(parrafo.join(' '))}</p>`; parrafo = []; } };
  const cerrarL = () => { if (lista) { html += '</ul>'; lista = false; } };
  for (const l of lineas) {
    const t = l.trim();
    if (!t) { cerrarP(); cerrarL(); continue; }
    const tit = t.match(/^(#{1,3})\s+(.*)$/);
    if (tit) { cerrarP(); cerrarL(); html += `<h${tit[1].length + 2}>${enlinea(tit[2])}</h${tit[1].length + 2}>`; continue; }
    const it = t.match(/^[-*]\s+(.*)$/);
    if (it) { cerrarP(); if (!lista) { html += '<ul>'; lista = true; } html += `<li>${enlinea(it[1])}</li>`; continue; }
    cerrarL(); parrafo.push(t);
  }
  cerrarP(); cerrarL();
  return html;
}

// Achica una foto del celular antes de subirla (máx. 1600 px, JPEG ~0,72): ahorra datos y espacio.
export async function comprimirImagen(archivo, max = 1600, calidad = 0.72) {
  const bmp = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
  const escala = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.round(bmp.width * escala); lienzo.height = Math.round(bmp.height * escala);
  lienzo.getContext('2d').drawImage(bmp, 0, 0, lienzo.width, lienzo.height);
  bmp.close?.();
  return new Promise((ok, mal) => lienzo.toBlob((b) => (b ? ok(b) : mal(new Error('No se pudo procesar la foto'))), 'image/jpeg', calidad));
}

export const fechaCorta = (f) => (f ? new Date(f.length === 10 ? f + 'T12:00' : f).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' }) : '');
export const fechaHora = (f) => (f ? new Date(f).toLocaleString('es-AR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

// Estado de una tarea para el alumno (texto + clase de color)
export function estadoTarea(entrega, venceEn) {
  const e = entrega?.estado;
  if (e === 'visada') return ['Visada ✓', 'ok'];
  if (e === 'entregada') return ['Entregada', 'info'];
  if (e === 'rehacer') return ['Para rehacer', 'alerta'];
  if (venceEn && new Date(venceEn) < new Date()) return ['Vencida', 'alerta'];
  return ['Pendiente', 'neutro'];
}

// Miniatura cuadrada para la foto de perfil (centro de la imagen, 400 px, ~30 KB).
export async function miniaturaCuadrada(archivo, lado = 400, calidad = 0.8) {
  const bmp = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
  const m = Math.min(bmp.width, bmp.height);
  const lienzo = document.createElement('canvas'); lienzo.width = lado; lienzo.height = lado;
  lienzo.getContext('2d').drawImage(bmp, (bmp.width - m) / 2, (bmp.height - m) / 2, m, m, 0, 0, lado, lado);
  bmp.close?.();
  return new Promise((ok, mal) => lienzo.toBlob((b) => (b ? ok(b) : mal(new Error('No se pudo procesar la foto'))), 'image/jpeg', calidad));
}

// Foto de perfil o iniciales si no hay foto.
export function avatar(url, nombre, apellido, clase = '') {
  const ini = `${(nombre ?? '?')[0] ?? ''}${(apellido ?? '')[0] ?? ''}`.toUpperCase();
  return url
    ? `<img class="avatar ${clase}" src="${h(url)}" alt="Foto de ${h(nombre)} ${h(apellido)}" loading="lazy">`
    : `<span class="avatar ini ${clase}" aria-hidden="true">${h(ini)}</span>`;
}

// Números en formato argentino (coma decimal)
export const num = (x, dec = 2) => (x === null || x === undefined || x === '' ? '—' : Number(x).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: dec }));
export const leerNum = (v) => { const t = String(v ?? '').trim().replace(',', '.'); return t === '' ? null : Number(t); };

// CSV para Excel en español (separador ; y BOM para acentos)
export function descargarCSV(nombre, filas) {
  const esc = (v) => { const t = v === null || v === undefined ? '' : String(v); return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const texto = '\ufeff' + filas.map((f) => f.map(esc).join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([texto], { type: 'text/csv;charset=utf-8' }));
  a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
}

// Archivos: los PDF y las imágenes se ABREN dentro del aula (visor propio). En el celular, la descarga por blob
// "terminaba" pero el archivo no aparecía para abrirlo, y el link directo reusaba la pestaña del PDF anterior.
// Desde el visor, "Descargar" usa la descarga nativa del navegador (sale la notificación con "Abrir").
const urlDescarga = (url, nombre) => url + (url.includes('?') ? '&' : '?') + 'download=' + encodeURIComponent(nombre);
export async function descargarArchivo(url, nombre, enlace) {
  if (!url) return;
  const titulo = enlace?.querySelector('strong')?.textContent?.trim() || nombre;
  if (/\.pdf$/i.test(nombre)) return verPdf(url, titulo, urlDescarga(url, nombre));
  if (/\.(jpe?g|png|webp|gif)$/i.test(nombre)) return verFoto(url, titulo);
  const a = document.createElement('a');
  a.href = urlDescarga(url, nombre); a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
}
export async function verPdf(url, titulo, descarga) {
  const capa = document.createElement('div');
  capa.className = 'visor-html visor-pdf';
  capa.innerHTML = `<div class="visor-barra"><strong>${h(titulo)}</strong>
      ${descarga ? `<a class="btn-chico" href="${h(descarga)}" rel="noopener">⬇ Descargar</a>` : ''}
      <button class="btn-chico" type="button">✕ Cerrar</button></div>
    <div class="visor-lienzo"><p class="espera">Abriendo el archivo…</p></div>`;
  document.body.appendChild(capa);
  document.body.classList.add('con-visor');
  let cerrado = false;
  const cerrar = () => { cerrado = true; capa.remove(); document.body.classList.remove('con-visor'); document.removeEventListener('keydown', esc); };
  const esc = (ev) => { if (ev.key === 'Escape') cerrar(); };
  capa.querySelector('button').onclick = cerrar;
  document.addEventListener('keydown', esc);
  const lienzo = capa.querySelector('.visor-lienzo');
  try {
    const [pdfjs, { default: worker }] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
    pdfjs.GlobalWorkerOptions.workerSrc = worker;
    const r = await fetch(url);
    if (!r.ok) throw new Error(String(r.status));
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await r.arrayBuffer()) }).promise;
    if (cerrado) return;
    lienzo.innerHTML = '';
    const ancho = Math.min(lienzo.clientWidth || innerWidth, 900) - 16;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    for (let n = 1; n <= doc.numPages; n++) {
      if (cerrado) return;
      const pag = await doc.getPage(n);
      const vp0 = pag.getViewport({ scale: 1 });
      const vp = pag.getViewport({ scale: (ancho / vp0.width) * dpr });
      const cv = document.createElement('canvas');
      cv.width = vp.width; cv.height = vp.height;
      cv.style.width = ancho + 'px'; cv.style.height = (vp.height / dpr) + 'px';
      lienzo.appendChild(cv);
      await pag.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
    }
  } catch {
    if (!cerrado) lienzo.innerHTML = '<p class="error">No se pudo abrir el archivo. Probá de nuevo con buena señal, o tocá Descargar.</p>';
  }
}
export function nombreArchivo(titulo, ruta) {
  const ext = (ruta?.match(/\.[a-z0-9]+$/i)?.[0] ?? '').toLowerCase();
  // Algunos navegadores descartan el nombre si trae signos raros (·, tildes): se deja en ASCII simple.
  const base = String(titulo ?? 'material').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\s*·\s*/g, ' - ').replace(/[^A-Za-z0-9 ._()-]+/g, ' ').replace(/\s+/g, ' ').trim() || 'material';
  return base.toLowerCase().endsWith(ext) ? base : base + ext;
}

// Presentaciones HTML: Supabase Storage entrega los .html como texto plano (por seguridad), así que no se pueden
// abrir directo. Se descargan y se muestran en un marco aislado (sandbox sin acceso a la sesión del aula).
export const esHtml = (ruta) => /\.html?$/i.test(ruta ?? '');

// Videos: el recurso guarda el link de YouTube (no hay archivo en el almacenamiento).
export const esVideo = (x) => x?.tipo === 'video';
export function idYoutube(url = '') {
  const m = String(url).trim().match(/^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})(?:[?&#/].*)?$/i);
  return m ? m[1] : null;
}
// Rutas de archivos para firmar (los videos no tienen archivo).
export const rutasArchivos = (recursos) => recursos.filter((x) => !esVideo(x)).map((x) => x.ruta);
// Atributos del botón de material según el tipo.
export function attrMaterial(x, urlMat) {
  if (esVideo(x)) return `href="${h(x.ruta)}" target="_blank" rel="noopener" data-video="${h(idYoutube(x.ruta) ?? '')}"`;
  return `href="${h(urlMat[x.ruta] ?? '#')}" target="_blank" rel="noopener" ${esHtml(x.ruta) ? `data-html="${h(x.ruta)}"` : `data-archivo="${h(x.ruta)}"`}`;
}
export function verVideo(id, titulo) {
  const capa = document.createElement('div');
  capa.className = 'visor-html visor-video';
  capa.innerHTML = `<div class="visor-barra"><strong>${h(titulo)}</strong>${document.fullscreenEnabled ? '<button class="btn-chico pantalla-completa" type="button">⛶ Ampliar</button>' : ''}<button class="btn-chico cerrar" type="button">✕ Cerrar</button></div>
    <div class="marco-video"><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?rel=0&modestbranding=1&playsinline=1"
      title="${h(titulo)}" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen
      referrerpolicy="strict-origin-when-cross-origin"></iframe></div>
    <p class="nota">¿No carga? Probá con mejor señal o <a href="https://www.youtube.com/watch?v=${encodeURIComponent(id)}" target="_blank" rel="noopener">abrilo en YouTube</a>.</p>`;
  document.body.appendChild(capa);
  document.body.classList.add('con-visor');
  const cerrar = () => { capa.remove(); document.body.classList.remove('con-visor'); document.removeEventListener('keydown', esc); };
  const esc = (ev) => { if (ev.key === 'Escape') cerrar(); };
  capa.querySelector('.cerrar').onclick = () => { if (document.fullscreenElement) document.exitFullscreen?.(); cerrar(); };
  const bPc = capa.querySelector('.pantalla-completa');
  if (bPc) bPc.onclick = () => capa.querySelector('.marco-video').requestFullscreen?.().catch(() => {});
  document.addEventListener('keydown', esc);
}
// Fotos de carpeta: se ven dentro del aula (en la app instalada, una pestaña externa se reusa y muestra la foto anterior).
export function verFoto(url, titulo = 'Foto de la carpeta') {
  const capa = document.createElement('div');
  capa.className = 'visor-html visor-foto';
  capa.innerHTML = `<div class="visor-barra"><strong>${h(titulo)}</strong><button class="btn-chico" type="button">✕ Cerrar</button></div>
    <div class="visor-lienzo"><img alt="${h(titulo)}"></div>`;
  capa.querySelector('img').src = url;
  document.body.appendChild(capa);
  document.body.classList.add('con-visor');
  const cerrar = () => { capa.remove(); document.body.classList.remove('con-visor'); document.removeEventListener('keydown', esc); };
  const esc = (ev) => { if (ev.key === 'Escape') cerrar(); };
  capa.querySelector('button').onclick = cerrar;
  document.addEventListener('keydown', esc);
}
export async function verHtml(url, titulo) {
  const capa = document.createElement('div');
  capa.className = 'visor-html';
  capa.innerHTML = `<div class="visor-barra"><strong>${h(titulo)}</strong><button class="btn-chico" type="button">✕ Cerrar</button></div>
    <p class="espera">Abriendo la presentación…</p>`;
  document.body.appendChild(capa);
  document.body.classList.add('con-visor');
  const cerrar = () => { capa.remove(); document.body.classList.remove('con-visor'); document.removeEventListener('keydown', esc); };
  const esc = (ev) => { if (ev.key === 'Escape') cerrar(); };
  capa.querySelector('button').onclick = cerrar;
  document.addEventListener('keydown', esc);
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(String(r.status));
    const texto = await r.text();
    if (!capa.isConnected) return;
    const marco = document.createElement('iframe');
    marco.setAttribute('sandbox', 'allow-scripts');
    marco.setAttribute('title', titulo);
    marco.srcdoc = texto;
    capa.querySelector('.espera').replaceWith(marco);
    marco.focus();
  } catch {
    if (capa.isConnected) capa.querySelector('.espera').outerHTML = '<p class="error">No se pudo abrir la presentación. Probá de nuevo con buena señal.</p>';
  }
}

// Botones de material: solo el tipo, sin el nombre del archivo. Si hay más de uno del mismo tipo, se numeran.
const BOTON_MATERIAL = {
  apunte: { nombre: 'Apunte de clase', icono: '📘', orden: 1 },
  presentacion: { nombre: 'Presentación', icono: '🎞️', orden: 2 },
  video: { nombre: 'Video', icono: '🎬', orden: 3 },
  guia_docente: { nombre: 'Guía docente', icono: '🧑‍🏫', orden: 4 },
  otro: { nombre: 'Otro material', icono: '📎', orden: 5 },
};
export function botonesMaterial(recursos) {
  const tipo = (x) => BOTON_MATERIAL[x.tipo] ? x.tipo : 'otro';
  const total = {}; recursos.forEach((x) => { total[tipo(x)] = (total[tipo(x)] ?? 0) + 1; });
  const visto = {};
  return [...recursos]
    .sort((a, b) => BOTON_MATERIAL[tipo(a)].orden - BOTON_MATERIAL[tipo(b)].orden || a.id - b.id)
    .map((x) => {
      const t = tipo(x); visto[t] = (visto[t] ?? 0) + 1;
      return { recurso: x, clase: t, icono: BOTON_MATERIAL[t].icono,
        nombre: BOTON_MATERIAL[t].nombre + (total[t] > 1 ? ' ' + visto[t] : '') };
    });
}

// Ola verde que separa la foto del panel (portada, saludo y tarjetas de materia).
export const OLA = '<svg class="ola" viewBox="0 0 400 46" preserveAspectRatio="none" aria-hidden="true"><path d="M0 46V22C70 4 150 2 220 16S350 40 400 10V46Z"/></svg>';

// Foto de cada materia (fotos propias de la escuela y la zona, en public/fotos).
export function fotoMateria(nombre = '') {
  const n = nombre.toLowerCase();
  const f = /agropecuaria solidaria|economía agropecuaria|economia agropecuaria/.test(n) ? 'eas7'
    : /econom/.test(n) ? 'eco4' : /derecho/.test(n) ? 'der5' : /comercializ/.test(n) ? 'com6' : 'campo';
  return `${import.meta.env.BASE_URL}fotos/${f}.webp`;
}

// ===== Estética "Bienvenidos" (3/12/2026): portada con foto, collage y tarjetas de acceso con ícono de color =====
const OLA_CREMA = '<svg class="ola-crema" viewBox="0 0 400 46" preserveAspectRatio="none" aria-hidden="true"><path d="M0 46V26C80 6 160 4 230 18S350 42 400 14V46Z"/></svg>';

// Portada: foto de fondo (cielo arriba), título manuscrito, lema con subrayado dorado y, en pantalla ancha, dos fotos al costado.
export function bienvenida({ titulo, lema, sub = '', fondo, fotos = [], etiqueta = 'h1' }) {
  const B = import.meta.env.BASE_URL;
  return `<section class="bienv">
    <div class="bienv-fondo" style="background-image: url(${B}fotos/${fondo})"></div>
    <div class="bienv-texto">
      <${etiqueta} class="bienv-titulo">${titulo}</${etiqueta}>
      ${lema ? `<p class="bienv-lema">${lema}</p>` : ''}
      ${sub ? `<p class="bienv-sub">${sub}</p>` : ''}
    </div>
    ${fotos.length ? `<div class="bienv-fotos" aria-hidden="true">${fotos.map((f) => `<span style="background-image: url(${B}fotos/${f})"></span>`).join('')}</div>` : ''}
    ${OLA_CREMA}
  </section>`;
}

const ICONOS = {
  libro: '<path d="M3 5.5C6 4 9 4 12 6c3-2 6-2 9-.5V19c-3-1.5-6-1.5-9 .5-3-2-6-2-9-.5Z"/><path d="M12 6v13.5"/>',
  hoja: '<path d="M7 3h7l4 4v14H7Z"/><path d="M14 3v4h4M10 12h5M10 16h5"/>',
  calendario: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M8 14h2M12 14h2M16 14h.01M8 17.5h2"/>',
  chat: '<path d="M4 5h11v8H8l-4 3Z"/><path d="M15 9h5v8l-3-2h-6v-2"/>',
  notas: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  persona: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4.5 4.5-6.5 8-6.5s7 2 8 6.5"/>',
  grupo: '<circle cx="9" cy="8" r="3.2"/><circle cx="17" cy="9" r="2.6"/><path d="M3 20c.8-3.8 3.3-5.6 6-5.6s5.2 1.8 6 5.6M15.5 14.6c2.6-.3 4.8 1.2 5.5 4.4"/>',
  llave: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3M14 9l2 2"/>',
  prueba: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3"/><path d="M7.5 15h9"/>',
};
export const COLORES = { verde: '#2e7d32', azul: '#1f6fb5', naranja: '#e5761b', pasto: '#5c9e2c', marino: '#1d4f8f' };

// Tarjetas de acceso: [{ abrir: 'pantalla' | accion: 'nombre', icono, color, titulo, bajada }]
export function tarjetasAcceso(lista) {
  return `<ul class="accesos2">${lista.map((a) => `<li><button type="button" ${a.abrir ? `data-abrir="${a.abrir}"` : `data-accion="${a.accion}"`}>
      <span class="ic${a.img ? ' ic-foto' : ''}" style="--c: ${COLORES[a.color] ?? a.color}">${a.img
        ? `<img src="${import.meta.env.BASE_URL}${a.img}" alt="" width="60" height="60">`
        : `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONOS[a.icono]}</svg>`}</span>
      <strong>${a.titulo}</strong>${a.bajada ? `<small${a.id ? ` id="${a.id}"` : ''}>${a.bajada}</small>` : ''}
      <em class="chip alerta" data-cuenta="${a.cuenta ?? ''}" hidden></em>
    </button></li>`).join('')}</ul>`;
}
