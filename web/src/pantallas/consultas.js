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
