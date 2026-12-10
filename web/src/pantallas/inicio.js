import { h, fechaCorta, estadoTarea, avatar, num, OLA, fotoMateria, bienvenida, tarjetasAcceso } from '../util.js';
import { clasesAlumno, periodosDelDictado, urlsFirmadas, subirFotoPerfil, quitarFotoPerfil, misNotas, encuentros, agregarEncuentro, quitarEncuentro, moverEncuentro, marcarExamen, marcarFeriado, modoPrueba, fijarModoPrueba, listaConsultas, misTrabajos } from '../sesion.js';
import { panelConsultas, pendientesDocente } from './consultas.js';
import { abrirIru } from '../chatbot.js';

// Cada tarjeta del inicio abre su propia pantalla (10/12): se arman todas juntas y se muestra una por vez.
const pantalla = (id, titulo, cuerpo) => `<section class="tarjeta vista" data-vista="${id}" hidden>
    <button type="button" class="volver-inicio" data-abrir="inicio"><span aria-hidden="true">‹</span> Inicio</button>
    <h1>${titulo}</h1>${cuerpo}</section>`;
export function verVista(raiz, vista) {
  const hay = raiz.querySelector(`:scope > [data-vista="${vista}"]`);
  raiz.querySelectorAll(':scope > [data-vista]').forEach((el) => { el.hidden = el.dataset.vista !== (hay ? vista : 'inicio'); });
}

export function pantallaInicio(raiz, datos, { vista = 'inicio', alAbrirVista, alCambiarClave, alAbrirCurso, alAbrirClase }) {
  const { perfil } = datos;
  const lema = 'Aprender, trabajar y crecer juntos…';

  if (perfil.rol === 'alumno') {
    const materias = datos.materias ?? [];
    raiz.innerHTML = `
      ${bienvenida({ titulo: `¡Hola, ${h(perfil.nombre)}!`, lema, fondo: 'cancha.webp', fotos: ['olla.webp', 'huerta.webp'],
        sub: `${materias.length ? `Tu aula de <b>${materias.map(h).join(' · ')}</b>` : 'Tu aula virtual'}${datos.curso ? ` · ${h(datos.curso)}` : ''}` })}
      ${tarjetasAcceso([
        { abrir: 'clases', icono: 'libro', color: 'verde', titulo: 'Mis clases', bajada: 'Accedé a tus clases', cuenta: 'pend' },
        { abrir: 'encuentros', icono: 'calendario', color: 'naranja', titulo: 'Encuentros', bajada: 'Vuelta a la escuela', id: 'bajada-encuentros' },
        { abrir: 'consultas', icono: 'chat', color: 'marino', titulo: 'Consultas', bajada: 'Escribile al profe' },
        { abrir: 'notas', icono: 'notas', color: 'azul', titulo: 'Mis notas', bajada: 'Tu progreso' },
        { abrir: 'datos', icono: 'persona', color: 'pasto', titulo: 'Mis datos', bajada: 'Foto y clave' },
        { accion: 'iru', img: 'iru.webp', color: '#e5761b', titulo: 'Irũ', bajada: 'Tu asistente' },
      ])}
      ${pantalla('clases', 'Mis clases', '<div id="mis-clases"><p class="espera">Cargando clases…</p></div>')}
      ${pantalla('encuentros', 'Encuentros', '<div id="proximo"><p class="espera">Cargando…</p></div>')}
      ${pantalla('consultas', 'Consultas al profe', '<div id="consultas"></div>')}
      ${pantalla('notas', 'Mis notas', '<div id="mi-progreso"><p class="espera">Cargando…</p></div>')}
      ${pantalla('datos', 'Mis datos', `<div class="saludo"><div id="mi-foto"></div></div>
        <div class="ficha">
          <div><span>Legajo</span><strong>${h(datos.legajo)}</strong></div>
          <div><span>Curso</span><strong>${h(datos.curso ?? 'Sin curso asignado')}</strong></div>
        </div>
        <button class="btn sec" id="cambiar">Cambiar mi clave</button>`)}`;
  } else {
    raiz.innerHTML = `
      ${bienvenida({ titulo: `¡Hola, ${h(perfil.nombre)}!`, lema, fondo: 'cancha.webp', fotos: ['cartel.webp', 'mesas.webp'],
        sub: 'Tus materias en la <b>E.F.A. Renacer</b>' })}
      ${tarjetasAcceso([
        { abrir: 'materias', icono: 'libro', color: 'verde', titulo: 'Materias', bajada: 'Clases, alumnos y notas' },
        { abrir: 'consultas', icono: 'chat', color: 'marino', titulo: 'Consultas', bajada: 'Pendientes por curso', cuenta: 'consultas' },
        ...(datos.esAdmin ? [
          { abrir: 'calendario', icono: 'calendario', color: 'naranja', titulo: 'Calendario', bajada: 'Encuentros y exámenes' },
          { abrir: 'prueba', icono: 'prueba', color: 'azul', titulo: 'Modo prueba', bajada: 'Pruebas y bajas' },
        ] : []),
        { accion: 'clave', icono: 'llave', color: 'pasto', titulo: 'Mi clave', bajada: 'Cambiar contraseña' },
        { accion: 'iru', img: 'iru.webp', color: '#e5761b', titulo: 'Irũ', bajada: 'Guía del aula' },
      ])}
      ${pantalla('materias', 'Mis materias', `<p class="sub">Tocá una materia para ver sus clases, alumnos, notas y consultas.</p>
      <ul class="lista materias">
        ${datos.dictados.map((d, i) => `<li><button class="curso materia-card" data-i="${i}">
            <span class="foto" style="background-image: url(${fotoMateria(d.materias?.nombre)})"></span>${OLA}
            <span class="cuerpo"><strong>${h(d.materias?.nombre)}</strong><span>${h(d.cursos?.nombre)}</span>
              <em class="chip alerta" data-pend="${d.id}" hidden></em><span class="entrar">Ingresar al aula →</span></span>
          </button></li>`).join('')
          || '<li>No tenés materias asignadas.</li>'}
      </ul>`)}
      ${pantalla('consultas', 'Consultas', `<p class="sub">Elegí el curso para ver y responder sus consultas.</p>
      <ul class="lista">${datos.dictados.map((d, i) => `<li><button class="curso" data-i="${i}" data-pestania="consultas">
          <strong>${h(d.cursos?.nombre)}</strong><span>${h(d.materias?.nombre)} <em class="chip alerta" data-pend="${d.id}" hidden></em></span><i aria-hidden="true">›</i>
        </button></li>`).join('') || '<li>No tenés materias asignadas.</li>'}</ul>`)}
      ${datos.esAdmin ? pantalla('calendario', 'Calendario de encuentros', '<p class="sub" id="res-calendario">Cargando…</p><div id="calendario"></div>')
        + pantalla('prueba', 'Modo prueba', '<div id="modo-prueba"></div>') : ''}`;
  }
  raiz.querySelectorAll(':scope > .bienv, :scope > .accesos2').forEach((el) => { el.dataset.vista = 'inicio'; });
  verVista(raiz, vista);
  raiz.querySelectorAll('[data-abrir]').forEach((b) => b.addEventListener('click', () => alAbrirVista(b.dataset.abrir)));
  raiz.querySelector('[data-accion="clave"]')?.addEventListener('click', alCambiarClave);
  raiz.querySelector('[data-accion="iru"]')?.addEventListener('click', abrirIru);
  raiz.querySelector('#cambiar')?.addEventListener('click', alCambiarClave);
  if (perfil.rol === 'alumno') {
    cargarClases(raiz.querySelector('#mis-clases'), alAbrirClase, datos.dictados?.[0]?.id);
    miFoto(raiz.querySelector('#mi-foto'), perfil);
    proximoEncuentro(raiz.querySelector('#proximo'));
    panelConsultas(raiz.querySelector('#consultas'), { rol: 'alumno', dictados: datos.dictados ?? [] });
  } else {
    contarConsultas(raiz);
    if (datos.esAdmin) { calendario(raiz.querySelector('#calendario')); panelModoPrueba(raiz.querySelector('#modo-prueba')); }
    raiz.querySelectorAll('.curso').forEach((b) => b.addEventListener('click', () => alAbrirCurso(Number(b.dataset.i), b.dataset.pestania)));
  }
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
  progreso(caja.ownerDocument.querySelector('#mi-progreso'), r.clases ?? []);
  const nPend = (r.clases ?? []).flatMap((c) => c.actividades.filter((a) => a.tipo !== 'practica').map((a) => estadoTarea(a.entregas?.[0], a.vence_en)))
    .filter(([, k]) => k === 'alerta').length;
  const t = caja.ownerDocument.querySelector('[data-cuenta="pend"]');
  if (t) { t.hidden = !nPend; t.textContent = String(nPend); t.title = `${nPend} tarea${nPend === 1 ? '' : 's'} pendiente${nPend === 1 ? '' : 's'}`; }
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

  // Un botón desplegable por cuatrimestre: las clases quedan adentro (la pantalla no se alarga con el año).
  const de = new Map(periodos.map((p) => [p.id, []]));
  for (const c of r.clases) de.get(periodoDeClase(c, periodos) ?? periodos[0].id)?.push(c);
  const pendientes = (cs) => cs.flatMap((c) => c.actividades.filter((a) => a.tipo !== 'practica').map((a) => estadoTarea(a.entregas?.[0], a.vence_en)))
    .filter(([, k]) => k === 'alerta' || k === 'neutro').length;
  caja.innerHTML = periodos.map((p) => {
    const cs = de.get(p.id); const n = pendientes(cs);
    return `<details class="cuatri" data-periodo="${p.id}">
      <summary><span class="cuatri-nombre">${h(p.nombre)}</span>
        <span class="cuatri-info">${cs.length} clase${cs.length === 1 ? '' : 's'}${n ? ` · <em class="chip alerta">${n} pendiente${n === 1 ? '' : 's'}</em>` : ''}</span></summary>
      ${cs.length ? `<ul class="lista">${cs.map(fila).join('')}</ul>` : '<p class="nota">Todavía no hay clases publicadas de este cuatrimestre.</p>'}
    </details>`;
  }).join('');
  activar();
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
  const subtitulo = (xs, unidad) => `<small class="sub-titulo">Promedio de ${xs.length} ${unidad}${xs.length === 1 ? '' : 's'}</small>`;
  const listaTrabajos = porPeriodo.map((g) => {
    const carpeta = g.items.filter((t) => t.tipo === 'carpeta' || t.tipo === 'tarea');
    const trabajo = g.items.filter((t) => !(t.tipo === 'carpeta' || t.tipo === 'tarea'));
    return `<div class="resumen-notas"><h3>${h(g.periodo)} · cómo vas</h3>
      <div class="bloque-nota"><p class="titulo-nota"><span>Carpeta${carpeta.length ? subtitulo(carpeta, 'tarea') : ''}</span><b>${carpeta.length ? num(promedioDe(carpeta)) : '—'}</b></p>
        ${carpeta.length ? `<div class="desglose">${desplegable('Tareas de carpeta', carpeta)}</div>` : '<p class="nota">Todavía no tenés tareas de carpeta con nota.</p>'}</div>
      <div class="bloque-nota"><p class="titulo-nota"><span>Trabajo${trabajo.length ? subtitulo(trabajo, 'actividad') : ''}</span><b>${trabajo.length ? num(promedioDe(trabajo)) : '—'}</b></p>
        ${trabajo.length ? `<p class="nota">Desglose de las actividades que suman a Trabajo:</p>` : ''}
        <div class="desglose">${CAT.map(([tipo, nombre]) => { const xs = trabajo.filter((t) => t.tipo === tipo); return xs.length ? desplegable(nombre, xs) : ''; }).join('') || '<p class="nota">Todavía no tenés prácticas con nota.</p>'}</div></div>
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
    ${notas.length ? `<div class="tabla-notas"><table class="mis-notas"><thead><tr><th></th><th>Carpeta</th><th>Examen</th><th>Trabajo</th><th class="col-final">Nota<small>final</small></th></tr></thead><tbody>
      ${notas.map((x) => `<tr><th>${h(x.periodo)}</th><td>${num(x.carpeta)}</td><td>${num(x.examen)}</td><td>${num(x.trabajo)}</td><td class="col-final"><b>${x.promedio ?? '—'}</b></td></tr>`).join('')}
      </tbody></table></div>${pt !== null ? `<p class="${pt >= 7 ? 'ok-texto' : 'error'}">Promedio del año: <b>${num(pt)}</b> ${pt >= 7 ? '· ¡Aprobás!' : '· Todavía no llegás a 7: hablá con el profe.'}</p>` : ''}`
      : '<p class="nota">Tus notas aparecen acá cuando el profe las publique.</p>'}`;
}

// Alumno: próximo encuentro destacado y las fechas que siguen.
async function proximoEncuentro(caja) {
  const { lista } = await encuentros();
  const hoy = new Date().toISOString().slice(0, 10);
  const futuros = lista.filter((e) => e.fecha >= hoy);
  const prox = futuros[0];
  if (!caja.isConnected) return;
  if (!prox) { caja.innerHTML = '<div class="vacio"><p>Todavía no hay fechas de encuentro cargadas.</p></div>'; return; }
  const bajada = document.getElementById('bajada-encuentros');
  if (bajada) bajada.textContent = `Próximo: ${fechaCorta(prox.fecha)}${prox.es_examen ? ' (examen)' : ''}`;
  caja.innerHTML = (prox.es_examen
    ? `<p class="proximo examen">📝 Próximo encuentro: <b>${h(fechaLarga(prox.fecha))}</b> · <b>¡Es examen!</b> Repasá el apunte y las prácticas.</p>`
    : `<p class="proximo">📅 Próximo encuentro en la escuela: <b>${h(fechaLarga(prox.fecha))}</b></p>`)
    + (futuros.length > 1 ? `<h2>Los que siguen</h2><ul class="encuentros">${futuros.slice(1).map((e) => `<li class="${e.es_examen ? 'examen' : ''}${e.es_feriado ? ' feriado' : ''}">
      <span class="enc-fecha">${h(fechaEnc(e.fecha))}${e.es_examen ? ' <b class="chip-examen">📝 Examen</b>' : ''}${e.es_feriado ? ' <b class="chip-examen">Feriado</b>' : ''}</span></li>`).join('')}</ul>` : '');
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
  const total = pendientesDocente(lista);
  const t = raiz.querySelector('[data-cuenta="consultas"]');
  if (t) { t.hidden = !total; t.textContent = String(total); }
}

function resumenCalendario(lista) {
  const r = document.getElementById('res-calendario'); if (!r) return;
  const hoy = new Date().toISOString().slice(0, 10);
  const prox = lista.find((e) => e.fecha >= hoy);
  r.textContent = lista.length ? `${lista.length} encuentro${lista.length > 1 ? 's' : ''}${prox ? ` · próximo: ${fechaEnc(prox.fecha)}${prox.es_examen ? ' (examen)' : ''}` : ' · ya pasaron todos'}` : 'Sin encuentros cargados';
}

// Admin: fechas de encuentro del ciclo (comunes a los 4 cursos).
async function calendario(caja, aviso = '') {
  const { lista, error } = await encuentros();
  if (!caja.isConnected) return;
  resumenCalendario(lista);
  const hoy = new Date().toISOString().slice(0, 10);
  caja.innerHTML = `
    <p class="nota">Cargá el primer día de cada encuentro (el lunes, o el martes si vas solo ese día). Si una fecha cambia, tocá <b>Cambiar fecha</b>: las clases programadas para ese día se mueven solas. Tocá <b>📝 Examen</b> para destacar el encuentro de examen (los alumnos lo ven marcado); tocalo de nuevo para quitarlo. Si la semana es feriado, tocá <b>Feriado</b>: en el libro de temas alcanza con cargar el feriado, sin desarrollar nada.</p>
    ${error ? `<p class="error">${h(error)}</p>` : ''}
    ${aviso ? `<p class="ok-texto">${h(aviso)}</p>` : ''}
    <ul class="encuentros">${lista.map((e) => `<li class="${e.fecha < hoy ? 'pasado' : ''}${e.es_examen ? ' examen' : ''}${e.es_feriado ? ' feriado' : ''}" data-id="${e.id}" data-fecha="${e.fecha}">
      <span class="enc-fecha">${h(fechaEnc(e.fecha))}${e.es_examen ? ' <b class="chip-examen">📝 Examen</b>' : ''}${e.es_feriado ? ' <b class="chip-examen">Feriado</b>' : ''}</span>
      <span class="enc-botones">
        <button class="btn-chico ${e.es_feriado ? 'activo' : ''}" data-feriado="${e.id}" aria-pressed="${e.es_feriado}">${e.es_feriado ? '✓ Feriado' : 'Feriado'}</button>
        <button class="btn-chico ${e.es_examen ? 'activo' : ''}" data-examen="${e.id}" aria-pressed="${e.es_examen}">${e.es_examen ? '✓ Examen' : '📝 Examen'}</button>
        <button class="btn-chico" data-mover="${e.id}">Cambiar fecha</button>
        <button class="btn-chico" data-enc="${e.id}" aria-label="Quitar encuentro">Quitar</button>
      </span></li>`).join('') || '<li class="nota">Todavía no hay encuentros cargados.</li>'}</ul>
    <form class="en-linea" id="nuevo-encuentro"><input type="date" name="fecha" required aria-label="Fecha del encuentro"><button class="btn-chico">Agregar</button></form>
    <p class="error" hidden></p>`;
  const err = caja.querySelector('p.error[hidden]');
  caja.querySelector('#nuevo-encuentro').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const r = await agregarEncuentro(ev.target.fecha.value);
    if (r.error) { err.textContent = r.error; err.hidden = false; return; }
    calendario(caja);
  });
  caja.querySelectorAll('[data-examen]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    const r = await marcarExamen(Number(b.dataset.examen), b.getAttribute('aria-pressed') !== 'true');
    if (r.error) { b.disabled = false; err.textContent = r.error; err.hidden = false; return; }
    calendario(caja);
  }));
  caja.querySelectorAll('[data-feriado]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    const r = await marcarFeriado(Number(b.dataset.feriado), b.getAttribute('aria-pressed') !== 'true');
    if (r.error) { b.disabled = false; err.textContent = r.error; err.hidden = false; return; }
    calendario(caja);
  }));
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

// Admin: interruptor general del modo prueba.
async function panelModoPrueba(caja) {
  const activo = await modoPrueba();
  if (!caja.isConnected) return;
  caja.innerHTML = `
    <p class="${activo ? 'aviso' : 'nota'}">${activo
      ? '<b>Modo prueba PRENDIDO.</b> Se pueden eliminar alumnos y clases aunque tengan tareas, prácticas, notas o consultas (se borra todo lo suyo). Apagalo antes de que empiecen las clases de verdad.'
      : '<b>Modo prueba apagado.</b> Un alumno con actividad no se puede eliminar (se da de baja) y una clase con trabajos de alumnos no se puede borrar.'}</p>
    <button class="btn-chico" id="cambiar-modo">${activo ? 'Apagar modo prueba' : 'Prender modo prueba'}</button>
    <p class="error" hidden></p>`;
  const b = caja.querySelector('#cambiar-modo');
  b.addEventListener('click', async () => {
    if (!activo && !b.dataset.seguro) { b.dataset.seguro = '1'; b.textContent = '¿Seguro? Permite borrar trabajos de alumnos. Tocá otra vez'; return; }
    b.disabled = true;
    const r = await fijarModoPrueba(!activo);
    if (r.error) { const e = caja.querySelector('.error'); e.textContent = r.error; e.hidden = false; b.disabled = false; return; }
    panelModoPrueba(caja);
  });
}
