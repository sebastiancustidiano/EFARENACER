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

// Archivos (PDF, imágenes): se bajan con fetch y se guardan con un nombre propio. Así cada toque descarga el archivo
// correcto. Abrir el link directo fallaba en el celular: la app instalada reutilizaba la pestaña del PDF anterior.
export async function descargarArchivo(url, nombre, enlace) {
  const aviso = enlace?.querySelector('small.estado') ?? (() => {
    if (!enlace) return null;
    const s = document.createElement('small'); s.className = 'estado'; enlace.appendChild(s); return s;
  })();
  const decir = (t) => { if (aviso) aviso.textContent = t; };
  decir('Descargando…');
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(String(r.status));
    const blob = await r.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nombre;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    decir('Listo: quedó en Descargas.');
  } catch {
    decir('No se pudo descargar. Probá de nuevo con buena señal.');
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
  guia_docente: { nombre: 'Guía docente', icono: '🧑‍🏫', orden: 3 },
  otro: { nombre: 'Otro material', icono: '📎', orden: 4 },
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
