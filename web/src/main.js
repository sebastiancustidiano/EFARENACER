import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import '@fontsource/nunito/latin-900.css';
import '@fontsource/caveat/latin-700.css';
import './estilos.css';
import './oscuro.css';
import { prepararTema } from './tema.js';
import { sb, salir, debeCambiarClave, misDatos, sesionVigente } from './sesion.js';
import { pantallaIngreso } from './pantallas/ingreso.js';
import { pantallaCambiarClave } from './pantallas/cambiar-clave.js';
import { pantallaInicio, verVista } from './pantallas/inicio.js';
import { pantallaCurso } from './pantallas/curso.js';
import { pantallaClaseAlumno } from './pantallas/clase-alumno.js';
import { pantallaClaseDocente } from './pantallas/clase-docente.js';
import { h } from './util.js';
import { prepararInstalacion } from './instalar.js';
import { iniciarChat, quitarChat, aviso } from './chatbot.js';

prepararInstalacion();
prepararTema();

const raiz = document.getElementById('app');

if (import.meta.env.MODE === 'demo') {
  const aviso = document.createElement('div');
  aviso.className = 'demo';
  aviso.innerHTML = '<strong>Vista previa con datos ficticios.</strong> Probá: alumno <b>203001</b> / <b>Inicial23</b> (primer ingreso) · '
    + 'alumno <b>202801</b> / <b>Mandioca28</b> · docente <b>docente@demo</b> / <b>Docente2027</b>';
  document.body.insertBefore(aviso, document.querySelector('main'));
}
const btnSalir = document.getElementById('btn-salir');

btnSalir.addEventListener('click', async () => {
  await salir();
  try { localStorage.removeItem('aula-efa-sesion'); } catch { /* sin almacenamiento */ } // celular compartido
  mostrar();
});

// ===== Navegación (10/12): cada pantalla queda en el historial, así el botón Atrás del celular vuelve a la anterior. =====
// Estado: { vista } del inicio · { clase } del alumno · { curso, pestania, claseDoc } del docente · { clave }.
// n = cuántas pantallas hay hasta el inicio; previa = de dónde vino; uid = de quién es (celular compartido).
let datos = null; let uid = null; let turno = 0;
let actual = { vista: 'inicio', n: 0 };
try { history.scrollRestoration = 'manual'; } catch { /* navegador viejo */ }
history.replaceState(actual, '');
const firma = (e) => JSON.stringify([e.vista, e.clase, e.curso, e.claseDoc, e.clave]);

function ir(e, reemplazar = false) {
  actual = { ...e, uid, n: reemplazar ? actual.n : actual.n + 1, previa: reemplazar ? actual.previa : firma(actual) };
  history[reemplazar ? 'replaceState' : 'pushState'](actual, '');
  return pintar();
}
// Vuelve a la pantalla anterior; si se llegó por otro lado (por ejemplo, desde Irũ), abre la que corresponde.
function volver(destino) {
  if (actual.n && (!destino || actual.previa === firma(destino))) history.back();
  else ir(destino ?? { vista: 'inicio' }, true);
}
const irAlInicio = () => (actual.n ? history.go(-actual.n) : ir({ vista: 'inicio' }, true));

async function pintar() {
  const e = actual;
  if (!uid) return mostrar();
  if (e.vista) {
    if (raiz.querySelector(':scope > [data-vista]')) { ++turno; verVista(raiz, e.vista); } else await mostrar();
  } else {
    ++turno;
    const d = datos.dictados?.[e.curso];
    if (e.clave) pantallaCambiarClave(raiz, { legajo: datos.legajo, obligatorio: false }, () => volver());
    else if (e.clase) pantallaClaseAlumno(raiz, e.clase, () => volver({ vista: 'clases' }));
    else if (e.claseDoc) pantallaClaseDocente(raiz, { claseId: e.claseDoc, curso: d.cursos }, () => volver());
    else {
      pantallaCurso(raiz, { dictadoId: d.id, curso: d.cursos, materia: d.materias?.nombre, esAdmin: datos.esAdmin, pestania: e.pestania,
        alCambiarPestania: (pestania) => { actual = { ...actual, pestania }; history.replaceState(actual, ''); },
        alAbrirClase: (id) => ir({ curso: e.curso, claseDoc: id }) }, () => volver());
    }
  }
  window.scrollTo(0, 0);
}

window.addEventListener('popstate', (ev) => {
  // Con un apunte, video, foto o Irũ abierto, Atrás solo lo cierra.
  const visor = document.querySelector('.visor-html'); const chat = document.querySelector('#chat-panel:not([hidden])');
  if (visor || chat) {
    if (visor) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); else chat.querySelector('.chat-cerrar').click();
    history.pushState(actual, '');
    return;
  }
  actual = ev.state && uid && ev.state.uid === uid ? ev.state : { vista: 'inicio', n: 0, uid };
  pintar();
});

// El logo (cabecera fija) lleva al inicio. Si hay algo escrito sin guardar, pide un segundo toque.
let toqueInicio = 0;
const sinGuardar = () => [...raiz.querySelectorAll('input, textarea')].some((c) => (['radio', 'checkbox'].includes(c.type)
  ? c.checked !== c.defaultChecked : !['file', 'search'].includes(c.type) && c.value !== c.defaultValue));
document.getElementById('btn-inicio').addEventListener('click', () => {
  if (!uid || actual.vista === 'inicio') return window.scrollTo({ top: 0, behavior: 'smooth' });
  if (sinGuardar() && Date.now() - toqueInicio > 5000) {
    toqueInicio = Date.now();
    return aviso('Tenés algo sin guardar o sin enviar. Tocá el logo otra vez para ir al inicio igual.');
  }
  toqueInicio = 0;
  document.querySelector('#chat-panel:not([hidden]) .chat-cerrar')?.click();
  irAlInicio();
});

// Pantalla del inicio donde está cada sección que nombra Irũ.
const VISTA_DE = { '#mis-clases': 'clases', '#proximo': 'encuentros', '#consultas': 'consultas', '#mi-progreso': 'notas', '#cambiar': 'datos', '#calendario': 'calendario' };

// Verifica la sesión, trae los datos y arma el inicio (en la pantalla que corresponda) o el ingreso.
async function mostrar() {
  const mio = ++turno;
  document.body.classList.remove('cargando');
  const session = await sesionVigente();
  if (mio !== turno) return;
  btnSalir.hidden = !session;
  if (!session) {
    uid = null; datos = null; actual = { vista: 'inicio', n: 0 }; history.replaceState(actual, '');
    quitarChat(); return pantallaIngreso(raiz, mostrar);
  }
  const d = await misDatos(session.user.id);
  if (mio !== turno) return;
  if (d.error) {
    raiz.innerHTML = `<section class="tarjeta"><p class="error">${h(d.error)}</p></section>`;
    return;
  }
  datos = d;
  if (debeCambiarClave(session)) {
    quitarChat();
    return pantallaCambiarClave(raiz, { legajo: datos.legajo, obligatorio: true }, mostrar);
  }
  if (uid !== session.user.id) { uid = session.user.id; actual = { vista: 'inicio', n: 0, uid }; history.replaceState(actual, ''); }
  // Chatbot (sin IA): abre clases y lleva a las pantallas del inicio.
  iniciarChat(datos.perfil.rol === 'alumno' ? 'alumno' : 'docente', {
    abrirClase: (id) => ir({ clase: id }),
    irAInicio: async (selector, despues) => {
      const vista = VISTA_DE[selector] ?? 'inicio';
      if (actual.vista !== vista) await ir({ vista });
      await esperar(selector);
      if (despues) { await esperar('#nueva-consulta, #cambiar, #mis-clases .cuatri, #mis-clases .lista'); await despues(); }
    },
    // Docente: cursos y abrir uno directo en una pestaña (clases, alumnos, notas, consultas)
    cursos: (datos.dictados ?? []).map((x) => `${x.cursos?.nombre ?? ''}`),
    esAdmin: Boolean(datos.esAdmin),
    abrirCurso: (i, pestania) => ir({ curso: i, pestania }),
  });
  pantallaInicio(raiz, datos, {
    vista: actual.vista,
    alAbrirVista: (vista) => (vista === 'inicio' ? irAlInicio() : ir({ vista })),
    alCambiarClave: () => ir({ clave: true }),
    alAbrirCurso: (curso, pestania) => ir({ curso, pestania }),
    alAbrirClase: (id) => ir({ clase: id }),
  });
}

// Espera a que aparezca un elemento (las secciones del inicio cargan de a poco).
async function esperar(selector, ms = 6000) {
  const fin = Date.now() + ms;
  while (Date.now() < fin) { const el = document.querySelector(selector); if (el) return el; await new Promise((r) => setTimeout(r, 100)); }
  return null;
}

sb.auth.onAuthStateChange((evento) => { if (evento === 'SIGNED_OUT') mostrar(); });
mostrar();
