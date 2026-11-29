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
    ].map(([c, m], i) => ({ cursos: { id: i + 1, nombre: c }, materias: { nombre: m } })),
  },
};

// Alumnos ficticios por curso (id de curso 1 a 4 = 4.° a 7.°)
const ALUMNOS = {
  1: [{ legajo: '203001', apellido: 'Ficticia', nombre: 'Ana', activo: true }],
  2: [],
  3: [{ legajo: '202801', apellido: 'Ficticio', nombre: 'Bruno', activo: true }],
  4: [],
};
const EGRESO = { 1: 2030, 2: 2029, 3: 2028, 4: 2027 };
const ALFA = 'abcdefghjkmnpqrstuvwxyz23456789';
const claveDemo = () => Array.from({ length: 8 }, () => ALFA[Math.floor(Math.random() * ALFA.length)]).join('');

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

export async function sesionVigente() { return sesionDe(actual); }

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
  return { perfil: actual.perfil, esAdmin: true, dictados: actual.dictados };
}

export async function alumnosDelCurso(cursoId) {
  await new Promise((r) => setTimeout(r, 200));
  const lista = [...(ALUMNOS[cursoId] ?? [])];
  lista.sort((a, b) => (a.apellido + a.nombre).localeCompare(b.apellido + b.nombre, 'es'));
  return { lista };
}

export async function altaAlumnos(cursoId, alumnos) {
  await new Promise((r) => setTimeout(r, 500));
  const curso = ALUMNOS[cursoId] ??= [];
  const egreso = EGRESO[cursoId];
  const todos = Object.values(ALUMNOS).flat().filter((a) => a.legajo.startsWith(String(egreso)));
  let n = Math.max(0, ...todos.map((a) => Number(a.legajo.slice(4))));
  const creados = alumnos.map(({ apellido, nombre }) => {
    n += 1;
    const legajo = `${egreso}${String(n).padStart(2, '0')}`;
    const clave = claveDemo();
    curso.push({ legajo, apellido, nombre, activo: true });
    USUARIOS[`${legajo}@${DOMINIO_ALUMNOS}`] = { id: 'a-' + legajo, clave, debe: true, perfil: { nombre, apellido, rol: 'alumno' }, legajo, curso: ['4.° año 2027', '5.° año 2027', '6.° año 2027', '7.° año 2027'][cursoId - 1], materias: [] };
    return { legajo, apellido, nombre, clave };
  });
  return { creados, errores: [] };
}

export async function resetearClave(legajo) {
  await new Promise((r) => setTimeout(r, 300));
  const u = USUARIOS[`${legajo}@${DOMINIO_ALUMNOS}`];
  const clave = claveDemo();
  if (u) { u.clave = clave; u.debe = true; }
  return { legajo, clave };
}
