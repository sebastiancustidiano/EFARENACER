import { entrar } from '../sesion.js';
import { h, OLA } from '../util.js';

export function pantallaIngreso(raiz, alEntrar) {
  raiz.innerHTML = `
    <section class="hero portada-ingreso">
      <div class="foto" style="background-image: url(${import.meta.env.BASE_URL}fotos/escuela.webp)"></div>
      ${OLA}
      <div class="panel">
        <p class="titulo">¿Y si el conocimiento entra en acción?</p>
        <p>Aula virtual de la <b>E.F.A. Renacer</b> · <span class="lema-hero">Aprendiendo en comunidad</span></p>
      </div>
    </section>
    <section class="tarjeta">
      <img class="logo-ingreso" src="${import.meta.env.BASE_URL}logo.webp" width="480" height="406" alt="Logo E.F.A. Renacer">
      <h2>Ingresar</h2>
      <p class="sub">Entrá con tu legajo y tu clave.</p>
      <form id="f-ingreso" novalidate>
        <label for="usuario">Usuario (legajo)</label>
        <input id="usuario" name="usuario" autocomplete="username" autocapitalize="off" spellcheck="false"
               inputmode="text" placeholder="Ej.: 203001" required>
        <label for="clave">Clave</label>
        <div class="con-ojo">
          <input id="clave" name="clave" type="password" autocomplete="current-password" required>
          <button type="button" class="ojo" aria-label="Mostrar clave" data-para="clave">Ver</button>
        </div>
        <p class="error" id="err" role="alert" hidden></p>
        <button class="btn" type="submit">Entrar</button>
      </form>
      <p class="ayuda">¿Te olvidaste la clave? Pedile al profe que te la reinicie en clase.</p>
    </section>`;

  const f = raiz.querySelector('#f-ingreso');
  const err = raiz.querySelector('#err');
  activarOjos(raiz);
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    const btn = f.querySelector('.btn');
    btn.disabled = true; btn.textContent = 'Entrando…';
    const r = await entrar(f.usuario.value, f.clave.value);
    btn.disabled = false; btn.textContent = 'Entrar';
    if (r.error) { err.textContent = r.error; err.hidden = false; return; }
    alEntrar();
  });
  f.usuario.focus();
}

export function activarOjos(raiz) {
  raiz.querySelectorAll('.ojo').forEach((b) => b.addEventListener('click', () => {
    const i = raiz.querySelector('#' + b.dataset.para);
    const ver = i.type === 'password';
    i.type = ver ? 'text' : 'password';
    b.textContent = ver ? 'Ocultar' : 'Ver';
    b.setAttribute('aria-label', ver ? 'Ocultar clave' : 'Mostrar clave');
  }));
}

export { h };
