// App instalable: registra el service worker y ofrece "Instalar app".
// Android/Chrome: botón que abre el instalador del sistema.
// iPhone/Safari: no hay instalador; se muestra cómo hacerlo con "Agregar a inicio".

const BASE = import.meta.env.BASE_URL;
const yaInstalada = () =>
  window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const esIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

let pedido = null; // evento beforeinstallprompt guardado

export function prepararInstalacion() {
  if (import.meta.env.MODE === 'demo') return; // la vista previa no se instala
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register(`${BASE}sw.js`, { scope: BASE }).catch(() => { /* sigue como web */ });
    });
  }
  const btn = document.getElementById('btn-instalar');
  if (!btn || yaInstalada()) return;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    pedido = e;
    btn.hidden = false;
  });
  window.addEventListener('appinstalled', () => { pedido = null; btn.hidden = true; });

  if (esIOS()) btn.hidden = false;

  btn.addEventListener('click', async () => {
    if (pedido) {
      pedido.prompt();
      const { outcome } = await pedido.userChoice;
      if (outcome === 'accepted') btn.hidden = true;
      pedido = null;
      return;
    }
    mostrarAyuda();
  });
}

function mostrarAyuda() {
  if (document.querySelector('.ayuda-instalar')) return;
  const caja = document.createElement('div');
  caja.className = 'ayuda-instalar';
  caja.setAttribute('role', 'dialog');
  caja.innerHTML = esIOS()
    ? `<p><strong>Para instalar el aula en el iPhone:</strong></p>
       <ol><li>Abrí esta página en <b>Safari</b>.</li>
       <li>Tocá el botón <b>Compartir</b> (el cuadrado con la flecha hacia arriba).</li>
       <li>Elegí <b>Agregar a inicio</b> y después <b>Agregar</b>.</li></ol>`
    : `<p><strong>Para instalar el aula:</strong></p>
       <ol><li>Abrí esta página en <b>Chrome</b>.</li>
       <li>Tocá el menú <b>⋮</b> (arriba a la derecha).</li>
       <li>Elegí <b>Instalar app</b> o <b>Agregar a la pantalla principal</b>.</li></ol>`;
  const cerrar = document.createElement('button');
  cerrar.className = 'btn';
  cerrar.textContent = 'Entendido';
  cerrar.addEventListener('click', () => caja.remove());
  caja.append(cerrar);
  document.body.append(caja);
}
