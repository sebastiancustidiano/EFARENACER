// Consultas al profe: hilos privados alumno ↔ docente de una materia.
// rol 'alumno': ve las suyas y puede abrir una nueva. rol 'docente': ve las de la materia (dictadoId) y responde.
import { listaConsultas, mensajesConsulta, nuevaConsulta, responderConsulta, marcarConsultaLeida, urlsFirmadas, resetearConsultas } from '../sesion.js';
import { h, fechaHora, avatar } from '../util.js';

const estadoAlumno = (q) => (!q.leida_alumno ? ['Respuesta nueva', 'info'] : q.ultimo_autor === 'alumno' ? ['Esperando respuesta', 'neutro'] : ['Respondida', 'ok']);
const estadoDocente = (q) => (!q.leida_docente ? ['Sin leer', 'alerta'] : q.ultimo_autor === 'alumno' ? ['Sin responder', 'alerta'] : ['Respondida', 'ok']);
export const pendientesDocente = (lista) => lista.filter((q) => !q.leida_docente || q.ultimo_autor === 'alumno').length;

// opts: { rol, dictadoId?, dictados? [{id, materia}], clase? {id, dictado_id, numero, titulo}, alCambiar? () }
export async function panelConsultas(caja, opts) {
  const { rol } = opts;
  if (opts.clase) return formNueva(caja, opts);
  if (rol === 'docente') return bandejaDocente(caja, opts);
  caja.innerHTML = '<p class="espera">Cargando consultas…</p>';
  const r = await listaConsultas(rol === 'docente' ? opts.dictadoId : null);
  if (!caja.isConnected) return;
  const lista = r.lista;
  const fotos = rol === 'docente' ? await urlsFirmadas('perfiles', lista.map((q) => q.alumnos?.perfiles?.foto_ruta).filter(Boolean)) : {};
  caja.innerHTML = `
    ${rol === 'alumno' ? `<p class="nota">¿Tenés una duda con una clase o una tarea? Escribile al profe. <b>Tu consulta la ve solo él.</b></p>
      <button class="btn" id="nueva-consulta">Nueva consulta</button>` : ''}
    ${r.error ? `<p class="error">${h(r.error)}</p>` : ''}
    ${lista.length ? `<ul class="lista consultas">${lista.map((q, i) => {
      const [txt, color] = rol === 'alumno' ? estadoAlumno(q) : estadoDocente(q);
      const p = q.alumnos?.perfiles ?? {};
      return `<li><button class="curso consulta" data-i="${i}">
        ${rol === 'docente' ? avatar(fotos[p.foto_ruta], p.nombre, p.apellido) : ''}
        <span class="crece"><strong>${h(q.asunto)}</strong>
          <small class="gris">${rol === 'docente' ? `${h(p.apellido)}, ${h(p.nombre)} · ` : `${h(q.dictados?.materias?.nombre ?? '')} · `}${q.clases ? `Clase ${h(q.clases.numero)} · ` : ''}${h(fechaHora(q.ultima_en))}</small></span>
        <em class="chip ${color}">${txt}</em></button></li>`;
    }).join('')}</ul>`
      : `<div class="vacio"><p>${rol === 'alumno' ? 'Todavía no hiciste consultas.' : 'No hay consultas en esta materia.'}</p></div>`}
    ${rol === 'docente' && opts.esAdmin && lista.length ? `<div class="zona-borrar"><button class="btn-chico peligro" id="resetear-consultas">Borrar todas las consultas de este curso</button>
      <p class="nota">Solo administrador. Se borran los ${lista.length} hilos con todos sus mensajes, para alumnos y docente. No se puede deshacer.</p><p class="error" hidden></p></div>` : ''}`;
  const bRes = caja.querySelector('#resetear-consultas');
  bRes?.addEventListener('click', async () => {
    if (!bRes.dataset.seguro) { bRes.dataset.seguro = '1'; bRes.textContent = `¿Seguro? Se borran ${lista.length} consulta${lista.length > 1 ? 's' : ''}. Tocá otra vez`; return; }
    bRes.disabled = true;
    const x = await resetearConsultas(opts.dictadoId);
    if (x.error) { const e = bRes.parentElement.querySelector('.error'); e.textContent = x.error; e.hidden = false; bRes.disabled = false; return; }
    opts.alCambiar?.(); panelConsultas(caja, opts);
  });
  caja.querySelector('#nueva-consulta')?.addEventListener('click', () => formNueva(caja, opts));
  caja.querySelectorAll('.consulta').forEach((b) => b.addEventListener('click', () => hilo(caja, lista[b.dataset.i], opts)));
}

function formNueva(caja, opts) {
  const { dictados = [], clase } = opts;
  const opciones = clase ? [] : dictados;
  caja.innerHTML = `
    <form class="nueva-consulta">
      ${clase ? `<p class="nota">Consulta sobre la <b>Clase ${h(clase.numero)} · ${h(clase.titulo)}</b>. La ve solo el profe.</p>` : ''}
      ${opciones.length > 1 ? `<label>Materia<select name="dictado">${opciones.map((d) => `<option value="${d.id}">${h(d.materia)}</option>`).join('')}</select></label>` : ''}
      <label>Asunto <small>(opcional)</small><input name="asunto" maxlength="120" placeholder="Ej.: No entiendo el punto de equilibrio"></label>
      <label>Tu consulta<textarea name="texto" maxlength="1500" rows="5" required placeholder="Contale al profe qué no entendiste o qué te pasó."></textarea></label>
      <p class="error" hidden></p>
      <button class="btn">Enviar consulta</button>
      ${clase ? '' : '<button type="button" class="btn sec" id="cancelar">Cancelar</button>'}
    </form>`;
  const f = caja.querySelector('form'); const err = f.querySelector('.error');
  f.querySelector('#cancelar')?.addEventListener('click', () => panelConsultas(caja, opts));
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const dictado = clase ? clase.dictado_id : Number(f.dictado?.value ?? opciones[0]?.id);
    const b = f.querySelector('button.btn'); b.disabled = true; b.textContent = 'Enviando…';
    const r = await nuevaConsulta(dictado, f.asunto.value, f.texto.value, clase?.id ?? null);
    if (r.error) { err.textContent = r.error; err.hidden = false; b.disabled = false; b.textContent = 'Enviar consulta'; return; }
    opts.alCambiar?.();
    const nueva = (await listaConsultas()).lista.find((q) => q.id === r.data);
    if (nueva) hilo(caja, nueva, { ...opts, clase: null, desdeClase: Boolean(clase) });
    else panelConsultas(caja, { ...opts, clase: null });
  });
}

async function hilo(caja, q, opts) {
  const { rol } = opts;
  caja.innerHTML = '<p class="espera">Abriendo la consulta…</p>';
  const [r] = await Promise.all([mensajesConsulta(q.id),
    (rol === 'alumno' ? !q.leida_alumno : !q.leida_docente) ? marcarConsultaLeida(q.id).then(() => opts.alCambiar?.()) : null]);
  if (!caja.isConnected) return;
  const p = q.alumnos?.perfiles ?? {};
  caja.innerHTML = `
    <div class="hilo">
      <p class="volanta">${rol === 'docente' ? `${h(p.apellido)}, ${h(p.nombre)} · ` : ''}${h(q.dictados?.materias?.nombre ?? '')}${q.clases ? ` · Clase ${h(q.clases.numero)} · ${h(q.clases.titulo)}` : ''}</p>
      <h3>${h(q.asunto)}</h3>
      ${r.error ? `<p class="error">${h(r.error)}</p>` : ''}
      <ol class="mensajes">${r.lista.map((m) => `
        <li class="msj ${m.autor === rol ? 'mio' : 'otro'}">
          <span class="quien">${m.autor === 'docente' ? 'Profe' : rol === 'alumno' ? 'Vos' : h(p.nombre)}</span>
          <p>${h(m.texto).replace(/\n/g, '<br>')}</p><time>${h(fechaHora(m.creado_en))}</time></li>`).join('')}</ol>
      <form class="responder">
        <label>${rol === 'docente' ? 'Tu respuesta' : 'Responder o repreguntar'}<textarea name="texto" maxlength="1500" rows="3" required></textarea></label>
        <p class="error" hidden></p>
        <button class="btn">Enviar</button>
      </form>
      ${opts.desdeClase ? '' : '<button class="btn sec" id="volver-consultas">Volver a las consultas</button>'}
    </div>`;
  caja.querySelector('#volver-consultas')?.addEventListener('click', () => panelConsultas(caja, { ...opts, clase: null }));
  const f = caja.querySelector('.responder'); const err = f.querySelector('.error');
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const b = f.querySelector('button'); b.disabled = true;
    const x = await responderConsulta(q.id, f.texto.value);
    if (x.error) { err.textContent = x.error; err.hidden = false; b.disabled = false; return; }
    opts.alCambiar?.();
    hilo(caja, { ...q, leida_alumno: true, leida_docente: true }, opts);
  });
}

// ─────────────── Docente: bandeja estilo WhatsApp ───────────────
// Una fila por alumno (todas sus consultas de la materia juntas). Al tocarla se abre el chat continuo.
const hoyISO = () => new Date().toDateString();
function horaChat(f) {
  const d = new Date(f); const hoy = new Date();
  if (d.toDateString() === hoy.toDateString()) return d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
  const ayer = new Date(hoy); ayer.setDate(hoy.getDate() - 1);
  if (d.toDateString() === ayer.toDateString()) return 'Ayer';
  return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', ...(d.getFullYear() !== hoy.getFullYear() ? { year: '2-digit' } : {}) });
}
const diaChat = (f) => {
  const d = new Date(f); const hoy = new Date(); const ayer = new Date(hoy); ayer.setDate(hoy.getDate() - 1);
  if (d.toDateString() === hoyISO()) return 'Hoy';
  if (d.toDateString() === ayer.toDateString()) return 'Ayer';
  return d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
};
const horaMsj = (f) => new Date(f).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });

// Agrupa los hilos por alumno y trae los mensajes de todos (para el último mensaje y el chat).
async function cargarConversaciones(dictadoId) {
  const r = await listaConsultas(dictadoId);
  const msjs = await Promise.all(r.lista.map((q) => mensajesConsulta(q.id)));
  const porAlumno = new Map();
  r.lista.forEach((q, i) => {
    const clave = q.alumnos?.legajo ?? `?${q.id}`;
    if (!porAlumno.has(clave)) porAlumno.set(clave, { clave, perfil: q.alumnos?.perfiles ?? {}, hilos: [], mensajes: [] });
    const g = porAlumno.get(clave);
    g.hilos.push(q);
    msjs[i].lista.forEach((m) => g.mensajes.push({ ...m, hilo: q }));
  });
  const grupos = [...porAlumno.values()].map((g) => {
    g.mensajes.sort((a, b) => a.creado_en.localeCompare(b.creado_en) || a.id - b.id);
    g.ultimo = g.mensajes.at(-1) ?? null;
    g.ultimaEn = g.ultimo?.creado_en ?? g.hilos[0].ultima_en;
    g.pendientes = g.hilos.filter((q) => !q.leida_docente || q.ultimo_autor === 'alumno');
    // mensajes del alumno después de la última respuesta del profe
    let n = 0; for (let k = g.mensajes.length - 1; k >= 0 && g.mensajes[k].autor === 'alumno'; k--) n++;
    g.sinLeer = g.pendientes.length ? Math.max(n, 1) : 0;
    return g;
  }).sort((a, b) => b.ultimaEn.localeCompare(a.ultimaEn));
  return { grupos, error: r.error, total: r.lista.length };
}

async function bandejaDocente(caja, opts, filtro = '') {
  caja.innerHTML = '<p class="espera">Cargando consultas…</p>';
  const { grupos, error, total } = await cargarConversaciones(opts.dictadoId);
  if (!caja.isConnected) return;
  const fotos = await urlsFirmadas('perfiles', grupos.map((g) => g.perfil.foto_ruta).filter(Boolean));
  caja.innerHTML = `
    <div class="wa">
      ${grupos.length > 4 ? `<label class="wa-buscar"><span aria-hidden="true">🔍</span><input type="search" placeholder="Buscar alumno" value="${h(filtro)}" aria-label="Buscar alumno"></label>` : ''}
      ${error ? `<p class="error">${h(error)}</p>` : ''}
      ${grupos.length ? `<ul class="wa-lista">${grupos.map((g, i) => {
        const u = g.ultimo; const p = g.perfil;
        const previa = u ? `${u.autor === 'docente' ? '<span class="wa-vos">Vos:</span> ' : ''}${h(u.texto.replace(/\s+/g, ' ').slice(0, 90))}` : h(g.hilos[0].asunto);
        return `<li data-nombre="${h(`${p.apellido ?? ''} ${p.nombre ?? ''}`.toLowerCase())}"><button class="consulta wa-fila${g.sinLeer ? ' sin-leer' : ''}" data-i="${i}">
          ${avatar(fotos[p.foto_ruta], p.nombre, p.apellido)}
          <span class="wa-medio"><strong>${h(p.apellido)}, ${h(p.nombre)}</strong><small>${previa}</small></span>
          <span class="wa-der"><time>${h(horaChat(g.ultimaEn))}</time>${g.sinLeer ? `<b class="wa-globo" aria-label="${g.sinLeer} sin responder">${g.sinLeer}</b>` : ''}</span>
        </button></li>`;
      }).join('')}</ul>` : '<div class="vacio"><p>No hay consultas en esta materia.</p></div>'}
    </div>
    ${opts.esAdmin && total ? `<div class="zona-borrar"><button class="btn-chico peligro" id="resetear-consultas">Borrar todas las consultas de este curso</button>
      <p class="nota">Solo administrador. Se borran los ${total} hilos con todos sus mensajes, para alumnos y docente. No se puede deshacer.</p><p class="error" hidden></p></div>` : ''}`;
  const buscar = caja.querySelector('.wa-buscar input');
  const filtrar = () => { const t = buscar.value.trim().toLowerCase(); caja.querySelectorAll('.wa-lista li').forEach((li) => { li.hidden = Boolean(t) && !li.dataset.nombre.includes(t); }); };
  if (buscar) { buscar.addEventListener('input', filtrar); filtrar(); }
  const bRes = caja.querySelector('#resetear-consultas');
  bRes?.addEventListener('click', async () => {
    if (!bRes.dataset.seguro) { bRes.dataset.seguro = '1'; bRes.textContent = `¿Seguro? Se borran ${total} consulta${total > 1 ? 's' : ''}. Tocá otra vez`; return; }
    bRes.disabled = true;
    const x = await resetearConsultas(opts.dictadoId);
    if (x.error) { const e = bRes.parentElement.querySelector('.error'); e.textContent = x.error; e.hidden = false; bRes.disabled = false; return; }
    opts.alCambiar?.(); bandejaDocente(caja, opts);
  });
  caja.querySelectorAll('.wa-fila').forEach((b) => b.addEventListener('click', () => chatDocente(caja, grupos[b.dataset.i], opts, fotos, buscar?.value ?? '')));
}

async function chatDocente(caja, g, opts, fotos, filtro) {
  // Al abrir: marca leídos los hilos pendientes del alumno.
  const sinLeer = g.hilos.filter((q) => !q.leida_docente);
  if (sinLeer.length) Promise.all(sinLeer.map((q) => marcarConsultaLeida(q.id))).then(() => opts.alCambiar?.());
  const p = g.perfil;
  // Se responde en el hilo del último mensaje del alumno (o el más reciente).
  const ultAlumno = [...g.mensajes].reverse().find((m) => m.autor === 'alumno');
  let destino = (ultAlumno?.hilo ?? g.hilos[0]).id;
  const pintar = () => {
    let dia = '', hiloAnt = null;
    const burbujas = g.mensajes.map((m) => {
      let sep = '';
      const d = new Date(m.creado_en).toDateString();
      if (d !== dia) { dia = d; sep += `<li class="wa-dia"><span>${h(diaChat(m.creado_en))}</span></li>`; }
      if (m.hilo.id !== hiloAnt) { hiloAnt = m.hilo.id; sep += `<li class="wa-tema"><span>📌 ${h(m.hilo.asunto)}${m.hilo.clases ? ` · Clase ${h(m.hilo.clases.numero)}` : ''}</span></li>`; }
      return `${sep}<li class="msj ${m.autor === 'docente' ? 'mio' : 'otro'}${m.pendiente ? ' enviando' : ''}"><p>${h(m.texto).replace(/\n/g, '<br>')}</p><time>${h(horaMsj(m.creado_en))}${m.autor === 'docente' ? (m.pendiente ? ' 🕓' : ' ✓') : ''}</time></li>`;
    }).join('');
    return burbujas;
  };
  caja.innerHTML = `
    <div class="wa-chat">
      <header class="wa-cab">
        <button class="wa-atras" id="volver-consultas" aria-label="Volver a las consultas">←</button>
        ${avatar(fotos[p.foto_ruta], p.nombre, p.apellido)}
        <span class="wa-medio"><strong>${h(p.apellido)}, ${h(p.nombre)}</strong><small>Legajo ${h(g.clave)} · ${g.hilos.length} tema${g.hilos.length > 1 ? 's' : ''}</small></span>
      </header>
      <ol class="mensajes wa-cuerpo" aria-live="polite">${pintar()}</ol>
      <form class="responder wa-escribir">
        ${g.hilos.length > 1 ? `<label class="wa-destino">Respondés en: <select name="hilo">${g.hilos.map((q) => `<option value="${q.id}" ${q.id === destino ? 'selected' : ''}>${h(q.asunto)}</option>`).join('')}</select></label>` : ''}
        <div class="wa-caja">
          <textarea name="texto" maxlength="1500" rows="1" required placeholder="Escribí una respuesta" aria-label="Tu respuesta"></textarea>
          <button class="wa-enviar" aria-label="Enviar">➤</button>
        </div>
        <p class="error" hidden></p>
      </form>
    </div>`;
  const cuerpo = caja.querySelector('.wa-cuerpo');
  const alFondo = () => { cuerpo.scrollTop = cuerpo.scrollHeight; };
  alFondo();
  caja.querySelector('#volver-consultas').addEventListener('click', () => bandejaDocente(caja, opts, filtro));
  const f = caja.querySelector('.responder'); const err = f.querySelector('.error'); const ta = f.texto;
  ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = `${Math.min(ta.scrollHeight, 140)}px`; });
  f.hilo?.addEventListener('change', () => { destino = Number(f.hilo.value); });
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const texto = ta.value.trim(); if (!texto) return;
    const b = f.querySelector('.wa-enviar'); b.disabled = true; err.hidden = true;
    const hilo = g.hilos.find((q) => q.id === destino);
    const m = { id: Date.now(), autor: 'docente', texto, creado_en: new Date().toISOString(), hilo, pendiente: true };
    g.mensajes.push(m); cuerpo.innerHTML = pintar(); alFondo(); ta.value = ''; ta.style.height = 'auto';
    const x = await responderConsulta(destino, texto);
    b.disabled = false;
    if (x.error) { g.mensajes.pop(); cuerpo.innerHTML = pintar(); ta.value = texto; err.textContent = x.error; err.hidden = false; return; }
    m.pendiente = false; Object.assign(hilo, { leida_docente: true, ultimo_autor: 'docente' });
    cuerpo.innerHTML = pintar(); alFondo(); opts.alCambiar?.(); ta.focus();
  });
}
