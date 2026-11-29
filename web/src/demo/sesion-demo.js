// MODO DEMOSTRACIÓN: reemplaza a sesion.js con datos ficticios en memoria.
// No se conecta a Supabase. Solo para mostrar la interfaz (vista previa privada).
import { DOMINIO_ALUMNOS } from '../config.js';

const USUARIOS = {
  [`203001@${DOMINIO_ALUMNOS}`]: {
    id: 'a-1', clave: 'Inicial23', debe: true,
    perfil: { nombre: 'Ana', apellido: 'Ficticia', rol: 'alumno' }, legajo: '203001',
    curso: '4.° año 2027', materias: ['Economía'],
  },
  [`202801@${DOMINIO_ALUMNOS}`]: {
    id: 'a-2', clave: 'Mandioca28', debe: false,
    perfil: { nombre: 'Bruno', apellido: 'Ficticio', rol: 'alumno' }, legajo: '202801',
    curso: '6.° año 2027', materias: ['Comercialización de Productos Agropecuarios'],
  },
  'docente@demo': {
    id: 'd-1', clave: 'Docente2027', debe: false,
    perfil: { nombre: 'Sebastián', apellido: 'Custidiano', rol: 'docente' },
    dictados: [
      ['4.° año 2027', 'Economía'], ['5.° año 2027', 'Derecho del Trabajador y de la Seguridad Social'],
      ['6.° año 2027', 'Comercialización de Productos Agropecuarios'],
      ['7.° año 2027', 'Economía Agropecuaria Solidaria, Sociocomunitaria y Desarrollo Local'],
    ].map(([c, m]) => ({ cursos: { nombre: c }, materias: { nombre: m } })),
  },
};

let actual = null;
const escuchas = [];
const guardar = () => { try { sessionStorage.setItem('aula-demo', actual ? actual.email : ''); } catch { /* sin almacenamiento */ } };
try { const e = sessionStorage.getItem('aula-demo'); if (e && USUARIOS[e]) actual = { ...USUARIOS[e], email: e }; } catch { /* sin almacenamiento */ }

const sesionDe = (u) => u && { user: { id: u.id, email: u.email, app_metadata: { debe_cambiar_clave: u.debe } } };

export const sb = {
  auth: {
    getSession: async () => ({ data: { session: sesionDe(actual) } }),
    onAuthStateChange: (fn) => { escuchas.push(fn); return { data: { subscription: { unsubscribe() {} } } }; },
  },
};

export function usuarioAEmail(usuario) {
  const u = usuario.trim().toLowerCase();
  if (u.includes('@')) return u;
  if (/^\d{6}$/.test(u)) return `${u}@${DOMINIO_ALUMNOS}`;
  return null;
}

export async function entrar(usuario, clave) {
  const email = usuarioAEmail(usuario);
  if (!email) return { error: 'El usuario es tu legajo: 6 números, por ejemplo 203001.' };
  await new Promise((r) => setTimeout(r, 300));
  const u = USUARIOS[email];
  if (!u || u.clave !== clave) return { error: 'Usuario o clave incorrectos.' };
  actual = { ...u, email }; guardar();
  return {};
}

export async function salir() { actual = null; guardar(); escuchas.forEach((f) => f('SIGNED_OUT')); }

export function debeCambiarClave(sesion) { return Boolean(sesion?.user?.app_metadata?.debe_cambiar_clave); }

export function problemaClave(nueva, repetida, legajo) {
  if (nueva.length < 8) return 'Tiene que tener al menos 8 caracteres.';
  if (/^\d+$/.test(nueva)) return 'No puede ser solo números.';
  if (legajo && nueva.includes(legajo)) return 'No puede contener tu legajo.';
  if (nueva !== repetida) return 'Las dos claves no coinciden.';
  return null;
}

export async function cambiarClave(nueva) {
  await new Promise((r) => setTimeout(r, 300));
  if (!actual) return { error: 'Sesión vencida: volvé a entrar' };
  USUARIOS[actual.email].clave = nueva; USUARIOS[actual.email].debe = false;
  actual.debe = false; actual.clave = nueva;
  return { ok: true };
}

export async function misDatos() {
  if (!actual) return { error: 'Sin sesión' };
  if (actual.perfil.rol === 'alumno') {
    return { perfil: actual.perfil, legajo: actual.legajo, curso: actual.curso, materias: actual.materias };
  }
  return { perfil: actual.perfil, dictados: actual.dictados };
}
