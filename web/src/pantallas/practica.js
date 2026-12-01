import { rendirPractica, detalleIntento, clavesDePractica } from '../sesion.js';
import { h, md, num, fechaHora, avatar } from '../util.js';

const VF = { true: 'Verdadero', false: 'Falso' };
const textoRespuesta = (item, r) => {
  if (r === null || r === undefined) return '—';
  if (item.tipo === 'opcion') return item.opciones?.[r] ?? '—';
  if (item.tipo === 'vf') return VF[r];
  return String(r);
};

function cabecera(a) {
  const intentos = a.intentos ?? [];
  const mejor = intentos.length ? Math.max(...intentos.map((i) => Number(i.nota))) : null;
  const max = a.intentos_max;
  return { intentos, mejor, quedan: max == null ? null : Math.max(0, max - intentos.length), max };
}

// ---------------- Alumno ----------------
export function bloquePracticaAlumno(a, recargar) {
  const div = document.createElement('div');
  div.className = 'tarea practica';
  const { intentos, mejor, quedan, max } = cabecera(a);
  const vencida = a.vence_en && new Date(a.vence_en) < new Date() && a.cuenta_nota;
  const puede = !vencida && (quedan === null || quedan > 0);

  const resumen = () => {
    div.innerHTML = `
      <div class="tarea-cab"><h2>${h(a.titulo)}</h2><span class="chip ${a.cuenta_nota ? 'alerta' : 'info'}">${a.cuenta_nota ? 'Lleva nota' : 'Repaso'}</span></div>
      ${a.vence_en ? `<p class="vence">${a.cuenta_nota ? 'Hasta' : 'Sugerido hasta'} el ${h(fechaHora(a.vence_en))}</p>` : ''}
      <div class="consigna">${md(a.consigna)}</div>
      <p class="nota">${a.items.length} pregunta${a.items.length === 1 ? '' : 's'} · ${max == null ? 'intentos ilimitados' : `${intentos.length} de ${max} intentos usados`}${a.cuenta_nota ? ' · vale el mejor intento y suma a tu nota de Trabajo' : ''}</p>
      ${mejor !== null ? `<div class="marcador"><span>Tu mejor nota</span><b>${h(num(mejor))}</b></div>` : ''}
      ${intentos.length ? `<ul class="intentos">${intentos.map((i) => `<li><button class="btn-chico" data-intento="${i.id}">Intento ${i.numero}: ${h(num(i.nota))} · ver</button></li>`).join('')}</ul><div class="detalle-intento"></div>` : ''}
      ${puede ? `<button class="btn empezar">${intentos.length ? 'Volver a intentar' : 'Empezar'}</button>` : `<p class="nota">${vencida ? 'La práctica ya venció.' : 'Ya usaste todos los intentos.'}</p>`}`;
    div.querySelector('.empezar')?.addEventListener('click', formulario);
    div.querySelectorAll('[data-intento]').forEach((b) => b.addEventListener('click', async () => {
      const r = await detalleIntento(Number(b.dataset.intento));
      div.querySelector('.detalle-intento').innerHTML = r.error ? `<p class="error">${h(r.error)}</p>` : correccion(r.data, r.data.detalle);
    }));
  };

  const formulario = () => {
    div.innerHTML = `
      <div class="tarea-cab"><h2>${h(a.titulo)}</h2></div>
      <form class="cuestionario">${a.items.map((it, n) => `
        <fieldset data-item="${it.id}">
          <legend><span class="num">${n + 1}</span> ${h(it.enunciado)}</legend>
          ${it.tipo === 'opcion' ? it.opciones.map((o, k) => `<label class="opcion"><input type="radio" name="i${it.id}" value="${k}"> ${h(o)}</label>`).join('') : ''}
          ${it.tipo === 'vf' ? `<div class="vf"><label class="opcion"><input type="radio" name="i${it.id}" value="true"> Verdadero</label><label class="opcion"><input type="radio" name="i${it.id}" value="false"> Falso</label></div>` : ''}
          ${it.tipo === 'corta' ? `<input type="text" name="i${it.id}" autocomplete="off" maxlength="120" placeholder="Escribí tu respuesta">` : ''}
        </fieldset>`).join('')}
        <p class="error" hidden></p>
        <p class="nota">Al tocar "Enviar y corregir" tu nota se guarda y le llega al profe. No tenés que hacer nada más.</p>
        <button class="btn" type="submit">Enviar y corregir</button>
        <button class="btn sec" type="button" id="cancelar">Cancelar</button>
      </form>`;
    const f = div.querySelector('form');
    div.querySelector('#cancelar').onclick = resumen;
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const respuestas = {}; let vacias = 0;
      for (const it of a.items) {
        const v = it.tipo === 'corta' ? f[`i${it.id}`].value.trim() : f.querySelector(`[name=i${it.id}]:checked`)?.value;
        if (v === undefined || v === '') { vacias++; continue; }
        respuestas[it.id] = it.tipo === 'opcion' ? Number(v) : it.tipo === 'vf' ? v === 'true' : v;
      }
      const err = f.querySelector('.error');
      if (vacias && !f.dataset.avisado) { err.textContent = `Te falta${vacias > 1 ? 'n' : ''} ${vacias} pregunta${vacias > 1 ? 's' : ''}. Si querés enviar igual, tocá "Enviar y corregir" de nuevo.`; err.hidden = false; f.dataset.avisado = '1'; return; }
      const b = f.querySelector('button[type=submit]'); b.disabled = true; b.textContent = 'Corrigiendo…';
      const r = await rendirPractica(a.id, respuestas);
      if (r.error) { err.textContent = r.error; err.hidden = false; b.disabled = false; b.textContent = 'Enviar y corregir'; return; }
      div.innerHTML = `
        <div class="tarea-cab"><h2>${h(a.titulo)}</h2></div>
        <p class="guardada">✓ Nota guardada. Ya le llegó al profe.</p>
        <div class="marcador grande"><span>Tu nota</span><b>${h(num(r.data.nota))}</b><small>${h(num(r.data.puntaje))} de ${h(num(r.data.puntaje_max))} puntos</small></div>
        ${correccion(r.data, r.data.detalle.map((d) => ({ ...d, valor: respuestas[d.item_id] })))}
        <button class="btn sec" id="listo">Cerrar la corrección</button>`;
      div.querySelector('#listo').onclick = recargar;
      div.scrollIntoView({ behavior: 'smooth' });
    });
  };

  const correccion = (r, detalle) => `<ol class="correccion">${a.items.map((it) => {
    const d = detalle.find((x) => x.item_id === it.id) ?? {};
    return `<li class="${d.correcta ? 'bien' : 'mal'}">
      <b>${d.correcta ? '✓' : '✗'} ${h(it.enunciado)}</b>
      <span>Tu respuesta: ${h(textoRespuesta(it, d.valor))}</span>
      ${!d.correcta && d.respuesta_correcta !== null && d.respuesta_correcta !== undefined ? `<span>Respuesta correcta: <b>${h(textoRespuesta(it, d.respuesta_correcta))}</b></span>` : ''}
      ${d.explicacion ? `<em>${h(d.explicacion)}</em>` : ''}</li>`;
  }).join('')}</ol>`;

  resumen();
  return div;
}

// ---------------- Docente ----------------
export async function bloquePracticaDocente(a, alumnos, fotos) {
  const div = document.createElement('div');
  div.className = 'tarea practica';
  const claves = await clavesDePractica(a.items.map((i) => i.id));
  const porAlumno = {};
  for (const i of a.intentos ?? []) (porAlumno[i.alumno_id] ??= []).push(i);
  const activos = alumnos.filter((x) => x.activo);
  const hicieron = activos.filter((x) => porAlumno[x.id]?.length).length;
  div.innerHTML = `
    <div class="tarea-cab"><h2>${h(a.titulo)}</h2><span class="chip ${a.cuenta_nota ? 'alerta' : 'info'}">${a.cuenta_nota ? 'Lleva nota' : 'Repaso'}</span></div>
    <p class="vence">${hicieron}/${activos.length} la hicieron · ${a.intentos_max == null ? 'intentos ilimitados' : `máx. ${a.intentos_max} intentos`}${a.cuenta_nota ? ' · vale el mejor' : ''}</p>
    <details class="previa"><summary>Ver preguntas y respuestas correctas</summary>
      <ol class="correccion">${a.items.map((it) => { const k = claves[it.id]; return `<li class="bien"><b>${h(it.enunciado)}</b>
        ${it.tipo === 'opcion' ? `<span>${it.opciones.map((o, n) => (k && k.correcta === n ? `<b>✓ ${h(o)}</b>` : h(o))).join(' · ')}</span>` : ''}
        ${it.tipo === 'vf' ? `<span>Correcta: <b>${k ? VF[k.correcta] : '—'}</b></span>` : ''}
        ${it.tipo === 'corta' ? `<span>Se aceptan: <b>${k ? k.correcta.map(h).join(' / ') : '—'}</b></span>` : ''}
        ${k?.explicacion ? `<em>${h(k.explicacion)}</em>` : ''}</li>`; }).join('')}</ol>
    </details>
    <ul class="entregas">${activos.map((al) => {
      const ints = porAlumno[al.id] ?? []; const mejor = ints.length ? Math.max(...ints.map((i) => Number(i.nota))) : null;
      return `<li><div class="fila-entrega" role="group">${avatar(fotos[al.foto_ruta], al.nombre, al.apellido)}
        <span class="crece"><strong>${h(al.apellido)}, ${h(al.nombre)}</strong>${ints.length ? `<small class="gris">${ints.length} intento${ints.length > 1 ? 's' : ''}</small>` : ''}</span>
        <span class="chip ${mejor === null ? 'neutro' : mejor >= 7 ? 'ok' : 'alerta'}">${mejor === null ? 'Sin hacer' : num(mejor)}</span></div></li>`;
    }).join('')}</ul>`;
  return div;
}
