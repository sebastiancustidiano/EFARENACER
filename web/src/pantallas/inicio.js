import { h } from '../util.js';

export function pantallaInicio(raiz, datos, { alCambiarClave, alAbrirCurso }) {
  const { perfil } = datos;
  const cuerpo = perfil.rol === 'alumno'
    ? `
      <div class="ficha">
        <div><span>Legajo</span><strong>${h(datos.legajo)}</strong></div>
        <div><span>Curso</span><strong>${h(datos.curso ?? 'Sin curso asignado')}</strong></div>
      </div>
      ${datos.materias?.length ? `<p class="materia">${datos.materias.map(h).join(' · ')}</p>` : ''}
      <div class="vacio">
        <p><strong>Tus clases y tareas van a aparecer acá.</strong></p>
        <p>Por ahora no hay nada cargado.</p>
      </div>`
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
  raiz.querySelectorAll('.curso').forEach((b) => b.addEventListener('click', () => alAbrirCurso(datos.dictados[b.dataset.i])));
}
