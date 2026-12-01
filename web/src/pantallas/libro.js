import { libroDelDictado, guardarTemaLibro, borrarTemaLibro, clasesDelDictado, marcarFeriadoLibro, encuentros } from '../sesion.js';
import { h, fechaCorta } from '../util.js';

// Títulos de tema que ya están en el contenido de la clase (encabezados # ## ###): son los temas del apunte.
const temasDeClase = (c) => (c?.contenido ?? '').split(/\r?\n/)
  .map((l) => l.match(/^#{1,3}\s+(.+?)\s*$/)?.[1]).filter(Boolean).slice(0, 20);

const MODALIDADES = { 'teorico': 'Teórico', 'practico': 'Práctico', 'teorico-practico': 'Teórico-práctico', 'feriado': 'Feriado' };

// Libro de temas del docente: una fila por hora cátedra, agrupada por clase (semana).
export async function pantallaLibro(caja, { dictadoId, curso, materia }) {
  caja.innerHTML = '<p class="espera">Cargando libro de temas…</p>';
  const [lib, cl, enc] = await Promise.all([libroDelDictado(dictadoId), clasesDelDictado(dictadoId), encuentros()]);
  if (!caja.isConnected) return;
  if (lib.error) { caja.innerHTML = `<p class="error">${h(lib.error)}</p>`; return; }
  const clases = cl.clases ?? [];
  const nombreClase = (id) => { const c = clases.find((x) => x.id === id); return c ? `Clase ${c.numero}${c.titulo ? ' · ' + c.titulo : ''}` : 'Sin clase asignada'; };
  const filas = lib.lista;
  const feriados = new Set((enc.lista ?? []).filter((e) => e.es_feriado).map((e) => e.fecha));

  // Agrupa por clase (semana), manteniendo el orden de fecha descendente que llega de la base.
  const grupos = new Map();
  for (const t of filas) {
    const k = t.clase_id ?? 'sin';
    if (!grupos.has(k)) grupos.set(k, { clave: k, nombre: nombreClase(t.clase_id), temas: [] });
    grupos.get(k).temas.push(t);
  }

  const resumenTexto = (g) => [`${g.nombre}`, ...g.temas.slice().sort((a, b) => a.fecha.localeCompare(b.fecha) || a.hora_catedra - b.hora_catedra)
    .map((t) => `${fechaCorta(t.fecha)} · Hora ${t.hora_catedra} · ${t.titulo} (${MODALIDADES[t.modalidad]}): ${t.descripcion || '—'}`)].join('\n');

  caja.innerHTML = `
    <h2>Libro de temas</h2>
    <p class="nota">Una fila por hora cátedra (3 por clase). Cargá el tema al terminar cada hora; después copiá el resumen de la clase para el libro.</p>
    <form id="form-tema" class="tema-form">
      <input type="hidden" name="id">
      <label class="feriado-check"><input type="checkbox" name="feriado"> Feriado: no hubo clase (carga las 3 horas, sin desarrollar nada)</label>
      <div class="campos-tema">
      <div class="en-linea"><label>Fecha<input type="date" name="fecha" required></label>
        <label>Hora cátedra<select name="hora_catedra">${[1, 2, 3].map((n) => `<option value="${n}">${n}.ª</option>`).join('')}</select></label></div>
      <label>Clase (semana)<select name="clase_id"><option value="">Sin clase asignada</option>
        ${clases.map((c) => `<option value="${c.id}">Clase ${h(c.numero)}${c.titulo ? ' · ' + h(c.titulo) : ''}</option>`).join('')}</select></label>
      <label>Tema dado (título)<input name="titulo" maxlength="150" required list="temas-clase" placeholder="Elegí de la lista o escribí el tema"></label>
      <datalist id="temas-clase"></datalist>
      <p class="nota" id="ayuda-clase" hidden></p>
      <fieldset class="modalidad"><legend>Modalidad</legend>
        ${Object.entries(MODALIDADES).map(([v, n], i) => `<label><input type="radio" name="modalidad" value="${v}"${i === 0 ? ' checked' : ''}> ${n}</label>`).join('')}
      </fieldset>
      <label>Qué se trabajó y cómo <small>(breve)</small><textarea name="descripcion" rows="3" maxlength="600" placeholder="Ej.: Se analizó el precio de la mandarina con datos del TP 5. Trabajo en grupos."></textarea></label>
      </div>
      <p class="error" id="err-tema" hidden></p>
      <div class="en-linea"><button class="btn" id="guardar-tema">Guardar tema</button><button type="button" class="btn sec" id="limpiar-tema">Limpiar</button></div>
    </form>
    ${grupos.size ? [...grupos.values()].map((g) => `
      <section class="grupo-libro">
        <div class="en-linea"><h3 class="crece">${h(g.nombre)}</h3>
          <button class="btn-chico" data-copiar="${h(g.clave)}">Copiar resumen</button></div>
        <ul class="lista-libro">${g.temas.map((t) => `
          <li data-id="${t.id}">
            <div><strong>${h(fechaCorta(t.fecha))} · Hora ${t.hora_catedra}: ${h(t.titulo)}</strong>
              <span class="chip ${t.modalidad === 'teorico' ? 'info' : t.modalidad === 'practico' ? 'ok' : 'neutro'}">${MODALIDADES[t.modalidad]}</span>
              ${t.descripcion ? `<small class="gris">${h(t.descripcion)}</small>` : ''}</div>
            <div class="acciones"><button class="btn-chico" data-accion="editar">Editar</button><button class="btn-chico" data-accion="borrar">Borrar</button></div>
          </li>`).join('')}</ul>
        <textarea class="resumen-copiable" hidden readonly rows="6">${h(resumenTexto(g))}</textarea>
      </section>`).join('') : '<div class="vacio"><p>Todavía no cargaste temas en el libro.</p></div>'}
    <p class="gris">${h(materia)} · ${h(curso.nombre)}</p>`;

  const form = caja.querySelector('#form-tema');
  const err = caja.querySelector('#err-tema');
  const mostrarError = (m) => { err.textContent = m; err.hidden = false; };
  const limpiar = () => { form.reset(); form.id.value = ''; form.fecha.value = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' }); err.hidden = true; form.feriado?.dispatchEvent(new Event('change')); };
  limpiar();

  // Si la fecha es un encuentro marcado como feriado en el calendario, propone cargarlo como feriado.
  const camposTema = caja.querySelector('.campos-tema');
  const aplicarFeriado = () => {
    const es = form.feriado.checked;
    camposTema.hidden = es;
    form.titulo.required = !es;
    form.modalidad.forEach?.((r) => { r.disabled = es; });
  };
  form.feriado.addEventListener('change', aplicarFeriado);

  // Al elegir la clase, el título sale de su apunte (temas del contenido y tema de la clase).
  const claseElegida = () => clases.find((c) => c.id === Number(form.clase_id.value));
  const datalist = caja.querySelector('#temas-clase');
  const ayuda = caja.querySelector('#ayuda-clase');
  const cargarTemasClase = (forzar) => {
    const c = claseElegida();
    const temas = temasDeClase(c);
    datalist.innerHTML = temas.map((t) => `<option value="${h(t)}">`).join('');
    if (!c) { ayuda.hidden = true; return; }
    if (forzar || !form.titulo.value.trim()) form.titulo.value = c.tema || temas[0] || c.titulo || '';
    ayuda.hidden = false;
    ayuda.textContent = c.objetivos ? `Objetivos de la clase: ${c.objetivos.replace(/\s*\n\s*/g, ' · ')}` : 'La clase no tiene objetivos cargados.';
  };
  form.clase_id.addEventListener('change', () => cargarTemasClase(true));
  cargarTemasClase(false);
  form.fecha.addEventListener('change', () => { form.feriado.checked = feriados.has(form.fecha.value) && !form.id.value; aplicarFeriado(); });
  form.feriado.checked = feriados.has(form.fecha.value); aplicarFeriado();

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (form.feriado.checked) {
      if (!form.fecha.value) return mostrarError('Falta la fecha.');
      const b = caja.querySelector('#guardar-tema'); b.disabled = true;
      const rf = await marcarFeriadoLibro(dictadoId, form.fecha.value, form.clase_id.value ? Number(form.clase_id.value) : null);
      b.disabled = false;
      if (rf.error) return mostrarError(rf.error);
      return pantallaLibro(caja, { dictadoId, curso, materia });
    }
    const datos = {
      id: form.id.value ? Number(form.id.value) : null,
      fecha: form.fecha.value, hora_catedra: Number(form.hora_catedra.value), clase_id: form.clase_id.value ? Number(form.clase_id.value) : null,
      titulo: form.titulo.value, modalidad: form.modalidad.value, descripcion: form.descripcion.value,
    };
    if (!datos.fecha) return mostrarError('Falta la fecha.');
    if (!datos.titulo.trim()) return mostrarError('Falta el título del tema.');
    const b = caja.querySelector('#guardar-tema'); b.disabled = true;
    const r = await guardarTemaLibro(dictadoId, datos);
    b.disabled = false;
    if (r.error) return mostrarError(r.error);
    pantallaLibro(caja, { dictadoId, curso, materia });
  });
  caja.querySelector('#limpiar-tema').addEventListener('click', limpiar);

  caja.querySelectorAll('.lista-libro li').forEach((li) => {
    const t = filas.find((x) => x.id === Number(li.dataset.id));
    li.querySelector('[data-accion="editar"]').addEventListener('click', () => {
      form.id.value = t.id; form.fecha.value = t.fecha; form.hora_catedra.value = t.hora_catedra;
      form.clase_id.value = t.clase_id ?? ''; form.titulo.value = t.titulo; form.descripcion.value = t.descripcion ?? '';
      cargarTemasClase(false);
      form.feriado.checked = t.modalidad === 'feriado';
      if (t.modalidad !== 'feriado') form.querySelector(`input[name="modalidad"][value="${t.modalidad}"]`).checked = true;
      aplicarFeriado();
      form.scrollIntoView({ behavior: 'smooth', block: 'start' });
      form.titulo.focus();
    });
    const borrar = li.querySelector('[data-accion="borrar"]');
    borrar.addEventListener('click', async () => {
      if (!borrar.dataset.seguro) {
        borrar.dataset.seguro = '1'; borrar.textContent = '¿Seguro?';
        setTimeout(() => { if (borrar.isConnected) { delete borrar.dataset.seguro; borrar.textContent = 'Borrar'; } }, 4000);
        return;
      }
      const r = await borrarTemaLibro(t.id);
      if (r.error) return mostrarError(r.error);
      pantallaLibro(caja, { dictadoId, curso, materia });
    });
  });

  caja.querySelectorAll('[data-copiar]').forEach((b) => b.addEventListener('click', async () => {
    const area = b.closest('.grupo-libro').querySelector('.resumen-copiable');
    area.hidden = false; area.select();
    try { await navigator.clipboard.writeText(area.value); b.textContent = 'Copiado'; }
    catch { b.textContent = 'Seleccionado: copialo a mano'; }
  }));
}
