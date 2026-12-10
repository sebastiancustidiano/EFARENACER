import { cambiarClave, problemaClave } from '../sesion.js';
import { activarOjos } from './ingreso.js';

// obligatorio = primer ingreso (no se puede saltear)
export function pantallaCambiarClave(raiz, { legajo, obligatorio }, alTerminar) {
  raiz.innerHTML = `
    <section class="tarjeta angosta">
      <h1>${obligatorio ? 'Elegí tu clave' : 'Cambiar clave'}</h1>
      ${obligatorio ? '<p class="aviso">Es tu primer ingreso: cambiá la clave que te dio el profe por una tuya.</p>' : ''}
      <form id="f-clave" novalidate>
        <label for="nueva">Clave nueva</label>
        <div class="con-ojo">
          <input id="nueva" type="password" autocomplete="new-password" required>
          <button type="button" class="ojo" aria-label="Mostrar clave" data-para="nueva">Ver</button>
        </div>
        <label for="repetida">Repetí la clave nueva</label>
        <input id="repetida" type="password" autocomplete="new-password" required>
        <ul class="reglas">
          <li>Al menos 8 caracteres.</li>
          <li>No solo números, y sin tu legajo.</li>
          <li>No se la digas a nadie. Anotala en un lugar seguro.</li>
        </ul>
        <p class="error" id="err" role="alert" hidden></p>
        <button class="btn" type="submit">Guardar clave</button>
        ${obligatorio ? '' : '<button class="btn sec" type="button" id="cancelar">Volver</button>'}
      </form>
    </section>`;

  activarOjos(raiz);
  const f = raiz.querySelector('#f-clave');
  const err = raiz.querySelector('#err');
  raiz.querySelector('#cancelar')?.addEventListener('click', () => alTerminar(false));
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const p = problemaClave(f.nueva.value, f.repetida.value, legajo);
    if (p) { err.textContent = p; err.hidden = false; return; }
    err.hidden = true;
    const btn = f.querySelector('.btn');
    btn.disabled = true; btn.textContent = 'Guardando…';
    const r = await cambiarClave(f.nueva.value);
    btn.disabled = false; btn.textContent = 'Guardar clave';
    if (r?.error) {
      err.textContent = r.error; err.hidden = false;
      if (r.salir) setTimeout(() => alTerminar(true), 2500);
      return;
    }
    alTerminar(true);
  });
  f.nueva.focus();
}
