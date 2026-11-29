import { h, fechaCorta, estadoTarea } from '../util.js';
import { clasesAlumno } from '../sesion.js';

export function pantallaInicio(raiz, datos, { alCambiarClave, alAbrirCurso, alAbrirClase }) {
  const { perfil } = datos;
  const cuerpo = perfil.rol === 'alumno'
    ? `
      <div class="ficha">
        <div><span>Legajo</span><strong>${h(datos.legajo)}</strong></div>
        <div><span>Curso</span><strong>${h(datos.curso ?? 'Sin curso asignado')}</strong></div>
      </div>
      ${datos.materias?.length ? `<p class="materia">${datos.materias.map(h).join(' · ')}</p>` : ''}
      <h2>Mis clases</h2>
      <div id="mis-clases"><p class="espera">Cargando clases…</p></div>`
    : `
      <h2>Mis materias</h2>
      <ul class="lista">
        ${datos.dictados.map((d, i) => `<li><button class="curso" data-i="${i}">
            <strong>${h(d.cursos?.nombre)}</strong><span>${h(d.materias?.nombre)}</span><i aria-hidden="true">›</i>
          </button></li>`).join('')
          || '<li>No tenés materias asignadas.</li>'}
      </ul>
      <p class="nota">Tocá un curso para ver sus alumnos${datos.esAdmin ? ', darlos de alta o generarles una clave nueva' : ''}. Clases y correcciones llegan en las próximas etapas.</p>`;

  raiz.innerHTML = `
    <section class="tarjeta">
      <h1>Hola, ${h(perfil.nombre)}</h1>
      ${cuerpo}
      <button class="btn sec" id="cambiar">Cambiar mi clave</button>
    </section>`;
  raiz.querySelector('#cambiar').addEventListener('click', alCambiarClave);
  if (perfil.rol === 'alumno') cargarClases(raiz.querySelector('#mis-clases'), alAbrirClase);
  raiz.querySelectorAll('.curso').forEach((b) => b.addEventListener('click', () => alAbrirCurso(datos.dictados[b.dataset.i])));
}

async function cargarClases(caja, alAbrirClase) {
  const r = await clasesAlumno();
  if (r.error) { caja.innerHTML = `<p class="error">${h(r.error)}</p>`; return; }
  if (!r.clases.length) {
    caja.innerHTML = '<div class="vacio"><p><strong>Tus clases y tareas van a aparecer acá.</strong></p><p>Por ahora no hay nada publicado.</p></div>';
    return;
  }
  caja.innerHTML = `<ul class="lista">${r.clases.map((c, i) => {
    const pend = c.actividades.map((a) => estadoTarea(a.entregas?.[0], a.vence_en));
    const peor = pend.find(([, k]) => k === 'alerta') ?? pend.find(([, k]) => k === 'neutro') ?? pend[0];
    return `<li><button class="curso" data-i="${i}">
      <strong>Clase ${h(c.numero)} · ${h(c.titulo)}</strong>
      <span>${c.fecha ? h(fechaCorta(c.fecha)) : ''}${peor ? ` <em class="chip ${peor[1]}">${h(peor[0])}</em>` : ''}</span><i aria-hidden="true">›</i>
    </button></li>`;
  }).join('')}</ul>`;
  caja.querySelectorAll('.curso').forEach((b) => b.addEventListener('click', () => alAbrirClase(r.clases[b.dataset.i].id)));
}
