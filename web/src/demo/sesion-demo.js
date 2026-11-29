// MODO DEMOSTRACIÓN: reemplaza a sesion.js con datos ficticios en memoria.
// No se conecta a Supabase. Solo para mostrar la interfaz (vista previa privada).
import { DOMINIO_ALUMNOS } from '../config.js';

const USUARIOS = {
  [`203001@${DOMINIO_ALUMNOS}`]: {
    id: 'a-1', clave: 'Inicial23', debe: true,
    perfil: { nombre: 'Ana', apellido: 'Ficticia', rol: 'alumno' }, legajo: '203001', cursoId: 1,
    curso: '4.° año 2027', materias: ['Economía'],
  },
  [`202801@${DOMINIO_ALUMNOS}`]: {
    id: 'a-2', clave: 'Mandioca28', debe: false,
    perfil: { nombre: 'Bruno', apellido: 'Ficticio', rol: 'alumno' }, legajo: '202801', cursoId: 3,
    curso: '6.° año 2027', materias: ['Comercialización de Productos Agropecuarios'],
  },
  'docente@demo': {
    id: 'd-1', clave: 'Docente2027', debe: false,
    perfil: { nombre: 'Sebastián', apellido: 'Custidiano', rol: 'docente' },
    dictados: [
      ['4.° año 2027', 'Economía'], ['5.° año 2027', 'Derecho del Trabajador y de la Seguridad Social'],
      ['6.° año 2027', 'Comercialización de Productos Agropecuarios'],
      ['7.° año 2027', 'Economía Agropecuaria Solidaria, Sociocomunitaria y Desarrollo Local'],
    ].map(([c, m], i) => ({ id: i + 1, cursos: { id: i + 1, nombre: c }, materias: { nombre: m } })),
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
    USUARIOS[`${legajo}@${DOMINIO_ALUMNOS}`] = { id: 'a-' + legajo, clave, debe: true, perfil: { nombre, apellido, rol: 'alumno' }, legajo, cursoId, curso: ['4.° año 2027', '5.° año 2027', '6.° año 2027', '7.° año 2027'][cursoId - 1], materias: [] };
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


// =================== Etapa 2a (demo) ===================
const dias = (n) => new Date(Date.now() + n * 86400000).toISOString();
let sec = 100;
const CLASES = [
  {
    id: 1, dictado_id: 1, numero: 1, fecha: dias(-2).slice(0, 10), titulo: 'Oferta y demanda de la mandarina', tema: 'Mercado',
    objetivos: '- Reconocer qué mueve el precio de la mandarina en la feria de Saladas.\n- Dibujar oferta y demanda en un gráfico simple.',
    contenido: '## Lectura compartida\nCuando en junio llega la cosecha de mandarina, en la feria hay **muchos cajones** y el precio baja. En diciembre casi no hay fruta y el que tiene cobra más.\n\n## Para pensar\n- ¿Quién decide el precio?\n- ¿Qué pasa si llueve una semana seguida?',
    estado: 'publicada',
    recursos: [{ id: 1, tipo: 'apunte', titulo: 'Apunte · Oferta y demanda', ruta: 'demo-apunte', peso: 820000, orden: 1 },
               { id: 2, tipo: 'guia_docente', titulo: 'Guía docente · Clase 1', ruta: 'demo-guia', peso: 640000, orden: 2 }],
    actividades: [{ id: 11, titulo: 'Tarea para la carpeta', consigna: 'Copiá en tu carpeta el cuadro de precios de la feria y **dibujá** la curva de oferta y la de demanda. Marcá el punto de equilibrio.', vence_en: dias(5), fotos_max: 3, orden: 1, entregas: {} }],
  },
  { id: 2, dictado_id: 1, numero: 2, fecha: null, titulo: 'Controles de precios', tema: 'Mercado', objetivos: '', contenido: 'Borrador de la clase 2.', estado: 'borrador', recursos: [],
    actividades: [{ id: 12, titulo: 'Tarea para la carpeta', consigna: 'Buscá un ejemplo de precio máximo en tu comunidad.', vence_en: null, fotos_max: 2, orden: 1, entregas: {} }] },
  { id: 3, dictado_id: 3, numero: 1, fecha: dias(-9).slice(0, 10), titulo: 'La cadena citrícola', tema: 'Cadena de valor', objetivos: '- Identificar los eslabones de la cadena.', contenido: 'Del productor al consumidor hay varios pasos.', estado: 'publicada', recursos: [],
    actividades: [{ id: 13, titulo: 'Tarea para la carpeta', consigna: 'Dibujá la cadena citrícola con 5 eslabones.', vence_en: dias(-3), fotos_max: 3, orden: 1,
      entregas: { '202801': { id: 900, estado: 'visada', entregada_en: dias(-4), fuera_de_termino: false, comentario_alumno: 'Lo hice con mi papá.', entrega_fotos: [], devoluciones: [{ resultado: 'visada', comentario: 'Muy prolijo, Bruno.', fecha: dias(-2) }] } } }] },
];
const cursoDeDictado = (d) => d; // en la demo, dictado i = curso i
const actividadPorId = (id) => CLASES.flatMap((c) => c.actividades.map((a) => [c, a])).find(([, a]) => a.id === id);
const entregaPorId = (id) => { for (const c of CLASES) for (const a of c.actividades) for (const [leg, e] of Object.entries(a.entregas)) if (e.id === id) return [c, a, leg, e]; return []; };
const visibleAlumno = (c) => c.estado === 'publicada' && cursoDeDictado(c.dictado_id) === actual?.cursoId;
const espera = (ms = 250) => new Promise((r) => setTimeout(r, ms));
const vista = (c, legajo) => ({
  ...c, recursos: c.recursos.filter((r) => !legajo || r.tipo !== 'guia_docente'),
  actividades: c.actividades.map((a) => ({ ...a, entregas: legajo ? (a.entregas[legajo] ? [a.entregas[legajo]] : []) : Object.values(a.entregas) })),
});

export async function clasesAlumno() {
  await espera();
  return { clases: CLASES.filter(visibleAlumno).map((c) => vista(c, actual.legajo)).sort((a, b) => b.numero - a.numero) };
}
export async function claseCompleta(id) {
  await espera();
  const c = CLASES.find((x) => x.id === id);
  if (!c) return { error: 'No se pudo abrir la clase.' };
  if (actual.perfil.rol === 'alumno') return visibleAlumno(c) ? { clase: vista(c, actual.legajo) } : { error: 'No se pudo abrir la clase.' };
  return { clase: vista(c, null) };
}
export async function urlsFirmadas(_bucket, rutas) { return Object.fromEntries(rutas.map((r) => [r, r.startsWith('blob:') ? r : '#'])); }
export async function abrirEntrega(actividadId) {
  const [, a] = actividadPorId(actividadId);
  a.entregas[actual.legajo] ??= { id: ++sec, estado: 'borrador', entregada_en: null, fuera_de_termino: false, comentario_alumno: null, entrega_fotos: [], devoluciones: [] };
  return { data: a.entregas[actual.legajo].id };
}
export async function subirFoto(entregaId, archivo) {
  const { comprimirImagen } = await import('../util.js');
  let blob; try { blob = await comprimirImagen(archivo); } catch { return { error: 'No se pudo leer la foto. Probá con otra.' }; }
  const [, a, , e] = entregaPorId(entregaId);
  if (e.entrega_fotos.length >= a.fotos_max) return { error: `Ya subiste el máximo de ${a.fotos_max} fotos` };
  e.entrega_fotos.push({ id: ++sec, ruta: URL.createObjectURL(blob) });
  return { data: sec };
}
export async function quitarFoto(fotoId) {
  for (const c of CLASES) for (const a of c.actividades) for (const e of Object.values(a.entregas)) {
    const i = e.entrega_fotos.findIndex((f) => f.id === fotoId);
    if (i >= 0) { e.entrega_fotos.splice(i, 1); return { data: 'ok' }; }
  }
  return { error: 'La foto no se puede quitar' };
}
export async function entregarTarea(entregaId, comentario) {
  await espera();
  const [, a, , e] = entregaPorId(entregaId);
  if (!e.entrega_fotos.length) return { error: 'Para entregar tenés que subir al menos una foto de tu carpeta' };
  Object.assign(e, { estado: 'entregada', entregada_en: new Date().toISOString(), comentario_alumno: comentario || null,
    fuera_de_termino: Boolean(a.vence_en && new Date(a.vence_en) < new Date()) });
  return { data: e.entregada_en };
}
export async function clasesDelDictado(dictadoId) {
  await espera();
  return { clases: CLASES.filter((c) => c.dictado_id === dictadoId).map((c) => vista(c, null)).sort((a, b) => b.numero - a.numero) };
}
export async function publicarClase(id, publicar) { CLASES.find((c) => c.id === id).estado = publicar ? 'publicada' : 'borrador'; return {}; }
export async function subirMaterial(clase, archivo, tipo) {
  await espera(400);
  CLASES.find((c) => c.id === clase.id).recursos.push({ id: ++sec, tipo, titulo: archivo.name.replace(/\.[^.]+$/, ''), ruta: URL.createObjectURL(archivo), peso: archivo.size, orden: sec });
  return {};
}
export async function quitarMaterial(recurso) {
  for (const c of CLASES) { const i = c.recursos.findIndex((r) => r.id === recurso.id); if (i >= 0) c.recursos.splice(i, 1); }
  return {};
}
export async function entregasDeActividad(actividadId) {
  const [, a] = actividadPorId(actividadId);
  return { entregas: Object.entries(a.entregas).map(([legajo, e]) => ({ ...e, alumnos: { legajo } })) };
}
export async function devolverEntrega(entregaId, resultado, comentario) {
  await espera();
  const [, , , e] = entregaPorId(entregaId);
  if (e.estado !== 'entregada') return { error: 'Solo se corrigen entregas que el alumno ya entregó' };
  e.devoluciones.push({ resultado, comentario: comentario || null, fecha: new Date().toISOString() });
  e.estado = resultado;
  return { data: 1 };
}

// =================== Foto de perfil (demo) ===================
export async function subirFotoPerfil(archivo) {
  const { miniaturaCuadrada } = await import('../util.js');
  let blob; try { blob = await miniaturaCuadrada(archivo); } catch { return { error: 'No se pudo leer la foto. Probá con otra.' }; }
  const url = URL.createObjectURL(blob);
  actual.perfil.foto_ruta = url;
  Object.values(ALUMNOS).flat().filter((a) => a.legajo === actual.legajo).forEach((a) => (a.foto_ruta = url));
  return { ruta: url };
}
export async function quitarFotoPerfil() {
  actual.perfil.foto_ruta = null;
  Object.values(ALUMNOS).flat().filter((a) => a.legajo === actual.legajo).forEach((a) => (a.foto_ruta = null));
  return { data: null };
}
export function limpiarFotosBajas() {}
