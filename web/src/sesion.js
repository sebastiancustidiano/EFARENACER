import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_CLAVE_PUBLICA, DOMINIO_ALUMNOS } from './config.js';

export const sb = createClient(SUPABASE_URL, SUPABASE_CLAVE_PUBLICA, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'aula-efa-sesion' },
});

// Alumno: escribe su legajo (6 dígitos). Docente: escribe su email.
export function usuarioAEmail(usuario) {
  const u = usuario.trim().toLowerCase();
  if (u.includes('@')) return u;
  if (/^\d{6}$/.test(u)) return `${u}@${DOMINIO_ALUMNOS}`;
  return null;
}

export async function entrar(usuario, clave) {
  const email = usuarioAEmail(usuario);
  if (!email) return { error: 'El usuario es tu legajo: 6 números, por ejemplo 203001.' };
  const { error } = await sb.auth.signInWithPassword({ email, password: clave });
  if (!error) return {};
  if (/invalid/i.test(error.message)) return { error: 'Usuario o clave incorrectos.' };
  if (/fetch|network/i.test(error.message)) return { error: 'Sin conexión. Probá de nuevo cuando tengas señal.' };
  return { error: 'No se pudo entrar. Avisale al profe en clase.' };
}

export async function salir() {
  await sb.auth.signOut();
}

export function debeCambiarClave(sesion) {
  return Boolean(sesion?.user?.app_metadata?.debe_cambiar_clave);
}

// Valida en el navegador lo mismo que valida el servidor (cambiar-clave), para avisar antes.
export function problemaClave(nueva, repetida, legajo) {
  if (nueva.length < 8) return 'Tiene que tener al menos 8 caracteres.';
  if (/^\d+$/.test(nueva)) return 'No puede ser solo números.';
  if (legajo && nueva.includes(legajo)) return 'No puede contener tu legajo.';
  if (nueva !== repetida) return 'Las dos claves no coinciden.';
  return null;
}

export async function cambiarClave(nueva) {
  const { data, error } = await sb.functions.invoke('cambiar-clave', { body: { clave_nueva: nueva } });
  if (error) {
    let msg = 'No se pudo cambiar la clave. Probá de nuevo.';
    try { msg = (await error.context.json()).error ?? msg; } catch { /* sin detalle */ }
    return { error: msg };
  }
  // Al cambiar la clave, Supabase cierra todas las sesiones del usuario:
  // se vuelve a entrar con la clave nueva para obtener una sesión válida (con la marca ya apagada).
  const { data: { session } } = await sb.auth.getSession();
  const email = session?.user?.email;
  await sb.auth.signOut({ scope: 'local' });
  if (email) {
    const { error: e2 } = await sb.auth.signInWithPassword({ email, password: nueva });
    if (e2) return { error: 'La clave se cambió. Volvé a entrar con la clave nueva.', salir: true };
  }
  return data;
}

// Comprueba con el servidor que la sesión siga viva (puede haberse cerrado por un reinicio de clave).
export async function sesionVigente() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return null;
  const { error } = await sb.auth.getUser();
  if (error && /session|jwt|token|403|401/i.test(error.message + (error.status ?? ''))) {
    await sb.auth.signOut({ scope: 'local' });
    return null;
  }
  return session; // sin conexión: se sigue con la sesión guardada
}

// Datos del usuario logueado. RLS garantiza que solo vuelva lo suyo.
export async function misDatos(userId) {
  const { data: perfil, error } = await sb.from('perfiles').select('nombre, apellido, rol').eq('user_id', userId).maybeSingle();
  if (error || !perfil) return { error: 'No encontramos tu perfil. Avisale al profe.' };
  if (perfil.rol === 'alumno') {
    const { data: al } = await sb.from('alumnos').select('legajo').eq('user_id', userId).maybeSingle();
    const { data: ins } = await sb
      .from('inscripciones')
      .select('estado, cursos(nombre, dictados(materias(nombre)), ciclos_lectivos(anio))')
      .order('fecha_alta', { ascending: false });
    const actual = (ins ?? []).find((i) => i.estado === 'regular') ?? (ins ?? [])[0];
    return {
      perfil, legajo: al?.legajo,
      curso: actual?.cursos?.nombre,
      materias: (actual?.cursos?.dictados ?? []).map((d) => d.materias?.nombre).filter(Boolean),
    };
  }
  const { data: dictados } = await sb
    .from('dictados')
    .select('cursos(id, nombre, anio_curso), materias(nombre)')
    .order('id');
  const { data: doc } = await sb.from('docentes').select('es_admin').eq('user_id', userId).maybeSingle();
  return { perfil, esAdmin: Boolean(doc?.es_admin), dictados: dictados ?? [] };
}

// Alumnos inscriptos en un curso (RLS: el admin ve todos; el docente, los de sus cursos).
export async function alumnosDelCurso(cursoId) {
  const { data, error } = await sb
    .from('inscripciones')
    .select('estado, alumnos(id, legajo, activo, perfiles(nombre, apellido))')
    .eq('curso_id', cursoId);
  if (error) return { error: 'No se pudo leer la lista de alumnos.' };
  const lista = (data ?? []).map((i) => ({
    legajo: i.alumnos?.legajo, activo: i.alumnos?.activo, estado: i.estado,
    nombre: i.alumnos?.perfiles?.nombre, apellido: i.alumnos?.perfiles?.apellido,
  }));
  lista.sort((a, b) => (a.apellido + a.nombre).localeCompare(b.apellido + b.nombre, 'es'));
  return { lista };
}

async function llamarAdmin(cuerpo) {
  const { data, error } = await sb.functions.invoke('admin-usuarios', { body: cuerpo });
  if (error) {
    let msg = 'No se pudo completar. Probá de nuevo.';
    try { msg = (await error.context.json()).error ?? msg; } catch { /* sin detalle */ }
    return { error: msg };
  }
  return data;
}

// Devuelve { creados: [{legajo, apellido, nombre, clave}], errores: [...] }. Las claves se muestran UNA vez.
export const altaAlumnos = (cursoId, alumnos) => llamarAdmin({ accion: 'alta_alumnos', curso_id: cursoId, alumnos });
export const resetearClave = (legajo) => llamarAdmin({ accion: 'resetear_clave', legajo });
