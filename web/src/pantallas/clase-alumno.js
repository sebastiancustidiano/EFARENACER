import { claseCompleta, urlsFirmadas, abrirEntrega, subirFoto, quitarFoto, entregarTarea } from '../sesion.js';
import { h, md, fechaCorta, fechaHora, estadoTarea, num, esHtml, verHtml, verFoto, descargarArchivo, nombreArchivo, botonesMaterial, attrMaterial, rutasArchivos, verVideo } from '../util.js';
import { bloquePracticaAlumno } from './practica.js';
import { panelConsultas } from './consultas.js';

export async function pantallaClaseAlumno(raiz, claseId, alVolver) {
  raiz.innerHTML = '<section class="tarjeta"><p class="espera">Abriendo la clase…</p></section>';
  const cargando = raiz.firstElementChild;
  const r = await claseCompleta(claseId);
  if (!cargando.isConnected) return;
  if (r.error) { raiz.innerHTML = `<section class="tarjeta"><p class="error">${h(r.error)}</p><button class="btn sec" id="volver">Volver</button></section>`; raiz.querySelector('#volver').onclick = alVolver; return; }
  const c = r.clase;
  const fotos = c.actividades.flatMap((a) => a.entregas?.[0]?.entrega_fotos ?? []).map((f) => f.ruta);
  const [urlMat, urlFot] = await Promise.all([urlsFirmadas('material', rutasArchivos(c.recursos)), urlsFirmadas('carpetas', fotos)]);
  if (!cargando.isConnected) return; // se navegó a otra pantalla mientras cargaba

  raiz.innerHTML = `
    <section class="tarjeta clase">
      <p class="volanta">Clase ${h(c.numero)}${c.fecha ? ' · ' + h(fechaCorta(c.fecha)) : ''}${c.tema ? ' · ' + h(c.tema) : ''}</p>
      <h1>${h(c.titulo)}</h1>
      <div class="clase-cols">
      ${c.objetivos || c.recursos.length ? '<div class="clase-lado">' : ''}
      ${c.objetivos ? `<div class="objetivos"><b>Para qué es esta clase</b>${md(c.objetivos)}</div>` : ''}
      ${c.recursos.length ? `<h2>Material</h2><ul class="material botones-mat">${botonesMaterial(c.recursos).map(({ recurso: x, clase, icono, nombre }) => `
        <li><a class="mat-${clase}" ${attrMaterial(x, urlMat)}>
          <span class="icono" aria-hidden="true">${icono}</span><strong>${h(nombre)}</strong></a></li>`).join('')}</ul>` : ''}
      ${c.objetivos || c.recursos.length ? '</div>' : ''}
      <div class="clase-cuerpo">
      ${c.contenido ? `<div class="lectura">${md(c.contenido)}</div>` : ''}
      <div id="actividades"></div>
      <details class="duda"><summary>¿Tenés una duda con esta clase? Consultale al profe</summary><div id="consulta-clase"></div></details>
      <button class="btn sec" id="volver">Volver a mis clases</button>
      </div></div>
    </section>`;
  raiz.querySelector('#volver').onclick = alVolver;
  raiz.querySelectorAll('[data-archivo]').forEach((a) => a.addEventListener('click', (ev) => {
    ev.preventDefault();
    const rec = c.recursos.find((x) => x.ruta === a.dataset.archivo);
    descargarArchivo(urlMat[a.dataset.archivo], nombreArchivo(rec?.titulo, rec?.ruta), a);
  }));
  raiz.querySelectorAll('[data-video]').forEach((a) => a.addEventListener('click', (ev) => {
    if (!a.dataset.video) return; // link raro: que lo abra YouTube
    ev.preventDefault();
    verVideo(a.dataset.video, c.recursos.find((x) => x.ruta === a.getAttribute('href'))?.titulo ?? 'Video');
  }));
  raiz.querySelectorAll('[data-html]').forEach((a) => a.addEventListener('click', (ev) => {
    ev.preventDefault();
    verHtml(urlMat[a.dataset.html], c.recursos.find((x) => x.ruta === a.dataset.html)?.titulo ?? 'Presentación');
  }));
  raiz.querySelector('.duda').addEventListener('toggle', (ev) => {
    const caja = raiz.querySelector('#consulta-clase');
    if (ev.target.open && !caja.childElementCount) panelConsultas(caja, { rol: 'alumno', clase: c });
  });
  const cont = raiz.querySelector('#actividades');
  const recargar = () => cont.isConnected && pantallaClaseAlumno(raiz, claseId, alVolver); // si ya se fue, no lo trae de vuelta
  c.actividades.forEach((a) => cont.appendChild(a.tipo === 'practica' ? bloquePracticaAlumno(a, recargar) : bloqueTarea(a, urlFot, recargar)));
}

function bloqueTarea(a, urlFot, recargar) {
  const ent = a.entregas?.[0];
  const [txt, color] = estadoTarea(ent, a.vence_en);
  const editable = !ent || ['borrador', 'rehacer'].includes(ent.estado);
  const fotos = ent?.entrega_fotos ?? [];
  const devs = [...(ent?.devoluciones ?? [])].sort((x, y) => new Date(y.fecha) - new Date(x.fecha));
  const div = document.createElement('div');
  div.className = 'tarea';
  div.innerHTML = `
    <div class="tarea-cab"><h2>${h(a.titulo)}</h2><span class="chip ${color}">${h(txt)}</span></div>
    ${a.vence_en ? `<p class="vence">Entregar hasta el ${h(fechaHora(a.vence_en))}</p>` : ''}
    <div class="consigna">${md(a.consigna)}</div>
    ${a.cuenta_nota ? '<p class="nota">Este trabajo <b>lleva nota</b>: suma a tu nota de Trabajo del cuatrimestre.</p>' : ''}
    ${devs.length ? `<div class="devolucion ${devs[0].resultado}"><b>${devs[0].resultado === 'visada' ? 'El profe visó tu carpeta' : 'El profe te pide que lo rehagas'}</b>
      ${devs[0].resultado === 'visada' && devs[0].nota != null ? `<p class="nota-trabajo">Nota: <b>${num(devs[0].nota)}</b></p>` : ''}
      ${devs[0].comentario ? `<p>${h(devs[0].comentario)}</p>` : ''}<small>${h(fechaHora(devs[0].fecha))}</small></div>` : ''}
    ${editable ? '<p class="paso">1) Resolvé la tarea <b>en tu carpeta</b>. 2) Sacale foto a las hojas (hasta ' + a.fotos_max + '). 3) Tocá <b>Entregar</b>.</p>' : ''}
    <div class="fotos">${fotos.map((f) => `
      <figure><a href="${h(urlFot[f.ruta] ?? '#')}" target="_blank" rel="noopener" data-ver-foto><img src="${h(urlFot[f.ruta] ?? '')}" alt="Foto de la carpeta" loading="lazy"></a>
      ${editable ? `<button class="quitar" data-foto="${f.id}" aria-label="Quitar foto">✕</button>` : ''}</figure>`).join('')}</div>
    ${editable && fotos.length < a.fotos_max ? `
      <label class="btn sec subir">📷 Sacar o elegir foto (${fotos.length}/${a.fotos_max})
        <input type="file" accept="image/*" capture="environment" hidden></label>` : ''}
    ${editable ? `
      <label for="com-${a.id}">Comentario para el profe (opcional)</label>
      <textarea id="com-${a.id}" rows="2" maxlength="500">${h(ent?.comentario_alumno ?? '')}</textarea>
      <p class="error" hidden></p>
      <button class="btn entregar" ${fotos.length ? '' : 'disabled'}>Entregar</button>
      ${fotos.length ? '' : '<p class="nota">Para entregar tenés que subir al menos una foto.</p>'}`
      : `<p class="nota">Entregada el ${h(fechaHora(ent.entregada_en))}${ent.fuera_de_termino ? ' · <b>fuera de término</b>' : ''}.</p>`}`;

  const err = div.querySelector('.error');
  const mostrarError = (m) => { if (err) { err.textContent = m; err.hidden = false; } };
  const archivo = div.querySelector('input[type=file]');
  archivo?.addEventListener('change', async () => {
    const f = archivo.files[0]; if (!f) return;
    const etiqueta = div.querySelector('.subir'); etiqueta.classList.add('ocupado'); etiqueta.firstChild.textContent = 'Subiendo foto… ';
    const e = ent?.id ?? (await abrirEntrega(a.id)).data;
    if (!e) { mostrarError('No se pudo abrir la entrega.'); return; }
    const r = await subirFoto(e, f);
    if (r.error) { mostrarError(r.error); etiqueta.classList.remove('ocupado'); etiqueta.firstChild.textContent = `📷 Sacar o elegir foto (${fotos.length}/${a.fotos_max}) `; return; }
    recargar();
  });
  div.querySelectorAll('[data-ver-foto]').forEach((a) => a.addEventListener('click', (ev) => { ev.preventDefault(); if (a.getAttribute('href') !== '#') verFoto(a.href); }));
  div.querySelectorAll('[data-foto]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    const r = await quitarFoto(Number(b.dataset.foto));
    if (r.error) { mostrarError(r.error); b.disabled = false; return; }
    recargar();
  }));
  div.querySelector('.entregar')?.addEventListener('click', async (ev) => {
    const b = ev.currentTarget; b.disabled = true; b.textContent = 'Entregando…';
    const r = await entregarTarea(ent.id, div.querySelector('textarea').value);
    if (r.error) { mostrarError(r.error); b.disabled = false; b.textContent = 'Entregar'; return; }
    recargar();
  });
  return div;
}
