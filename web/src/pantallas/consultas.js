// Consultas al profe: hilos privados alumno ↔ docente de una materia.
// rol 'alumno': ve las suyas y puede abrir una nueva. rol 'docente': ve las de la materia (dictadoId) y responde.
import { listaConsultas, mensajesConsulta, nuevaConsulta, responderConsulta, marcarConsultaLeida, urlsFirmadas, resetearConsultas } from '../sesion.js';
import { h, avatar } from '../util.js';

export const pendientesDocente = (lista) => lista.filter((q) => !q.leida_docente || q.ultimo_autor === 'alumno').length;

// opts: { rol, dictadoId?, dictados? [{id, materia}], clase? {id, dictado_id, numero, titulo}, alCambiar?, esAdmin? }
// Docente: una fila por alumno. Alumno: una fila por materia (el chat con el profe). Las dos abren un chat estilo WhatsApp.
export async function panelConsultas(caja, opts) {
  if (opts.clase) return formNueva(caja, opts);
  return bandeja(caja, opts);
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
    abrirChatDe(caja, { ...opts, clase: null, desdeClase: Boolean(clase) }, dictado);
  });
}

// ─────────────── Bandeja y chat estilo WhatsApp (docente y alumno) ───────────────
function horaChat(f) {
  const d = new Date(f); const hoy = new Date();
  if (d.toDateString() === hoy.toDateString()) return d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
  const ayer = new Date(hoy); ayer.setDate(hoy.getDate() - 1);
  if (d.toDateString() === ayer.toDateString()) return 'Ayer';
  return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', ...(d.getFullYear() !== hoy.getFullYear() ? { year: '2-digit' } : {}) });
}
function diaChat(f) {
  const d = new Date(f); const hoy = new Date(); const ayer = new Date(hoy); ayer.setDate(hoy.getDate() - 1);
  if (d.toDateString() === hoy.toDateString()) return 'Hoy';
  if (d.toDateString() === ayer.toDateString()) return 'Ayer';
  return d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
}
const horaMsj = (f) => new Date(f).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
const pendienteDe = (rol, q) => (rol === 'docente' ? (!q.leida_docente || q.ultimo_autor === 'alumno') : !q.leida_alumno);
const otro = (rol) => (rol === 'docente' ? 'alumno' : 'docente');

// Docente: agrupa por alumno. Alumno: por materia (incluye materias sin consultas, para poder escribir).
async function cargarConversaciones(opts) {
  const { rol } = opts;
  const r = await listaConsultas(rol === 'docente' ? opts.dictadoId : null);
  const msjs = await Promise.all(r.lista.map((q) => mensajesConsulta(q.id)));
  const grupos = new Map();
  const nuevo = (clave, extra) => ({ clave, hilos: [], mensajes: [], ...extra });
  if (rol === 'alumno') (opts.dictados ?? []).forEach((d) => grupos.set(d.id, nuevo(d.id, { dictadoId: d.id, materia: d.materia })));
  r.lista.forEach((q, i) => {
    const clave = rol === 'docente' ? (q.alumnos?.legajo ?? `?${q.id}`) : q.dictado_id;
    if (!grupos.has(clave)) grupos.set(clave, nuevo(clave, { dictadoId: q.dictado_id, materia: q.dictados?.materias?.nombre }));
    const g = grupos.get(clave);
    g.perfil ??= q.alumnos?.perfiles ?? {};
    g.hilos.push(q);
    msjs[i].lista.forEach((m) => g.mensajes.push({ ...m, hilo: q }));
  });
  const lista = [...grupos.values()].map((g) => {
    g.mensajes.sort((a, b) => a.creado_en.localeCompare(b.creado_en) || a.id - b.id);
    g.ultimo = g.mensajes.at(-1) ?? null;
    g.ultimaEn = g.ultimo?.creado_en ?? g.hilos[0]?.ultima_en ?? '';
    const pend = g.hilos.filter((q) => pendienteDe(rol, q)).length;
    let n = 0; for (let k = g.mensajes.length - 1; k >= 0 && g.mensajes[k].autor === otro(rol); k--) n++;
    g.sinLeer = pend ? Math.max(n, 1) : 0;
    return g;
  }).sort((a, b) => b.ultimaEn.localeCompare(a.ultimaEn));
  return { grupos: lista, error: r.error, total: r.lista.length };
}

const nombreGrupo = (rol, g) => (rol === 'docente' ? `${h(g.perfil.apellido)}, ${h(g.perfil.nombre)}` : `${h(g.materia ?? 'Materia')} · Profe`);
function avatarGrupo(rol, g, fotos) {
  if (rol === 'docente') return avatar(fotos[g.perfil.foto_ruta], g.perfil.nombre, g.perfil.apellido);
  const [a, b] = (g.materia ?? 'P').split(/\s+/).filter((w) => w.length > 2);
  return avatar(null, a ?? 'P', b ?? '');
}

async function bandeja(caja, opts, filtro = '') {
  const { rol } = opts;
  caja.innerHTML = '<p class="espera">Cargando consultas…</p>';
  const { grupos, error, total } = await cargarConversaciones(opts);
  if (!caja.isConnected) return;
  const fotos = rol === 'docente' ? await urlsFirmadas('perfiles', grupos.map((g) => g.perfil?.foto_ruta).filter(Boolean)) : {};
  const previa = (g) => {
    const u = g.ultimo;
    if (!u) return rol === 'alumno' ? 'Tocá para escribirle al profe' : h(g.hilos[0]?.asunto ?? '');
    return `${u.autor === rol ? '<span class="wa-vos">Vos:</span> ' : ''}${h(u.texto.replace(/\s+/g, ' ').slice(0, 90))}`;
  };
  caja.innerHTML = `
    ${rol === 'alumno' ? '<p class="nota">¿Tenés una duda con una clase o una tarea? Escribile al profe. <b>Tu consulta la ve solo él.</b></p>' : ''}
    <div class="wa">
      ${grupos.length > 4 ? `<label class="wa-buscar"><span aria-hidden="true">🔍</span><input type="search" placeholder="Buscar ${rol === 'docente' ? 'alumno' : 'materia'}" value="${h(filtro)}" aria-label="Buscar"></label>` : ''}
      ${error ? `<p class="error">${h(error)}</p>` : ''}
      ${grupos.length ? `<ul class="wa-lista">${grupos.map((g, i) => `<li data-nombre="${h(rol === 'docente' ? `${g.perfil.apellido ?? ''} ${g.perfil.nombre ?? ''}` : g.materia ?? '').toLowerCase()}">
        <button class="consulta wa-fila${g.sinLeer ? ' sin-leer' : ''}" data-i="${i}">
          ${avatarGrupo(rol, g, fotos)}
          <span class="wa-medio"><strong>${nombreGrupo(rol, g)}</strong><small>${previa(g)}</small></span>
          <span class="wa-der"><time>${g.ultimaEn ? h(horaChat(g.ultimaEn)) : ''}</time>${g.sinLeer ? `<b class="wa-globo" aria-label="${g.sinLeer} ${rol === 'docente' ? 'sin responder' : 'respuestas nuevas'}">${g.sinLeer}</b>` : ''}</span>
        </button></li>`).join('')}</ul>`
        : `<div class="vacio"><p>${rol === 'alumno' ? 'Todavía no hiciste consultas.' : 'No hay consultas en esta materia.'}</p></div>`}
    </div>
    ${rol === 'alumno' ? '<button class="btn sec" id="nueva-consulta">✍️ Nueva consulta</button>' : ''}
    ${rol === 'docente' && opts.esAdmin && total ? `<div class="zona-borrar"><button class="btn-chico peligro" id="resetear-consultas">Borrar todas las consultas de este curso</button>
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
    opts.alCambiar?.(); bandeja(caja, opts);
  });
  caja.querySelector('#nueva-consulta')?.addEventListener('click', () => formNueva(caja, opts));
  caja.querySelectorAll('.wa-fila').forEach((b) => b.addEventListener('click', () => chat(caja, grupos[b.dataset.i], opts, fotos, buscar?.value ?? '')));
}

// Abre directamente el chat de una materia (alumno, después de crear una consulta).
async function abrirChatDe(caja, opts, dictadoId) {
  caja.innerHTML = '<p class="espera">Abriendo el chat…</p>';
  const { grupos } = await cargarConversaciones(opts);
  if (!caja.isConnected) return;
  const g = grupos.find((x) => x.dictadoId === dictadoId);
  return g ? chat(caja, g, opts, {}, '') : bandeja(caja, opts);
}

const NUEVO = 'nuevo';
async function chat(caja, g, opts, fotos, filtro) {
  const { rol } = opts;
  const marcar = g.hilos.filter((q) => (rol === 'docente' ? !q.leida_docente : !q.leida_alumno));
  if (marcar.length) Promise.all(marcar.map((q) => marcarConsultaLeida(q.id))).then(() => opts.alCambiar?.());
  // Destino de la respuesta: el tema del último mensaje del otro (o el más reciente). El alumno puede abrir un tema nuevo.
  const ultOtro = [...g.mensajes].reverse().find((m) => m.autor === otro(rol));
  let destino = g.hilos.length ? (ultOtro?.hilo ?? g.mensajes.at(-1)?.hilo ?? g.hilos[0]).id : NUEVO;
  const pintar = () => {
    if (!g.mensajes.length) return `<li class="wa-dia"><span>${rol === 'alumno' ? 'Escribile al profe: la consulta la ve solo él' : 'Sin mensajes'}</span></li>`;
    let dia = '', hiloAnt = null;
    return g.mensajes.map((m) => {
      let sep = '';
      const d = new Date(m.creado_en).toDateString();
      if (d !== dia) { dia = d; sep += `<li class="wa-dia"><span>${h(diaChat(m.creado_en))}</span></li>`; }
      if (m.hilo?.id !== hiloAnt) { hiloAnt = m.hilo?.id; sep += `<li class="wa-tema"><span>📌 ${h(m.hilo?.asunto ?? 'Tema nuevo')}${m.hilo?.clases ? ` · Clase ${h(m.hilo.clases.numero)}` : ''}</span></li>`; }
      const mio = m.autor === rol;
      return `${sep}<li class="msj ${mio ? 'mio' : 'otro'}${m.pendiente ? ' enviando' : ''}"><p>${h(m.texto).replace(/\n/g, '<br>')}</p><time>${h(horaMsj(m.creado_en))}${mio ? (m.pendiente ? ' 🕓' : ' ✓') : ''}</time></li>`;
    }).join('');
  };
  const opciones = () => [...g.hilos.map((q) => `<option value="${q.id}" ${q.id === destino ? 'selected' : ''}>${h(q.asunto)}</option>`),
    ...(rol === 'alumno' ? [`<option value="${NUEVO}" ${destino === NUEVO ? 'selected' : ''}>➕ Tema nuevo</option>`] : [])].join('');
  const conSelector = () => g.hilos.length > 1 || (rol === 'alumno' && g.hilos.length >= 1);
  const sub = rol === 'docente' ? `Legajo ${h(g.clave)} · ${g.hilos.length} tema${g.hilos.length !== 1 ? 's' : ''}` : (g.hilos.length ? `${g.hilos.length} tema${g.hilos.length !== 1 ? 's' : ''} · lo ve solo el profe` : 'Lo ve solo el profe');
  caja.innerHTML = `
    <div class="wa-chat hilo">
      <header class="wa-cab">
        ${opts.desdeClase ? '' : '<button class="wa-atras" id="volver-consultas" aria-label="Volver a las consultas">←</button>'}
        ${avatarGrupo(rol, g, fotos)}
        <span class="wa-medio"><strong>${nombreGrupo(rol, g)}</strong><small>${sub}</small></span>
      </header>
      <ol class="mensajes wa-cuerpo" aria-live="polite">${pintar()}</ol>
      <form class="responder wa-escribir">
        <label class="wa-destino" ${conSelector() ? '' : 'hidden'}>${rol === 'docente' ? 'Respondés en:' : 'Escribís en:'} <select name="hilo">${opciones()}</select></label>
        <div class="wa-caja">
          <textarea name="texto" maxlength="1500" rows="1" required placeholder="${rol === 'docente' ? 'Escribí una respuesta' : 'Escribí tu mensaje'}" aria-label="Tu mensaje"></textarea>
          <button class="wa-enviar" aria-label="Enviar">➤</button>
        </div>
        <p class="error" hidden></p>
      </form>
    </div>`;
  const cuerpo = caja.querySelector('.wa-cuerpo');
  const alFondo = () => { cuerpo.scrollTop = cuerpo.scrollHeight; };
  alFondo();
  caja.querySelector('#volver-consultas')?.addEventListener('click', () => bandeja(caja, opts, filtro));
  const f = caja.querySelector('.responder'); const err = f.querySelector('.error'); const ta = f.texto;
  ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = `${Math.min(ta.scrollHeight, 140)}px`; });
  f.hilo.addEventListener('change', () => { destino = f.hilo.value === NUEVO ? NUEVO : Number(f.hilo.value); });
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const texto = ta.value.trim(); if (!texto) return;
    const b = f.querySelector('.wa-enviar'); b.disabled = true; err.hidden = true;
    let hilo = g.hilos.find((q) => q.id === destino);
    const m = { id: Date.now(), autor: rol, texto, creado_en: new Date().toISOString(), hilo: hilo ?? { asunto: texto.slice(0, 120) }, pendiente: true };
    g.mensajes.push(m); cuerpo.innerHTML = pintar(); alFondo(); ta.value = ''; ta.style.height = 'auto';
    const x = destino === NUEVO ? await nuevaConsulta(g.dictadoId, '', texto, null) : await responderConsulta(destino, texto);
    b.disabled = false;
    if (x.error) { g.mensajes.pop(); cuerpo.innerHTML = pintar(); ta.value = texto; err.textContent = x.error; err.hidden = false; return; }
    if (destino === NUEVO) {
      hilo = { id: x.data, asunto: texto.slice(0, 120), clases: null, leida_alumno: true, leida_docente: false, ultimo_autor: 'alumno' };
      g.hilos.unshift(hilo); m.hilo = hilo; destino = hilo.id;
      const l = f.querySelector('.wa-destino'); l.hidden = !conSelector(); f.hilo.innerHTML = opciones();
    } else Object.assign(hilo, rol === 'docente' ? { leida_docente: true, ultimo_autor: 'docente' } : { leida_alumno: true, ultimo_autor: 'alumno' });
    m.pendiente = false; cuerpo.innerHTML = pintar(); alFondo(); opts.alCambiar?.(); ta.focus();
  });
}
