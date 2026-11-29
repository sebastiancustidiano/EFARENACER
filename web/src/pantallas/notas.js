import {
  periodosDelDictado, planillaPeriodo, planillaAnual, trabajosDelPeriodo, estaPublicado, guardarNotaPeriodo,
  crearTrabajo, renombrarTrabajo, eliminarTrabajo, guardarNotaTrabajo, guardarExamenFinal, publicarNotas, urlsFirmadas,
} from '../sesion.js';
import { h, num, leerNum, avatar, descargarCSV } from '../util.js';

// Pestaña "Notas" del docente. vista: id de cuatrimestre o 'anual'.
export async function pantallaNotas(caja, { dictadoId, curso, materia }, vista = null) {
  caja.innerHTML = '<p class="espera">Cargando notas…</p>';
  const periodos = await periodosDelDictado(dictadoId);
  if (!periodos.length) { caja.innerHTML = '<div class="vacio"><p>Este curso no tiene cuatrimestres cargados.</p></div>'; return; }
  vista ??= periodos[0].id;
  const recargar = (v = vista) => pantallaNotas(caja, { dictadoId, curso, materia }, v);
  const selector = `<div class="pestanias chicas">${periodos.map((p) => `<button data-vista="${p.id}" aria-selected="${vista === p.id}">${h(p.nombre)}</button>`).join('')}
    <button data-vista="anual" aria-selected="${vista === 'anual'}">Anual</button></div>`;

  if (vista === 'anual') return vistaAnual(caja, { dictadoId, curso, materia, periodos, selector, recargar });

  const periodo = periodos.find((p) => p.id === vista);
  const [pl, tr, publicado] = await Promise.all([planillaPeriodo(dictadoId, vista), trabajosDelPeriodo(dictadoId, vista), estaPublicado(dictadoId, vista)]);
  if (!caja.isConnected) return;
  if (pl.error) { caja.innerHTML = selector + `<p class="error">${h(pl.error)}</p>`; return; }
  const fotos = await urlsFirmadas('perfiles', pl.filas.map((f) => f.foto_ruta).filter(Boolean));
  const manuales = new Set(tr.trabajos.map((t) => t.titulo));
  const noLlegan = pl.filas.filter((f) => f.promedio !== null && f.promedio < 7);
  const sinCompletar = pl.filas.filter((f) => f.nota === null).length;

  caja.innerHTML = `
    ${selector}
    <div class="estado-clase ${publicado ? 'pub' : ''}">
      <span>${publicado ? '✓ Publicado: los alumnos ven estas notas' : 'Sin publicar: los alumnos todavía no ven estas notas'}</span>
      <button class="btn-chico" id="publicar">${publicado ? 'Ocultar' : 'Publicar'}</button>
    </div>
    <p class="nota">Nota del cuatrimestre = promedio de <b>Carpeta</b> (estrellas de completitud + estrellas de prolijidad, de 1 a 5 cada una), <b>Examen</b> y <b>Trabajo</b> (promedio de trabajos y prácticas que cuentan). El promedio redondea desde ,50.</p>
    ${noLlegan.length ? `<div class="aviso"><b>No llegan a 7 (${noLlegan.length}):</b> ${noLlegan.map((f) => `${h(f.apellido)}, ${h(f.nombre)} (${f.promedio})`).join(' · ')}</div>` : ''}
    ${sinCompletar ? `<p class="nota">${sinCompletar} alumno${sinCompletar > 1 ? 's' : ''} con notas incompletas.</p>` : ''}
    <div class="trabajos-bar">
      <strong>Trabajos del cuatrimestre</strong>
      ${tr.trabajos.length ? `<ul class="lista-trabajos">${tr.trabajos.map((t) => `
        <li data-trabajo="${t.id}">
          <span class="crece titulo-trabajo">${h(t.titulo)}</span>
          <button type="button" class="btn-chico" data-accion="renombrar">Renombrar</button>
          <button type="button" class="btn-chico" data-accion="eliminar">Eliminar</button>
        </li>`).join('')}</ul>` : '<span class="gris">Ninguno cargado.</span>'}
      <form id="nuevo-trabajo" class="en-linea"><input name="titulo" maxlength="60" placeholder="Nuevo trabajo (ej.: TP de campo)"><button class="btn-chico">Agregar</button></form>
    </div>
    <p class="error" id="err" hidden></p>
    <ul class="planilla">${pl.filas.map((f) => `
      <li><details>
        <summary>${avatar(fotos[f.foto_ruta], f.nombre, f.apellido)}
          <span class="crece"><strong>${h(f.apellido)}, ${h(f.nombre)}</strong><small class="gris">C ${num(f.carpeta, 0)} · E ${num(f.examen)} · T ${num(f.trabajo)}</small></span>
          <span class="chip ${f.promedio === null ? 'neutro' : f.promedio >= 7 ? 'ok' : 'alerta'}">${f.nota === null ? 'Incompleta' : `${num(f.nota)} → ${f.promedio}`}</span></summary>
        <form class="editor-nota" data-alumno="${f.alumno_id}">
          <div class="grilla-notas">
            <div class="carpeta-estrellas">
              ${estrellas('completitud', 'Completitud', f.carpeta_completitud, f.alumno_id)}
              <small class="gris">${f.tareas_total ? `Sugerida: ${'★'.repeat(f.completitud_sugerida)} (${f.tareas_visadas}/${f.tareas_total} tareas visadas)` : 'Sin tareas en el cuatrimestre'}</small>
              ${estrellas('prolijidad', 'Prolijidad', f.carpeta_prolijidad, f.alumno_id)}
              <p class="suma-carpeta">Carpeta: <b data-suma>${f.carpeta_completitud != null && f.carpeta_prolijidad != null ? Number(f.carpeta_completitud) + Number(f.carpeta_prolijidad) : '—'}</b> <small>(de 10)</small></p>
            </div>
            <label>Examen <small>(1–10)</small><input name="examen" inputmode="decimal" value="${h(f.examen ?? '')}"></label>
            ${tr.trabajos.map((t) => `<label>${h(t.titulo)} <small>(1–10)</small><input name="t${t.id}" inputmode="decimal" value="${h(tr.notas[`${t.id}-${f.alumno_id}`] ?? '')}"></label>`).join('')}
          </div>
          ${f.trabajos.filter((x) => x.tipo ? x.tipo !== 'trabajo' : !manuales.has(x.titulo)).map((x) => `<p class="nota">${x.tipo === 'tarea' ? 'Tarea' : 'Práctica'} «${h(x.titulo)}»: ${x.tipo === 'tarea' ? 'nota al visar' : 'mejor nota'} <b>${num(x.nota)}</b> (cuenta en Trabajo)</p>`).join('')}
          <label>Observación <small>(opcional)</small><input name="observacion" maxlength="500" value="${h(f.observacion ?? '')}"></label>
          <button class="btn">Guardar notas de ${h(f.nombre)}</button>
        </form>
      </details></li>`).join('') || '<li class="nota">No hay alumnos regulares en este curso.</li>'}</ul>
    <button class="btn sec" id="csv">Descargar planilla (Excel)</button>`;

  const err = caja.querySelector('#err');
  const mostrarError = (m) => { err.textContent = m; err.hidden = false; err.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
  activarEstrellas(caja);
  caja.querySelectorAll('[data-vista]').forEach((b) => b.addEventListener('click', () => recargar(b.dataset.vista === 'anual' ? 'anual' : Number(b.dataset.vista))));
  caja.querySelector('#publicar').onclick = async () => { const r = await publicarNotas(dictadoId, vista, !publicado); r.error ? mostrarError(r.error) : recargar(); };
  caja.querySelector('#nuevo-trabajo').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const t = ev.target.titulo.value.trim(); if (!t) return;
    const r = await crearTrabajo(dictadoId, vista, t); r.error ? mostrarError(r.error) : recargar();
  });
  caja.querySelectorAll('.lista-trabajos li').forEach((li) => {
    const id = Number(li.dataset.trabajo);
    const trabajo = tr.trabajos.find((x) => x.id === id);
    li.querySelector('[data-accion="renombrar"]').addEventListener('click', () => {
      li.innerHTML = `<form class="en-linea crece"><input name="titulo" maxlength="60" value="${h(trabajo.titulo)}" aria-label="Nuevo nombre">
        <button class="btn-chico">Guardar</button><button type="button" class="btn-chico" data-cancelar>Cancelar</button></form>`;
      const f = li.querySelector('form');
      f.titulo.focus(); f.titulo.select();
      li.querySelector('[data-cancelar]').onclick = () => recargar();
      f.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const nuevo = f.titulo.value.trim();
        if (!nuevo || nuevo === trabajo.titulo) return recargar();
        const r = await renombrarTrabajo(id, nuevo); r.error ? mostrarError(r.error) : recargar();
      });
    });
    const btnEliminar = li.querySelector('[data-accion="eliminar"]');
    btnEliminar.addEventListener('click', async () => {
      if (!btnEliminar.dataset.seguro) { // primer toque: pide confirmación
        btnEliminar.dataset.seguro = '1';
        btnEliminar.textContent = '¿Seguro? Tocá de nuevo';
        setTimeout(() => { if (btnEliminar.isConnected) { delete btnEliminar.dataset.seguro; btnEliminar.textContent = 'Eliminar'; } }, 5000);
        return;
      }
      btnEliminar.disabled = true;
      const r = await eliminarTrabajo(id); r.error ? (btnEliminar.disabled = false, mostrarError(r.error)) : recargar();
    });
  });
  caja.querySelectorAll('.editor-nota').forEach((form) => form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const alumno = Number(form.dataset.alumno);
    const f = pl.filas.find((x) => x.alumno_id === alumno);
    const comp = leerNum(form.completitud.value), prol = leerNum(form.prolijidad.value), ex = leerNum(form.examen.value);
    const rangos = [[comp, 1, 5, 'Completitud'], [prol, 1, 5, 'Prolijidad'], [ex, 1, 10, 'Examen']];
    for (const t of tr.trabajos) rangos.push([leerNum(form[`t${t.id}`].value), 1, 10, t.titulo]);
    const malo = rangos.find(([v, a, b]) => v !== null && (Number.isNaN(v) || v < a || v > b));
    if (malo) return mostrarError(`${malo[3]}: tiene que ser un número entre ${malo[1]} y ${malo[2]}.`);
    const b = form.querySelector('button'); b.disabled = true; b.textContent = 'Guardando…';
    const obs = form.observacion.value.trim();
    const cambioPeriodo = comp !== (f.carpeta_completitud === null ? null : Number(f.carpeta_completitud)) || prol !== (f.carpeta_prolijidad === null ? null : Number(f.carpeta_prolijidad))
      || ex !== (f.examen === null ? null : Number(f.examen)) || obs !== (f.observacion ?? '');
    if (cambioPeriodo) { const r = await guardarNotaPeriodo(dictadoId, vista, alumno, comp, prol, ex, obs); if (r.error) { b.disabled = false; return mostrarError(r.error); } }
    for (const t of tr.trabajos) {
      const v = leerNum(form[`t${t.id}`].value), antes = tr.notas[`${t.id}-${alumno}`];
      if (v !== (antes === undefined || antes === null ? null : Number(antes))) { const r = await guardarNotaTrabajo(t.id, alumno, v); if (r.error) { b.disabled = false; return mostrarError(r.error); } }
    }
    recargar();
  }));
  caja.querySelector('#csv').onclick = () => descargarCSV(`Planilla ${materia} ${curso.nombre} ${periodo.nombre}.csv`, [
    ['Legajo', 'Apellido', 'Nombre', 'Completitud', 'Prolijidad', 'Carpeta', 'Examen', ...tr.trabajos.map((t) => t.titulo), 'Trabajo', 'Nota', 'Promedio', 'Observación'],
    ...pl.filas.map((f) => [f.legajo, f.apellido, f.nombre, num(f.carpeta_completitud, 0), num(f.carpeta_prolijidad, 0), num(f.carpeta, 0), num(f.examen),
      ...tr.trabajos.map((t) => num(tr.notas[`${t.id}-${f.alumno_id}`])), num(f.trabajo), num(f.nota), f.promedio ?? '', f.observacion ?? ''].map((v) => (v === '—' ? '' : v))),
  ]);
}

async function vistaAnual(caja, { dictadoId, curso, materia, periodos, selector, recargar }) {
  const r = await planillaAnual(dictadoId);
  if (!caja.isConnected) return;
  if (r.error) { caja.innerHTML = selector + `<p class="error">${h(r.error)}</p>`; return; }
  const noLlegan = r.filas.filter((f) => f.llega === false);
  const fila = (f) => `
    <li class="fila-anual">
      <span class="crece"><strong>${h(f.apellido)}, ${h(f.nombre)}</strong>
        <small class="gris">${h(periodos[0]?.nombre ?? '1.º')}: ${f.prom1 ?? '—'} · ${h(periodos[1]?.nombre ?? '2.º')}: ${f.prom2 ?? '—'}</small></span>
      <span class="chip ${f.llega === null ? 'neutro' : f.llega ? 'ok' : 'alerta'}">${f.promedio_terminos === null ? 'Incompleto' : num(f.promedio_terminos)}</span>
      ${f.llega === false ? `<form class="finales en-linea" data-alumno="${f.alumno_id}">
        <label>Dic.<input name="diciembre" inputmode="decimal" value="${h(f.diciembre ?? '')}"></label>
        <label>Mar.<input name="marzo" inputmode="decimal" value="${h(f.marzo ?? '')}"></label>
        <button class="btn-chico">Guardar</button></form>` : ''}
    </li>`;
  caja.innerHTML = `
    ${selector}
    <p class="nota">Promedio Términos = promedio de los dos cuatrimestres (enteros). Aprueba con 7. La nota definitiva la decidís vos.</p>
    <h2>No llegan a 7 (${noLlegan.length})</h2>
    <ul class="planilla">${noLlegan.map(fila).join('') || '<li class="nota">Por ahora nadie: todos llegan o faltan notas.</li>'}</ul>
    <h2>Todo el curso</h2>
    <ul class="planilla">${r.filas.filter((f) => f.llega !== false).map(fila).join('')}</ul>
    <p class="error" id="err" hidden></p>
    <button class="btn sec" id="csv">Descargar resumen anual (Excel)</button>`;
  caja.querySelectorAll('[data-vista]').forEach((b) => b.addEventListener('click', () => recargar(b.dataset.vista === 'anual' ? 'anual' : Number(b.dataset.vista))));
  caja.querySelectorAll('.finales').forEach((form) => form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const alumno = Number(form.dataset.alumno); const f = r.filas.find((x) => x.alumno_id === alumno);
    for (const inst of ['diciembre', 'marzo']) {
      const v = leerNum(form[inst].value), antes = f[inst] === null ? null : Number(f[inst]);
      if (v !== null && (Number.isNaN(v) || v < 1 || v > 10)) { const e = caja.querySelector('#err'); e.textContent = 'Los exámenes van de 1 a 10.'; e.hidden = false; return; }
      if (v !== antes) { const x = await guardarExamenFinal(dictadoId, alumno, inst, v); if (x.error) { const e = caja.querySelector('#err'); e.textContent = x.error; e.hidden = false; return; } }
    }
    recargar('anual');
  }));
  caja.querySelector('#csv').onclick = () => descargarCSV(`Resumen anual ${materia} ${curso.nombre}.csv`, [
    ['Legajo', 'Apellido', 'Nombre', periodos[0]?.nombre ?? '1.º', periodos[1]?.nombre ?? '2.º', 'Promedio Términos', 'Llega a 7', 'Examen Diciembre', 'Examen Marzo'],
    ...r.filas.map((f) => [f.legajo, f.apellido, f.nombre, f.prom1 ?? '', f.prom2 ?? '', f.promedio_terminos === null ? '' : num(f.promedio_terminos),
      f.llega === null ? '' : f.llega ? 'Sí' : 'No', f.diciembre === null ? '' : num(f.diciembre), f.marzo === null ? '' : num(f.marzo)]),
  ]);
}

// Estrellas de 1 a 5 (radios accesibles). Tocar la estrella marcada la desmarca.
function estrellas(nombre, etiqueta, valor, alumno) {
  const v = valor == null ? 0 : Number(valor);
  return `<fieldset class="estrellas" data-nombre="${nombre}"><legend>${etiqueta}</legend>
    ${[1, 2, 3, 4, 5].map((n) => `<label class="${n <= v ? 'on' : ''}" title="${n} estrella${n > 1 ? 's' : ''}">
      <input type="radio" name="${nombre}" value="${n}" ${n === v ? 'checked' : ''} aria-label="${etiqueta}: ${n} de 5"><span aria-hidden="true">★</span></label>`).join('')}
  </fieldset>`;
}
function activarEstrellas(caja) {
  caja.querySelectorAll('.editor-nota').forEach((form) => {
    const pintar = () => {
      for (const fs of form.querySelectorAll('.estrellas')) {
        const v = Number(form[fs.dataset.nombre].value || 0);
        fs.querySelectorAll('label').forEach((l, i) => l.classList.toggle('on', i < v));
      }
      const c = Number(form.completitud.value || 0), p = Number(form.prolijidad.value || 0);
      form.querySelector('[data-suma]').textContent = c && p ? String(c + p) : '—';
    };
    form.querySelectorAll('.estrellas input').forEach((r) => {
      r.closest('label').addEventListener('pointerdown', () => { r.dataset.estaba = r.checked ? '1' : ''; });
      r.addEventListener('click', () => { if (r.dataset.estaba) { r.checked = false; r.dataset.estaba = ''; } pintar(); });
    });
  });
}
