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
import { pantallaInicio } from './pantallas/inicio.js';
import { pantallaCurso } from './pantallas/curso.js';
import { pantallaClaseAlumno } from './pantallas/clase-alumno.js';
import { h } from './util.js';
import { prepararInstalacion } from './instalar.js';
import { iniciarChat, quitarChat } from './chatbot.js';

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

async function mostrar() {
  document.body.classList.remove('cargando');
  const session = await sesionVigente();
  btnSalir.hidden = !session;
  if (!session) { quitarChat(); return pantallaIngreso(raiz, mostrar); }

  const datos = await misDatos(session.user.id);
  if (datos.error) {
    raiz.innerHTML = `<section class="tarjeta"><p class="error">${h(datos.error)}</p></section>`;
    return;
  }
  if (debeCambiarClave(session)) {
    quitarChat();
    return pantallaCambiarClave(raiz, { legajo: datos.legajo, obligatorio: true }, mostrar);
  }
  // Chatbot (sin IA): abre clases y lleva a secciones del inicio.
  iniciarChat(datos.perfil.rol === 'alumno' ? 'alumno' : 'docente', {
    abrirClase: (id) => { pantallaClaseAlumno(raiz, id, mostrar); window.scrollTo(0, 0); },
    irAInicio: async (selector, despues) => {
      if (!document.querySelector('#mis-clases, #calendario, .lista')) await mostrar();
      const el = await esperar(selector);
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (despues) { await esperar('#nueva-consulta, #cambiar, #mis-clases .cuatri, #mis-clases .lista'); await despues(); }
    },
    // Docente: cursos y abrir uno directo en una pestaña (clases, alumnos, notas, consultas)
    cursos: (datos.dictados ?? []).map((d) => `${d.cursos?.nombre ?? ''}`),
    esAdmin: Boolean(datos.esAdmin),
    abrirCurso: async (i, pestania) => {
      const d = datos.dictados[i];
      await pantallaCurso(raiz, { dictadoId: d.id, curso: d.cursos, materia: d.materias?.nombre, esAdmin: datos.esAdmin }, mostrar);
      const t = await esperar(`#tab-${pestania}`);
      if (t && t.getAttribute('aria-selected') !== 'true') t.click();
      window.scrollTo(0, 0);
    },
  });
  pantallaInicio(raiz, datos, {
    alCambiarClave: () => pantallaCambiarClave(raiz, { legajo: datos.legajo, obligatorio: false }, mostrar),
    alAbrirCurso: (d) => pantallaCurso(raiz, { dictadoId: d.id, curso: d.cursos, materia: d.materias?.nombre, esAdmin: datos.esAdmin }, mostrar),
    alAbrirClase: (id) => pantallaClaseAlumno(raiz, id, mostrar),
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
