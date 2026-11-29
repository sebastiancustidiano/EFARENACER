import '@fontsource/rubik-dirt/latin-400.css';
import '@fontsource/oswald/latin-500.css';
import '@fontsource/oswald/latin-700.css';
import './estilos.css';
import { sb, salir, debeCambiarClave, misDatos, sesionVigente } from './sesion.js';
import { pantallaIngreso } from './pantallas/ingreso.js';
import { pantallaCambiarClave } from './pantallas/cambiar-clave.js';
import { pantallaInicio } from './pantallas/inicio.js';
import { pantallaCurso } from './pantallas/curso.js';
import { pantallaClaseAlumno } from './pantallas/clase-alumno.js';
import { h } from './util.js';
import { prepararInstalacion } from './instalar.js';

prepararInstalacion();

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
  if (!session) return pantallaIngreso(raiz, mostrar);

  const datos = await misDatos(session.user.id);
  if (datos.error) {
    raiz.innerHTML = `<section class="tarjeta"><p class="error">${h(datos.error)}</p></section>`;
    return;
  }
  if (debeCambiarClave(session)) {
    return pantallaCambiarClave(raiz, { legajo: datos.legajo, obligatorio: true }, mostrar);
  }
  pantallaInicio(raiz, datos, {
    alCambiarClave: () => pantallaCambiarClave(raiz, { legajo: datos.legajo, obligatorio: false }, mostrar),
    alAbrirCurso: (d) => pantallaCurso(raiz, { dictadoId: d.id, curso: d.cursos, materia: d.materias?.nombre, esAdmin: datos.esAdmin }, mostrar),
    alAbrirClase: (id) => pantallaClaseAlumno(raiz, id, mostrar),
  });
}

sb.auth.onAuthStateChange((evento) => { if (evento === 'SIGNED_OUT') mostrar(); });
mostrar();
