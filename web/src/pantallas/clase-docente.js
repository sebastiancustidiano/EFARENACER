import { encuentros, programarClase, fijarVencimiento, fijarFechaClase, claseCompleta, urlsFirmadas, publicarClase, subirMaterial, agregarVideo, quitarMaterial, entregasDeActividad, devolverEntrega, alumnosDelCurso, eliminarClase } from '../sesion.js';
import { h, md, fechaCorta, fechaHora, estadoTarea, avatar, num, leerNum, esHtml, verHtml, verFoto, descargarArchivo, nombreArchivo, botonesMaterial, attrMaterial, rutasArchivos, verVideo } from '../util.js';
import { bloquePracticaDocente } from './practica.js';

const TIPOS = { apunte: 'Apunte (alumnos)', guia_docente: 'Guía docente (solo vos)', presentacion: 'Presentación (alumnos)', video: 'Video de YouTube (alumnos)', otro: 'Otro material (alumnos)' };

export async function pantallaClaseDocente(raiz, { claseId, curso }, alVolver) {
  let seccion;
  const recargar = () => seccion.isConnected && pantallaClaseDocente(raiz, { claseId, curso }, alVolver); // si ya se fue, no lo trae de vuelta
  raiz.innerHTML = '<section class="tarjeta"><p class="espera">Abriendo la clase…</p></section>';
  const cargando = raiz.firstElementChild;
  const [r, enc] = await Promise.all([claseCompleta(claseId), encuentros()]);
  if (!cargando.isConnected) return;
  if (r.error) { raiz.innerHTML = `<section class="tarjeta"><p class="error">${h(r.error)}</p></section>`; return; }
  const c = r.clase;
  const urlMat = await urlsFirmadas('material', rutasArchivos(c.recursos));
  if (!cargando.isConnected) return; // se navegó a otra pantalla mientras cargaba
  const hoy = new Date().toISOString().slice(0, 10);
  const futuros = enc.lista.filter((e) => e.fecha >= hoy);
  // Próximo encuentro después de esta clase: ahí vence la tarea de la estadía.
  const proxEnc = enc.lista.find((e) => e.fecha > (c.fecha ?? hoy) && e.fecha >= hoy);
  const abierta = c.estado === 'publicada' || (c.estado === 'programada' && new Date(c.desbloquear_el) <= new Date());

  raiz.innerHTML = `
    <section class="tarjeta clase">
      <p class="volanta">${h(curso.nombre)} · Clase ${h(c.numero)}${c.fecha ? ' · ' + h(fechaCorta(c.fecha)) : ''}</p>
      <h1>${h(c.titulo)}</h1>
      <div class="estado-clase ${abierta ? 'pub' : c.estado === 'programada' ? 'prog' : ''}">
        <span>${c.estado === 'publicada' ? '✓ Publicada: los alumnos la ven'
          : abierta ? `✓ Abierta: se abrió sola el ${h(fechaLarga(c.desbloquear_el))}`
          : c.estado === 'programada' ? `⏰ Programada: se abre sola el <b>${h(fechaLarga(c.desbloquear_el))}</b> a las 6:00`
          : 'Borrador: los alumnos todavía no la ven'}</span>
        <span class="botones-estado">
          ${c.estado !== 'publicada' && !abierta ? '<button class="btn-chico" id="publicar">Publicar ahora</button>' : ''}
          ${c.estado !== 'borrador' ? '<button class="btn-chico" id="borrador">Volver a borrador</button>' : ''}
        </span>
      </div>
      ${c.estado === 'borrador' ? (futuros.length ? `
        <form class="programar en-linea" id="programar">
          <label class="crece">⏰ Que se abra sola el día del encuentro
            <select name="fecha">${futuros.map((e) => `<option value="${e.fecha}">${h(fechaLarga(e.fecha))}${e.es_examen ? ' · 📝 examen' : ''}</option>`).join('')}</select></label>
          <button class="btn-chico">Programar</button>
        </form>` : '<p class="nota">Para programar la clase, cargá las fechas de los encuentros en el calendario (pantalla de inicio).</p>') : ''}
      ${c.estado === 'programada' && !abierta && futuros.length ? `
        <form class="programar en-linea" id="programar">
          <label class="crece">⏰ Pasarla a otro encuentro
            <select name="fecha">${futuros.map((e) => `<option value="${e.fecha}" ${e.fecha === c.fecha ? 'selected' : ''}>${h(fechaLarga(e.fecha))}${e.es_examen ? ' · 📝 examen' : ''}</option>`).join('')}</select></label>
          <button class="btn-chico">Cambiar</button>
        </form>` : ''}
      ${c.estado !== 'programada' || abierta ? `
        <form class="fecha-clase" id="fecha-clase">
          <label for="fecha-clase-input">📅 Fecha de la clase</label>
          <div class="fecha-fila">
            <input type="date" id="fecha-clase-input" name="fecha" value="${h(c.fecha ?? '')}">
            <button class="btn-fecha" hidden>Guardar fecha</button>
          </div>
        </form>` : ''}
      <details class="previa"><summary>Ver el contenido de la clase</summary>
        ${c.objetivos ? `<div class="objetivos"><b>Para qué es esta clase</b>${md(c.objetivos)}</div>` : ''}
        <div class="lectura">${md(c.contenido) || '<p class="nota">Sin texto.</p>'}</div>
      </details>
      <h2>Material</h2>
      <ul class="material botones-mat">${botonesMaterial(c.recursos).map(({ recurso: x, clase, icono, nombre }) => `
        <li><a class="mat-${clase}" ${attrMaterial(x, urlMat)}>
          <span class="icono" aria-hidden="true">${icono}</span><strong>${h(nombre)}</strong>${x.tipo === 'guia_docente' ? '<small class="solo-vos">solo vos</small>' : ''}</a>
          <button class="quitar-mat" data-recurso="${x.id}" aria-label="Quitar ${h(nombre)}" title="Quitar">✕</button></li>`).join('') || '<li class="nota">Sin material todavía.</li>'}</ul>
      <div class="subir-material">
        <select id="tipo">${Object.entries(TIPOS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
        <label class="btn sec" id="subir-archivo">Subir archivo (PDF, imagen o HTML)<input type="file" id="archivo" accept=".pdf,.html,image/*" hidden></label>
        <form id="form-video" class="form-video" hidden>
          <input type="url" id="url-video" placeholder="Pegá el link del video de YouTube" inputmode="url" autocomplete="off">
          <input type="text" id="titulo-video" placeholder="Título (opcional), por ejemplo: Introducción a la clase 1" maxlength="80">
          <button class="btn" type="submit">Agregar video</button>
          <p class="nota">Subilo a YouTube como «No listado»: lo ven solo quienes tienen el link.</p>
        </form>
      </div>
      <p class="error" id="err" hidden></p>
      <div id="actividades"></div>
      <button class="btn sec" id="volver">Volver a las clases</button>
      <div class="zona-borrar">
        <button class="btn-chico peligro" id="eliminar-clase">Eliminar esta clase</button>
        <p class="nota">Borra la clase con su texto, material, prácticas y tareas, para volver a cargarla. Si hay alumnos que ya entregaron o rindieron, solo se puede en modo prueba (y se borra también lo que hicieron).</p>
      </div>
    </section>`;

  seccion = raiz.firstElementChild;
  const err = raiz.querySelector('#err');
  const mostrarError = (m) => { err.textContent = m; err.hidden = false; };
  raiz.querySelector('#volver').onclick = alVolver;
  const bEli = raiz.querySelector('#eliminar-clase');
  bEli.addEventListener('click', async () => {
    if (!bEli.dataset.seguro) {
      bEli.dataset.seguro = '1'; bEli.textContent = `¿Seguro? Se borra la clase ${c.numero} completa. Tocá otra vez`;
      setTimeout(() => { if (bEli.isConnected && !bEli.disabled) { delete bEli.dataset.seguro; bEli.textContent = 'Eliminar esta clase'; } }, 6000);
      return;
    }
    bEli.disabled = true; bEli.textContent = 'Eliminando…';
    const x = await eliminarClase(c.id);
    if (x.error) { bEli.disabled = false; delete bEli.dataset.seguro; bEli.textContent = 'Eliminar esta clase'; return mostrarError(x.error); }
    alVolver();
  });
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
  const cambiar = async (fn) => { const x = await fn(); x.error ? mostrarError(x.error) : recargar(); };
  raiz.querySelector('#publicar')?.addEventListener('click', () => cambiar(() => publicarClase(c.id, true)));
  raiz.querySelector('#borrador')?.addEventListener('click', () => cambiar(() => publicarClase(c.id, false)));
  raiz.querySelector('#programar')?.addEventListener('submit', (ev) => { ev.preventDefault(); cambiar(() => programarClase(c.id, ev.target.fecha.value)); });
  const fIn = raiz.querySelector('#fecha-clase-input');
  fIn?.addEventListener('input', () => { raiz.querySelector('.btn-fecha').hidden = fIn.value === (c.fecha ?? ''); });
  raiz.querySelector('#fecha-clase')?.addEventListener('submit', (ev) => { ev.preventDefault(); cambiar(() => fijarFechaClase(c.id, ev.target.fecha.value)); });
  const selTipo = raiz.querySelector('#tipo');
  selTipo.addEventListener('change', () => {
    const v = selTipo.value === 'video';
    raiz.querySelector('#subir-archivo').hidden = v; raiz.querySelector('#form-video').hidden = !v;
  });
  raiz.querySelector('#form-video').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const b = ev.target.querySelector('button'); b.disabled = true; b.textContent = 'Agregando…';
    const x = await agregarVideo(c, raiz.querySelector('#url-video').value, raiz.querySelector('#titulo-video').value);
    if (x.error) { b.disabled = false; b.textContent = 'Agregar video'; return mostrarError(x.error); }
    recargar();
  });
  raiz.querySelector('#archivo').onchange = async (ev) => {
    const f = ev.target.files[0]; if (!f) return;
    ev.target.closest('label').firstChild.textContent = 'Subiendo… ';
    const x = await subirMaterial(c, f, raiz.querySelector('#tipo').value);
    x.error ? mostrarError(x.error) : recargar();
  };
  raiz.querySelectorAll('[data-recurso]').forEach((b) => b.addEventListener('click', async () => {
    if (!b.dataset.seguro) { b.dataset.seguro = '1'; b.textContent = '¿Sí?'; b.title = 'Tocá otra vez para quitar'; setTimeout(() => { if (b.isConnected) { delete b.dataset.seguro; b.textContent = '✕'; } }, 5000); return; }
    const x = await quitarMaterial(c.recursos.find((y) => y.id === Number(b.dataset.recurso)));
    x.error ? mostrarError(x.error) : recargar();
  }));

  const cont = raiz.querySelector('#actividades');
  const { lista: alumnos = [] } = await alumnosDelCurso(curso.id);
  const fotos = await urlsFirmadas('perfiles', alumnos.map((a) => a.foto_ruta).filter(Boolean));
  for (const a of c.actividades) {
    if (a.tipo === 'practica') {
      const b = await bloquePracticaDocente(a, alumnos, fotos);
      if (!cont.isConnected) return;
      cont.appendChild(b);
      continue;
    }
    const { entregas = [] } = await entregasDeActividad(a.id);
    if (!cont.isConnected) return; // el docente ya se fue a otra pantalla
    const porLegajo = Object.fromEntries(entregas.map((e) => [e.alumnos?.legajo, e]));
    const entregadas = entregas.filter((e) => e.estado !== 'borrador').length;
    const bloque = document.createElement('div');
    bloque.className = 'tarea';
    bloque.innerHTML = `
      <div class="tarea-cab"><h2>${h(a.titulo)}</h2><span class="chip info">${entregadas}/${alumnos.filter((x) => x.activo).length} entregadas</span></div>
      ${a.cuenta_nota ? '<p class="nota">Lleva nota: al visar ponés una nota de 1 a 10 que suma a Trabajo.</p>' : ''}
      ${a.vence_en ? `<p class="vence">Vence el ${h(fechaHora(a.vence_en))}</p>` : '<p class="vence">Sin fecha de vencimiento</p>'}
      <div class="vence-botones">
        ${proxEnc && a.vence_en?.slice(0, 10) !== proxEnc.fecha ? `<button class="btn-chico" data-vence="${proxEnc.fecha}">Que venza el próximo encuentro (${h(fechaCorta(proxEnc.fecha))})</button>` : ''}
        ${a.vence_en ? '<button class="btn-chico" data-vence="">Sin vencimiento</button>' : ''}
      </div>
      <details class="previa"><summary>Ver consigna</summary><div class="consigna">${md(a.consigna)}</div></details>
      <ul class="entregas">${alumnos.filter((x) => x.activo).map((al) => {
        const e = porLegajo[al.legajo]; const [txt, color] = estadoTarea(e, a.vence_en);
        return `<li><button class="fila-entrega" data-legajo="${h(al.legajo)}" ${e && e.estado !== 'borrador' ? '' : 'disabled'}>
          ${avatar(fotos[al.foto_ruta], al.nombre, al.apellido)}
          <span class="crece"><strong>${h(al.apellido)}, ${h(al.nombre)}</strong>${e?.fuera_de_termino ? '<small>fuera de término</small>' : ''}</span>
          <span class="chip ${color}">${h(txt)}</span></button><div class="detalle" hidden></div></li>`;
      }).join('') || '<li class="nota">No hay alumnos en este curso.</li>'}</ul>`;
    cont.appendChild(bloque);
    bloque.querySelectorAll('[data-vence]').forEach((b) => b.addEventListener('click', () =>
      cambiar(() => fijarVencimiento(a.id, b.dataset.vence ? `${b.dataset.vence}T06:00:00-03:00` : null))));
    bloque.querySelectorAll('.fila-entrega').forEach((b) => b.addEventListener('click', () => abrirDetalle(b, porLegajo[b.dataset.legajo], recargar, a)));
  }
}

async function abrirDetalle(boton, e, recargar, a) {
  const det = boton.nextElementSibling;
  if (!det.hidden) { det.hidden = true; return; }
  det.hidden = false; det.innerHTML = '<p class="espera">Cargando fotos…</p>';
  const urls = await urlsFirmadas('carpetas', e.entrega_fotos.map((f) => f.ruta));
  const devs = [...e.devoluciones].sort((x, y) => new Date(y.fecha) - new Date(x.fecha));
  det.innerHTML = `
    <p class="nota">Entregada el ${h(fechaHora(e.entregada_en))}${e.fuera_de_termino ? ' · <b>fuera de término</b>' : ''}</p>
    <div class="fotos grandes">${e.entrega_fotos.map((f) => `<a href="${h(urls[f.ruta] ?? '#')}" target="_blank" rel="noopener" data-ver-foto><img src="${h(urls[f.ruta] ?? '')}" alt="Foto de la carpeta"></a>`).join('')}</div>
    ${e.comentario_alumno ? `<p class="cita">“${h(e.comentario_alumno)}”</p>` : ''}
    ${devs.map((d) => `<p class="historial">${d.resultado === 'visada' ? '✓ Visada' : '↺ Pediste rehacer'}${d.nota != null ? ` · nota <b>${num(d.nota)}</b>` : ''} · ${h(fechaHora(d.fecha))}${d.comentario ? ` · ${h(d.comentario)}` : ''}</p>`).join('')}
    ${e.estado === 'entregada' ? `
      ${a.cuenta_nota ? '<label>Nota (1 a 10) <small>· obligatoria para visar</small></label><input class="nota-visar" inputmode="decimal" placeholder="Ej.: 8">' : ''}
      <label>Comentario para el alumno (opcional)</label>
      <textarea rows="2" maxlength="1000"></textarea>
      <p class="error" hidden></p>
      <div class="botones-dos"><button class="btn" data-res="visada">Visar ✓</button><button class="btn sec" data-res="rehacer">Pedir que rehaga</button></div>` : ''}`;
  det.querySelectorAll('[data-ver-foto]').forEach((a) => a.addEventListener('click', (ev) => { ev.preventDefault(); if (a.getAttribute('href') !== '#') verFoto(a.href); }));
  det.querySelectorAll('[data-res]').forEach((b) => b.addEventListener('click', async () => {
    const er = det.querySelector('.error');
    let nota = null;
    if (a.cuenta_nota && b.dataset.res === 'visada') {
      nota = leerNum(det.querySelector('.nota-visar').value);
      if (nota === null || Number.isNaN(nota) || nota < 1 || nota > 10) { er.textContent = 'Poné una nota de 1 a 10 para visar.'; er.hidden = false; return; }
    }
    det.querySelectorAll('[data-res]').forEach((x) => (x.disabled = true));
    const r = await devolverEntrega(e.id, b.dataset.res, det.querySelector('textarea').value, nota);
    if (r.error) { er.textContent = r.error; er.hidden = false; det.querySelectorAll('[data-res]').forEach((x) => (x.disabled = false)); return; }
    recargar();
  }));
}

const fechaLarga = (f) => new Date(f.length === 10 ? `${f}T12:00:00` : f).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
