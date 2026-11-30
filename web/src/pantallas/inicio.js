import { h, fechaCorta, estadoTarea, avatar, num } from '../util.js';
import { clasesAlumno, periodosDelDictado, urlsFirmadas, subirFotoPerfil, quitarFotoPerfil, misNotas, encuentros, agregarEncuentro, quitarEncuentro, moverEncuentro, listaConsultas, misTrabajos } from '../sesion.js';
import { panelConsultas, pendientesDocente } from './consultas.js';

export function pantallaInicio(raiz, datos, { alCambiarClave, alAbrirCurso, alAbrirClase }) {
  const { perfil } = datos;
  const cuerpo = perfil.rol === 'alumno'
    ? `
      <div class="ficha">
        <div><span>Legajo</span><strong>${h(datos.legajo)}</strong></div>
        <div><span>Curso</span><strong>${h(datos.curso ?? 'Sin curso asignado')}</strong></div>
      </div>
      ${datos.materias?.length ? `<p class="materia">${datos.materias.map(h).join(' · ')}</p>` : ''}
      <div id="proximo"></div>
      <h2>Mis clases</h2>
      <div id="mis-clases"><p class="espera">Cargando clases…</p></div>
      <h2>Consultas al profe</h2>
      <div id="consultas"></div>
      <h2>Mi progreso</h2>
      <div id="mi-progreso"><p class="espera">Cargando…</p></div>`
    : `
      <h2>Mis materias</h2>
      <ul class="lista">
        ${datos.dictados.map((d, i) => `<li><button class="curso" data-i="${i}">
            <strong>${h(d.cursos?.nombre)}</strong><span>${h(d.materias?.nombre)} <em class="chip alerta" data-pend="${d.id}" hidden></em></span><i aria-hidden="true">›</i>
          </button></li>`).join('')
          || '<li>No tenés materias asignadas.</li>'}
      </ul>
      <p class="nota">Tocá un curso para ver sus clases, alumnos, notas y consultas.</p>
      ${datos.esAdmin ? '<h2>Calendario de encuentros</h2><div id="calendario"></div>' : ''}`;

  raiz.innerHTML = `
    <section class="tarjeta">
      <div class="saludo">${perfil.rol === 'alumno' ? '<div id="mi-foto"></div>' : ''}<h1>Hola, ${h(perfil.nombre)}</h1></div>
      ${cuerpo}
      <button class="btn sec" id="cambiar">Cambiar mi clave</button>
    </section>`;
  raiz.querySelector('#cambiar').addEventListener('click', alCambiarClave);
  if (perfil.rol === 'alumno') {
    cargarClases(raiz.querySelector('#mis-clases'), alAbrirClase, datos.dictados?.[0]?.id);
    miFoto(raiz.querySelector('#mi-foto'), perfil);
    proximoEncuentro(raiz.querySelector('#proximo'));
    panelConsultas(raiz.querySelector('#consultas'), { rol: 'alumno', dictados: datos.dictados ?? [] });
  } else {
    contarConsultas(raiz);
    if (datos.esAdmin) calendario(raiz.querySelector('#calendario'));
  }
  raiz.querySelectorAll('.curso').forEach((b) => b.addEventListener('click', () => alAbrirCurso(datos.dictados[b.dataset.i])));
}

// Cuatrimestre de una clase: el de sus actividades (lo fija el profe); si no tiene, el de la fecha de la clase.
function periodoDeClase(c, periodos) {
  const ids = c.actividades.map((a) => a.periodo_id).filter(Boolean);
  if (ids.length) {
    const cuenta = ids.reduce((m, id) => m.set(id, (m.get(id) ?? 0) + 1), new Map());
    return [...cuenta].sort((a, b) => b[1] - a[1])[0][0];
  }
  const p = c.fecha && periodos.find((x) => x.fecha_inicio && c.fecha >= x.fecha_inicio && c.fecha <= x.fecha_fin);
  return p ? p.id : null;
}

async function cargarClases(caja, alAbrirClase, dictadoId) {
  const [r, periodos] = await Promise.all([clasesAlumno(), dictadoId ? periodosDelDictado(dictadoId) : Promise.resolve([])]);
  progreso(caja.parentElement.querySelector('#mi-progreso'), r.clases ?? []);
  if (r.error) { caja.innerHTML = `<p class="error">${h(r.error)}</p>`; return; }
  if (!r.clases.length) {
    caja.innerHTML = '<div class="vacio"><p><strong>Tus clases y tareas van a aparecer acá.</strong></p><p>Por ahora no hay nada publicado.</p></div>';
    return;
  }
  const fila = (c) => {
    const pend = c.actividades.filter((a) => a.tipo !== 'practica').map((a) => estadoTarea(a.entregas?.[0], a.vence_en));
    const peor = pend.find(([, k]) => k === 'alerta') ?? pend.find(([, k]) => k === 'neutro') ?? pend[0];
    return `<li><button class="curso" data-id="${c.id}">
      <strong>Clase ${h(c.numero)} · ${h(c.titulo)}</strong>
      <span>${c.fecha ? h(fechaCorta(c.fecha)) : ''}${peor ? ` <em class="chip ${peor[1]}">${h(peor[0])}</em>` : ''}</span><i aria-hidden="true">›</i>
    </button></li>`;
  };
  const activar = () => caja.querySelectorAll('.curso').forEach((b) => b.addEventListener('click', () => alAbrirClase(Number(b.dataset.id))));
  if (periodos.length < 2) { caja.innerHTML = `<ul class="lista">${r.clases.map(fila).join('')}</ul>`; activar(); return; }

  // Una pestaña por cuatrimestre. Sin cuatrimestre identificable, la clase va al primero.
  const de = new Map(periodos.map((p) => [p.id, []]));
  for (const c of r.clases) de.get(periodoDeClase(c, periodos) ?? periodos[0].id)?.push(c);
  const hoy = new Date().toISOString().slice(0, 10);
  const enCurso = periodos.find((p) => p.fecha_inicio && hoy >= p.fecha_inicio && hoy <= p.fecha_fin);
  let vista = enCurso?.id ?? [...periodos].reverse().find((p) => de.get(p.id).length)?.id ?? periodos[0].id;
  const pintar = () => {
    caja.innerHTML = `<div class="pestanias chicas" role="tablist">${periodos.map((p) => `<button role="tab" data-periodo="${p.id}" aria-selected="${p.id === vista}">${h(p.nombre)} <small>(${de.get(p.id).length})</small></button>`).join('')}</div>
      ${de.get(vista).length ? `<ul class="lista">${de.get(vista).map(fila).join('')}</ul>` : '<p class="nota">Todavía no hay clases publicadas de este cuatrimestre.</p>'}`;
    caja.querySelectorAll('[data-periodo]').forEach((b) => b.addEventListener('click', () => { vista = Number(b.dataset.periodo); pintar(); }));
    activar();
  };
  pintar();
}

// Foto de perfil optativa: la ven solo el alumno y sus profes.
async function miFoto(caja, perfil) {
  const url = perfil.foto_ruta ? (await urlsFirmadas('perfiles', [perfil.foto_ruta]))[perfil.foto_ruta] : null;
  caja.innerHTML = `
    <div class="mi-foto">
      ${avatar(url, perfil.nombre, perfil.apellido, 'grande')}
      <div>
        <label class="btn-chico">${url ? 'Cambiar foto' : 'Subir mi foto'}<input type="file" accept="image/*" capture="user" hidden></label>
        ${url ? '<button class="btn-chico" id="quitar-foto">Quitar</button>' : ''}
        <small>La ven solo vos y tus profes.</small>
        <p class="error" hidden></p>
      </div>
    </div>`;
  const err = caja.querySelector('.error');
  caja.querySelector('input').addEventListener('change', async (ev) => {
    const f = ev.target.files[0]; if (!f) return;
    ev.target.closest('label').firstChild.textContent = 'Subiendo… ';
    const r = await subirFotoPerfil(f);
    if (r.error) { err.textContent = r.error; err.hidden = false; return; }
    perfil.foto_ruta = r.ruta; miFoto(caja, perfil);
  });
  caja.querySelector('#quitar-foto')?.addEventListener('click', async (ev) => {
    const b = ev.currentTarget;
    if (!b.dataset.seguro) { b.dataset.seguro = '1'; b.textContent = '¿Seguro?'; return; }
    const r = await quitarFotoPerfil();
    if (r.error) { err.textContent = r.error; err.hidden = false; return; }
    perfil.foto_ruta = null; miFoto(caja, perfil);
  });
}

// Progreso del alumno: tareas, prácticas y notas publicadas.
async function progreso(caja, clases) {
  if (!caja) return;
  const acts = clases.flatMap((c) => c.actividades);
  const tareas = acts.filter((a) => a.tipo !== 'practica');
  const visadas = tareas.filter((a) => a.entregas?.[0]?.estado === 'visada').length;
  const entregadas = tareas.filter((a) => ['entregada', 'visada'].includes(a.entregas?.[0]?.estado)).length;
  const practicas = acts.filter((a) => a.tipo === 'practica');
  const hechas = practicas.filter((a) => a.intentos?.length);
  const mejores = hechas.map((a) => Math.max(...a.intentos.map((i) => Number(i.nota))));
  const prom = mejores.length ? mejores.reduce((x, y) => x + y, 0) / mejores.length : null;
  const [n, mt] = await Promise.all([misNotas(), misTrabajos()]);
  if (!caja.isConnected) return;
  // Resumen por cuatrimestre: Carpeta y Trabajo con su promedio; cada categoría se despliega con sus notas por clase.
  const porPeriodo = [];
  for (const t of mt.lista ?? []) {
    let g = porPeriodo.find((x) => x.periodo === t.periodo);
    if (!g) porPeriodo.push(g = { periodo: t.periodo, items: [] });
    g.items.push(t);
  }
  const promedioDe = (xs) => xs.reduce((x, y) => x + Number(y.nota), 0) / xs.length;
  const CAT = [['autoevaluacion', 'Autoevaluaciones'], ['practica', 'Prácticas integradoras'], ['trabajo', 'Trabajos']];
  const desplegable = (nombre, xs) => `<details class="detalle-notas"><summary><span>${nombre} <small>(${xs.length})</small></span><b>${num(promedioDe(xs))}</b></summary>
    <ul class="mis-trabajos">${xs.map((t) => `<li><span>${h(t.titulo)}<small>${t.clase_numero ? `Clase ${h(t.clase_numero)}` : 'Cargado por el profe'}</small></span><b>${num(t.nota)}</b></li>`).join('')}</ul></details>`;
  const listaTrabajos = porPeriodo.map((g) => {
    const carpeta = g.items.filter((t) => t.tipo === 'carpeta' || t.tipo === 'tarea');
    const trabajo = g.items.filter((t) => !(t.tipo === 'carpeta' || t.tipo === 'tarea'));
    return `<div class="resumen-notas"><h3>${h(g.periodo)} · cómo vas</h3>
      <div class="bloque-nota"><p class="titulo-nota"><span>Carpeta</span><b>${carpeta.length ? num(promedioDe(carpeta)) : '—'}</b></p>
        ${carpeta.length ? desplegable('Tareas de carpeta', carpeta) : '<p class="nota">Todavía no tenés tareas de carpeta con nota.</p>'}</div>
      <div class="bloque-nota"><p class="titulo-nota"><span>Trabajo</span><b>${trabajo.length ? num(promedioDe(trabajo)) : '—'}</b></p>
        ${CAT.map(([tipo, nombre]) => { const xs = trabajo.filter((t) => t.tipo === tipo); return xs.length ? desplegable(nombre, xs) : ''; }).join('') || '<p class="nota">Todavía no tenés prácticas con nota.</p>'}</div>
      <p class="nota">Son tus promedios hasta ahora: se actualizan con cada nota nueva. La nota final del cuatrimestre la ves cuando el profe la publica.</p></div>`;
  }).join('');
  const notas = n.notas ?? [];
  const pt = notas.length === 2 && notas.every((x) => x.promedio !== null) ? (notas[0].promedio + notas[1].promedio) / 2 : null;
  caja.innerHTML = `
    <div class="progreso">
      <div><span>Tareas visadas</span><b>${visadas}/${tareas.length}</b>${tareas.length ? `<i style="--p:${Math.round(100 * visadas / tareas.length)}%"></i>` : ''}<small>${entregadas} entregada${entregadas === 1 ? '' : 's'}</small></div>
      <div><span>Prácticas hechas</span><b>${hechas.length}/${practicas.length}</b>${practicas.length ? `<i style="--p:${Math.round(100 * hechas.length / practicas.length)}%"></i>` : ''}<small>${prom === null ? 'Sin prácticas hechas' : `Promedio de tus mejores: ${num(prom)}`}</small></div>
    </div>
    ${listaTrabajos}
    ${notas.length ? `<table class="mis-notas"><thead><tr><th></th><th>Carpeta</th><th>Examen</th><th>Trabajo</th><th class="col-final">Nota<small>promedio</small></th></tr></thead><tbody>
      ${notas.map((x) => `<tr><th>${h(x.periodo)}</th><td>${num(x.carpeta)}</td><td>${num(x.examen)}</td><td>${num(x.trabajo)}</td><td class="col-final"><b>${x.promedio ?? '—'}</b></td></tr>`).join('')}
      </tbody></table>${pt !== null ? `<p class="${pt >= 7 ? 'ok-texto' : 'error'}">Promedio del año: <b>${num(pt)}</b> ${pt >= 7 ? '· ¡Aprobás!' : '· Todavía no llegás a 7: hablá con el profe.'}</p>` : ''}`
      : '<p class="nota">Tus notas aparecen acá cuando el profe las publique.</p>'}`;
}

// Alumno: cuándo es el próximo encuentro en la escuela.
async function proximoEncuentro(caja) {
  const { lista } = await encuentros();
  const hoy = new Date().toISOString().slice(0, 10);
  const prox = lista.find((e) => e.fecha >= hoy);
  if (!caja.isConnected || !prox) return;
  caja.innerHTML = `<p class="proximo">📅 Próximo encuentro en la escuela: <b>${h(fechaLarga(prox.fecha))}</b></p>`;
}
const fechaEnc = (f) => { const t = new Date(`${f}T12:00:00`).toLocaleDateString('es-AR', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }).replace(',', '');
  return t.charAt(0).toUpperCase() + t.slice(1); };
const fechaLarga = (f) => new Date(`${f}T12:00:00`).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });

// Docente: consultas pendientes por curso.
async function contarConsultas(raiz) {
  const { lista } = await listaConsultas();
  raiz.querySelectorAll('[data-pend]').forEach((chip) => {
    const n = pendientesDocente(lista.filter((q) => q.dictado_id === Number(chip.dataset.pend)));
    chip.hidden = !n; chip.textContent = `${n} consulta${n > 1 ? 's' : ''}`;
  });
}

// Admin: fechas de encuentro del ciclo (comunes a los 4 cursos).
async function calendario(caja, aviso = '') {
  const { lista, error } = await encuentros();
  if (!caja.isConnected) return;
  const hoy = new Date().toISOString().slice(0, 10);
  caja.innerHTML = `
    <p class="nota">Cargá el primer día de cada encuentro (el lunes, o el martes si vas solo ese día). Si una fecha cambia, tocá <b>Cambiar fecha</b>: las clases programadas para ese día se mueven solas.</p>
    ${error ? `<p class="error">${h(error)}</p>` : ''}
    ${aviso ? `<p class="ok-texto">${h(aviso)}</p>` : ''}
    <ul class="encuentros">${lista.map((e) => `<li class="${e.fecha < hoy ? 'pasado' : ''}" data-id="${e.id}" data-fecha="${e.fecha}"><span class="crece">${h(fechaEnc(e.fecha))}</span>
      <button class="btn-chico" data-mover="${e.id}">Cambiar fecha</button>
      <button class="btn-chico" data-enc="${e.id}" aria-label="Quitar encuentro">Quitar</button></li>`).join('') || '<li class="nota">Todavía no hay encuentros cargados.</li>'}</ul>
    <form class="en-linea" id="nuevo-encuentro"><input type="date" name="fecha" required aria-label="Fecha del encuentro"><button class="btn-chico">Agregar</button></form>
    <p class="error" hidden></p>`;
  const err = caja.querySelector('p.error[hidden]');
  caja.querySelector('#nuevo-encuentro').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const r = await agregarEncuentro(ev.target.fecha.value);
    if (r.error) { err.textContent = r.error; err.hidden = false; return; }
    calendario(caja);
  });
  caja.querySelectorAll('[data-mover]').forEach((b) => b.addEventListener('click', () => {
    const li = b.closest('li');
    li.innerHTML = `<form class="en-linea crece"><input type="date" name="fecha" value="${li.dataset.fecha}" required aria-label="Nueva fecha">
      <button class="btn-chico">Guardar</button><button type="button" class="btn-chico" data-cancelar>Cancelar</button></form>`;
    li.querySelector('[data-cancelar]').onclick = () => calendario(caja);
    li.querySelector('form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const r = await moverEncuentro(Number(li.dataset.id), ev.target.fecha.value);
      if (r.error) { err.textContent = r.error; err.hidden = false; return; }
      calendario(caja, r.data ? `Listo. Se movi${r.data > 1 ? 'eron' : 'ó'} ${r.data} clase${r.data > 1 ? 's' : ''} programada${r.data > 1 ? 's' : ''} y sus vencimientos a la fecha nueva.` : 'Listo, fecha cambiada.');
    });
  }));
  caja.querySelectorAll('[data-enc]').forEach((b) => b.addEventListener('click', async () => {
    if (!b.dataset.seguro) { b.dataset.seguro = '1'; b.textContent = '¿Seguro?'; return; }
    const r = await quitarEncuentro(Number(b.dataset.enc));
    if (r.error) { err.textContent = r.error; err.hidden = false; return; }
    calendario(caja);
  }));
}
