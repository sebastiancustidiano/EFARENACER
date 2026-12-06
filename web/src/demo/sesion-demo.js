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
  1: [{ id: 1, legajo: '203001', apellido: 'Ficticia', nombre: 'Ana', activo: true }, { id: 2, legajo: '203002', apellido: 'Ejemplo', nombre: 'Carlos', activo: true }],
  2: [],
  3: [{ id: 3, legajo: '202801', apellido: 'Ficticio', nombre: 'Bruno', activo: true }],
  4: [],
};
const EGRESO = { 1: 2030, 2: 2029, 3: 2028, 4: 2027 };
const ALFA = 'abcdefghjkmnpqrstuvwxyz23456789';
let sec2 = 50;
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
    return { perfil: actual.perfil, legajo: actual.legajo, curso: actual.curso, materias: actual.materias,
      dictados: [{ id: actual.cursoId, materia: actual.materias[0] }] };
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
    curso.push({ id: ++sec2, legajo, apellido, nombre, activo: true });
    USUARIOS[`${legajo}@${DOMINIO_ALUMNOS}`] = { id: 'a-' + legajo, clave, debe: true, perfil: { nombre, apellido, rol: 'alumno' }, legajo, cursoId, curso: ['4.° año 2027', '5.° año 2027', '6.° año 2027', '7.° año 2027'][cursoId - 1], materias: [] };
    return { legajo, apellido, nombre, clave };
  });
  return { creados, errores: [] };
}

const alumnoDemo = (id) => Object.values(ALUMNOS).flat().find((a) => a.id === id);
export async function corregirAlumno(id, apellido, nombre) {
  if (!apellido?.trim() || !nombre?.trim()) return { error: 'Escribí apellido y nombre' };
  Object.assign(alumnoDemo(id), { apellido: apellido.trim(), nombre: nombre.trim() }); return { data: null };
}
export async function bajaAlumno(id, baja) { alumnoDemo(id).activo = !baja; return { data: null }; }
export async function eliminarAlumnos(ids) {
  const eliminados = [], errores = [];
  for (const id of ids) {
    const a = alumnoDemo(id);
    if ((a.legajo === '203001' || a.legajo === '202801') && !MODO.prueba) { errores.push({ id, error: 'No se puede eliminar: tiene tareas iniciadas o entregadas (dalo de baja en su lugar)' }); continue; }
    for (const lista of Object.values(ALUMNOS)) { const i = lista.indexOf(a); if (i >= 0) lista.splice(i, 1); }
    eliminados.push(id);
  }
  return { eliminados, errores };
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
    recursos: [{ id: 1, tipo: 'apunte', titulo: 'Apunte · Oferta y demanda', ruta: 'demo-apunte.pdf', peso: 820000, orden: 1 },
               { id: 2, tipo: 'guia_docente', titulo: 'Guía docente · Clase 1', ruta: 'demo-guia.pdf', peso: 640000, orden: 2 },
               { id: 3, tipo: 'presentacion', titulo: 'Presentación · La feria', ruta: 'demo-presentacion.html', peso: 30000, orden: 3 }],
    actividades: [{ id: 11, tipo: 'tarea_carpeta', titulo: 'Tarea para la carpeta', consigna: 'Copiá en tu carpeta el cuadro de precios de la feria y **dibujá** la curva de oferta y la de demanda. Marcá el punto de equilibrio.', vence_en: dias(5), fotos_max: 3, orden: 1, entregas: {}, cuenta_nota: true, periodo_id: 1 },
      { id: 21, tipo: 'practica', titulo: '¿Entendiste oferta y demanda?', consigna: 'Respondé estas preguntas. Vale el mejor de tus intentos.', vence_en: dias(10), orden: 2, entregas: {},
        cuenta_nota: true, intentos_max: 3, mostrar_correccion: true, periodo_id: 1, intentos: [],
        items: [
          { id: 211, orden: 1, tipo: 'opcion', enunciado: 'En junio hay muchos cajones de mandarina en la feria. ¿Qué pasa con el precio?', opciones: ['Sube', 'Baja', 'No cambia'], puntaje: 1 },
          { id: 212, orden: 2, tipo: 'vf', enunciado: 'El punto de equilibrio es donde se cruzan la oferta y la demanda.', opciones: null, puntaje: 1 },
          { id: 213, orden: 3, tipo: 'corta', enunciado: 'Si llueve una semana y no se puede cosechar, la oferta…', opciones: null, puntaje: 1 },
        ] }],
  },
  { id: 2, dictado_id: 1, numero: 2, fecha: null, titulo: 'Controles de precios', tema: 'Mercado', objetivos: '', contenido: 'Borrador de la clase 2.', estado: 'borrador', recursos: [],
    actividades: [{ id: 12, titulo: 'Tarea para la carpeta', consigna: 'Buscá un ejemplo de precio máximo en tu comunidad.', vence_en: null, fotos_max: 2, orden: 1, entregas: {} }] },
  { id: 3, dictado_id: 3, numero: 1, fecha: dias(-9).slice(0, 10), titulo: 'La cadena citrícola', tema: 'Cadena de valor', objetivos: '- Identificar los eslabones de la cadena.', contenido: 'Del productor al consumidor hay varios pasos.', estado: 'publicada', recursos: [],
    actividades: [{ id: 13, titulo: 'Tarea para la carpeta', consigna: 'Dibujá la cadena citrícola con 5 eslabones.', vence_en: dias(-3), fotos_max: 3, orden: 1,
      entregas: { '202801': { id: 900, estado: 'visada', entregada_en: dias(-4), fuera_de_termino: false, comentario_alumno: 'Lo hice con mi papá.', entrega_fotos: [], devoluciones: [{ resultado: 'visada', comentario: 'Muy prolijo, Bruno.', fecha: dias(-2) }] } } }] },
];
const cursoDeDictado = (d) => d; // en la demo, dictado i = curso i
const actividadPorId = (id) => CLASES.flatMap((c) => c.actividades.map((a) => [c, a])).find(([, a]) => a.id === id) ?? [null, { entregas: {} }];
const entregaPorId = (id) => { for (const c of CLASES) for (const a of c.actividades) for (const [leg, e] of Object.entries(a.entregas)) if (e.id === id) return [c, a, leg, e]; return []; };
const abierta = (c) => c.estado === 'publicada' || (c.estado === 'programada' && new Date(c.desbloquear_el) <= new Date());
const visibleAlumno = (c) => abierta(c) && cursoDeDictado(c.dictado_id) === actual?.cursoId;
const espera = (ms = 250) => new Promise((r) => setTimeout(r, ms));
const vista = (c, legajo) => ({
  ...c, recursos: c.recursos.filter((r) => !legajo || r.tipo !== 'guia_docente'),
  actividades: c.actividades.map((a) => ({ ...a, entregas: legajo ? (a.entregas[legajo] ? [a.entregas[legajo]] : []) : Object.values(a.entregas),
    items: a.items ?? [], intentos: (a.intentos ?? []).filter((i) => !legajo || i.legajo === legajo) })),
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
// Como Supabase Storage, la presentación .html llega como texto plano.
const DEMO_HTML = '<!DOCTYPE html><html><body><h1 id="t">Presentación de prueba</h1><button onclick="document.getElementById(\'t\').textContent=\'Funciona\'">Tocá</button></body></html>';
export async function urlsFirmadas(_bucket, rutas) {
  return Object.fromEntries(rutas.map((r) => [r, r.startsWith('blob:') ? r : r.endsWith('.html') ? 'data:text/plain;charset=utf-8,' + encodeURIComponent(DEMO_HTML) : r.endsWith('.pdf') ? '/prueba.pdf' : '#']));
}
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
export async function publicarClase(id, publicar) { Object.assign(CLASES.find((c) => c.id === id), { estado: publicar ? 'publicada' : 'borrador', desbloquear_el: null }); return {}; }
export async function subirMaterial(clase, archivo, tipo) {
  await espera(400);
  CLASES.find((c) => c.id === clase.id).recursos.push({ id: ++sec, tipo, titulo: archivo.name.replace(/\.[^.]+$/, ''), ruta: URL.createObjectURL(archivo), peso: archivo.size, orden: sec });
  return {};
}
export async function agregarVideo(clase, url, titulo) {
  const { idYoutube } = await import('../util.js');
  const id = idYoutube(url);
  if (!id) return { error: 'Ese link no es de un video de YouTube. Copialo desde el botón Compartir del video.' };
  CLASES.find((c) => c.id === clase.id).recursos.push({ id: ++sec, tipo: 'video', titulo: (titulo || '').trim() || 'Video de la clase', ruta: `https://www.youtube.com/watch?v=${id}&clase=${clase.id}`, peso: 0, orden: sec });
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
export async function devolverEntrega(entregaId, resultado, comentario, nota = null) {
  await espera();
  const [, a, , e] = entregaPorId(entregaId);
  if (e.estado !== 'entregada') return { error: 'Solo se corrigen entregas que el alumno ya entregó' };
  if (resultado === 'visada' && a?.cuenta_nota && nota == null) return { error: 'Este trabajo cuenta para la nota: poné una nota de 1 a 10 para visarlo' };
  e.devoluciones.push({ resultado, comentario: comentario || null, fecha: new Date().toISOString(), nota: resultado === 'visada' ? nota : null });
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


// =================== Práctica y notas (demo) ===================
const CLAVES = {
  211: { correcta: 1, explicacion: 'Con mucha oferta, los vendedores bajan el precio para vender todo.' },
  212: { correcta: true, explicacion: 'Ahí la cantidad que se ofrece es igual a la que se pide.' },
  213: { correcta: ['baja', 'disminuye', 'se reduce'], explicacion: 'Hay menos fruta para vender: la oferta baja.' },
};
const normalizar = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const PERIODOS = [{ id: 1, orden: 1, nombre: '1.er cuatrimestre' }, { id: 2, orden: 2, nombre: '2.° cuatrimestre' }];
const NP = {}, TRAB = [], NT = {}, EXF = {}, PUB = {};
let idt = 500;

export async function rendirPractica(actividadId, respuestas) {
  await espera(300);
  const [, a] = actividadPorId(actividadId);
  const mios = a.intentos.filter((i) => i.legajo === actual.legajo);
  if (a.intentos_max && mios.length >= a.intentos_max) return { error: `Ya usaste los ${a.intentos_max} intentos de esta práctica` };
  let p = 0, max = 0;
  const detalle = a.items.map((it) => {
    const k = CLAVES[it.id]; const v = respuestas[it.id];
    const ok = it.tipo === 'corta' ? k.correcta.some((r) => normalizar(r) === normalizar(v)) : v === k.correcta;
    max += it.puntaje; if (ok) p += it.puntaje;
    return { item_id: it.id, valor: v, correcta: ok, respuesta_correcta: a.mostrar_correccion ? (it.tipo === 'corta' ? k.correcta[0] : k.correcta) : null, explicacion: a.mostrar_correccion ? k.explicacion : null };
  });
  const nota = Math.max(1, Math.round(1000 * p / max) / 100);
  const intento = { id: ++idt, numero: mios.length + 1, nota, entregado_en: new Date().toISOString(), legajo: actual.legajo, alumno_id: alumnoIdDe(actual.legajo), detalle };
  a.intentos.push(intento);
  return { data: { intento_id: intento.id, numero: intento.numero, puntaje: p, puntaje_max: max, nota, quedan: a.intentos_max ? a.intentos_max - mios.length - 1 : null, detalle: detalle.map(({ valor, ...d }) => d) } };
}
export async function detalleIntento(id) {
  for (const c of CLASES) for (const a of c.actividades) for (const i of a.intentos ?? []) if (i.id === id) return { data: { ...i } };
  return { error: 'Intento no disponible' };
}
export async function clavesDePractica(ids) { return Object.fromEntries(ids.filter((i) => CLAVES[i]).map((i) => [i, { item_id: i, ...CLAVES[i] }])); }

const alumnoIdDe = (legajo) => Object.values(ALUMNOS).flat().find((a) => a.legajo === legajo)?.id;
export async function periodosDelDictado() { return PERIODOS; }
function calcular(d, p) {
  const acts = CLASES.filter((c) => c.dictado_id === d && c.estado === 'publicada').flatMap((c) => c.actividades.map((a) => ({ ...a, clase: c.numero })));
  const tareas = acts.filter((a) => a.tipo !== 'practica' && p === 1);
  const practicas = acts.filter((a) => a.tipo === 'practica' && a.cuenta_nota && a.periodo_id === p);
  const conNota = acts.filter((a) => a.tipo !== 'practica' && a.cuenta_nota && a.periodo_id === p);
  return (ALUMNOS[d] ?? []).filter((a) => a.activo).map((al) => {
    const np = NP[`${d}-${p}-${al.id}`] ?? {};
    const visadas = tareas.filter((t) => t.entregas[al.legajo]?.estado === 'visada').length;
    const carpetas = conNota.map((a) => { const e = a.entregas[al.legajo]; const dv = e?.estado === 'visada' ? e.devoluciones.at(-1) : null; return { titulo: a.titulo, tipo: 'carpeta', nota: dv?.nota ?? null, clase: a.clase }; }).filter((x) => x.nota != null);
    const otros = [
      ...TRAB.filter((t) => t.d === d && t.p === p && !t.baja).map((t) => ({ titulo: t.titulo, tipo: 'trabajo', nota: NT[`${t.id}-${al.id}`], clase: null })).filter((x) => x.nota != null),
      ...practicas.map((a) => ({ titulo: a.titulo, tipo: a.intentos_max == null ? 'autoevaluacion' : 'practica', clase: a.clase, nota: Math.max(...a.intentos.filter((i) => i.legajo === al.legajo).map((i) => i.nota)) })).filter((x) => Number.isFinite(x.nota)),
    ];
    const prom = (xs) => (xs.length ? Math.round(100 * xs.reduce((s, x) => s + Number(x.nota), 0) / xs.length) / 100 : null);
    const carpeta_auto = prom(carpetas);
    const carpeta = np.car ?? carpeta_auto;
    const trabajo = prom(otros);
    const nota = carpeta != null && np.examen != null && trabajo != null ? Math.round(100 * (carpeta + np.examen + trabajo) / 3) / 100 : null;
    return { alumno_id: al.id, legajo: al.legajo, apellido: al.apellido, nombre: al.nombre, foto_ruta: al.foto_ruta ?? null,
      tareas_total: tareas.length, tareas_visadas: visadas, tareas_con_nota: carpetas.length, carpeta_auto, carpeta_manual: np.car ?? null,
      carpeta, examen: np.examen ?? null, trabajo, trabajos: [...otros, ...carpetas], nota,
      promedio: nota == null ? null : Math.floor(nota + 0.5), observacion: np.obs ?? null };
  });
}
export async function planillaPeriodo(d, p) { await espera(); return { filas: calcular(d, p) }; }
export async function planillaAnual(d) {
  await espera();
  const a = calcular(d, 1), b = calcular(d, 2);
  return { filas: a.map((x) => { const y = b.find((z) => z.alumno_id === x.alumno_id);
    const pt = x.promedio != null && y?.promedio != null ? (x.promedio + y.promedio) / 2 : null;
    return { alumno_id: x.alumno_id, legajo: x.legajo, apellido: x.apellido, nombre: x.nombre, prom1: x.promedio, prom2: y?.promedio ?? null,
      promedio_terminos: pt, llega: pt == null ? null : pt >= 7, diciembre: EXF[`${d}-${x.alumno_id}-diciembre`] ?? null, marzo: EXF[`${d}-${x.alumno_id}-marzo`] ?? null }; }) };
}
export async function trabajosDelPeriodo(d, p) {
  const t = TRAB.filter((x) => x.d === d && x.p === p && !x.baja);
  return { trabajos: t.map(({ id, titulo }) => ({ id, titulo })), notas: Object.fromEntries(Object.entries(NT)) };
}
export async function estaPublicado(d, p) { return Boolean(PUB[`${d}-${p}`]); }
export async function guardarNotaPeriodo(d, p, alumno, car, examen, obs) {
  if (car != null && (car < 1 || car > 10)) return { error: 'Carpeta: la nota va de 1 a 10' };
  NP[`${d}-${p}-${alumno}`] = { car, examen, obs }; return { data: 1 };
}
export async function crearTrabajo(d, p, titulo) { if (TRAB.some((y) => !y.baja && y.d === d && y.p === p && y.titulo.toLowerCase() === titulo.toLowerCase())) return { error: "Ya hay un trabajo con ese nombre en este cuatrimestre" }; TRAB.push({ id: ++idt, d, p, titulo }); return { data: idt }; }
export async function renombrarTrabajo(t, titulo) {
  const x = TRAB.find((y) => y.id === t && !y.baja); titulo = (titulo ?? '').trim();
  if (!titulo) return { error: 'Escribí un nombre para el trabajo' };
  if (TRAB.some((y) => y !== x && !y.baja && y.d === x.d && y.p === x.p && y.titulo.toLowerCase() === titulo.toLowerCase())) return { error: 'Ya hay un trabajo con ese nombre en este cuatrimestre' };
  x.titulo = titulo; return { data: null };
}
export async function eliminarTrabajo(t) { TRAB.find((y) => y.id === t).baja = true; return { data: null }; }
export async function guardarNotaTrabajo(t, alumno, nota) { NT[`${t}-${alumno}`] = nota; return { data: 1 }; }
export async function guardarExamenFinal(d, alumno, inst, nota) { EXF[`${d}-${alumno}-${inst}`] = nota; return { data: 1 }; }
export async function publicarNotas(d, p, pub) { PUB[`${d}-${p}`] = pub; return { data: null }; }
export async function misTrabajos() {
  const d = actual.cursoId; const id = alumnoIdDe(actual.legajo);
  const lista = [];
  for (const p of PERIODOS) {
    const f = calcular(d, p.id).find((x) => x.alumno_id === id);
    for (const t of f?.trabajos ?? []) lista.push({ materia: 'Economía', periodo_id: p.id, periodo: p.nombre, periodo_orden: p.orden, clase_numero: t.clase ?? null, titulo: t.titulo, tipo: t.tipo ?? 'trabajo', nota: t.nota });
  }
  return { lista };
}
export async function misNotas() {
  const d = actual.cursoId; const id = alumnoIdDe(actual.legajo);
  return { notas: PERIODOS.filter((p) => PUB[`${d}-${p.id}`]).map((p) => {
    const f = calcular(d, p.id).find((x) => x.alumno_id === id) ?? {};
    return { materia: 'Economía', periodo: p.nombre, orden: p.orden, carpeta: f.carpeta, examen: f.examen, trabajo: f.trabajo, trabajos: f.trabajos, nota: f.nota, promedio: f.promedio };
  }) };
}

// ── Encuentros y desbloqueo programado (demo) ──
const hoy = new Date(); const iso = (d) => d.toISOString().slice(0, 10);
const masDias = (n) => { const d = new Date(hoy); d.setDate(d.getDate() + n); return iso(d); };
const ENC = [-14, -7, 7, 14, 35, 42].map((n, i) => ({ id: i + 1, fecha: masDias(n), es_examen: n === 35 }));
let idEnc = 50;
export async function encuentros() { await espera(100); return { lista: [...ENC].sort((a, b) => a.fecha.localeCompare(b.fecha)) }; }
export async function agregarEncuentro(fecha) {
  if (ENC.some((e) => e.fecha === fecha)) return { error: 'Ese encuentro ya está cargado' };
  ENC.push({ id: ++idEnc, fecha }); return { data: idEnc };
}
export async function moverEncuentro(id, fecha) {
  const e = ENC.find((x) => x.id === id); if (e.fecha === fecha) return { data: 0 };
  if (ENC.some((x) => x.fecha === fecha)) return { error: 'Ya hay un encuentro cargado en esa fecha' };
  let n = 0;
  for (const c of CLASES) if (c.estado === 'programada' && c.fecha === e.fecha) { Object.assign(c, { fecha, desbloquear_el: `${fecha}T09:00:00.000Z` }); n++; }
  for (const c of CLASES) for (const a of c.actividades) if (a.vence_en?.startsWith(e.fecha)) a.vence_en = `${fecha}T06:00:00-03:00`;
  e.fecha = fecha; return { data: n };
}
export async function fijarFechaClase(id, fecha) { CLASES.find((c) => c.id === id).fecha = fecha || null; return {}; }
export async function quitarEncuentro(id) { ENC.splice(ENC.findIndex((e) => e.id === id), 1); return { data: null }; }
export async function programarClase(id, fecha) {
  const c = CLASES.find((x) => x.id === id);
  if (c.estado === 'publicada') return { error: 'La clase ya está publicada' };
  Object.assign(c, { estado: 'programada', desbloquear_el: `${fecha}T09:00:00.000Z`, fecha }); return { data: c.desbloquear_el };
}
export async function fijarVencimiento(actividadId, valor) { const [, a] = actividadPorId(actividadId); a.vence_en = valor; return {}; }

// ── Consultas (demo) ──
const CONS = [{ id: 1, dictado_id: 1, alumno: '203001', clase_id: 1, asunto: '¿El precio lo decide la feria?', creada_en: dias(-3), ultima_en: dias(-2),
  ultimo_autor: 'docente', leida_alumno: false, leida_docente: true,
  mensajes: [{ id: 1, autor: 'alumno', texto: 'Profe, ¿el precio de la mandarina lo decide la feria o los productores?', creado_en: dias(-3) },
             { id: 2, autor: 'docente', texto: 'Ninguno solo: sale del cruce entre lo que ofrecen los productores y lo que quieren comprar los compradores. Eso es el equilibrio.', creado_en: dias(-2) }] },
  { id: 2, dictado_id: 1, alumno: '203002', clase_id: null, asunto: 'No puedo subir la foto', creada_en: dias(-1), ultima_en: dias(-1),
    ultimo_autor: 'alumno', leida_alumno: true, leida_docente: false,
    mensajes: [{ id: 3, autor: 'alumno', texto: 'Profe, el celular no me deja subir la foto de la carpeta.', creado_en: dias(-1) }] }];
let idMsj = 100;
const verConsulta = (q) => {
  const al = Object.values(ALUMNOS).flat().find((a) => a.legajo === q.alumno);
  const cl = CLASES.find((c) => c.id === q.clase_id);
  const dic = USUARIOS['docente@demo'].dictados.find((d) => d.id === q.dictado_id);
  return { ...q, alumnos: { legajo: q.alumno, perfiles: { nombre: al?.nombre, apellido: al?.apellido, foto_ruta: null } },
    dictados: { materias: dic.materias, cursos: dic.cursos }, clases: cl ? { numero: cl.numero, titulo: cl.titulo } : null };
};
const mias = () => (actual.perfil.rol === 'alumno' ? CONS.filter((q) => q.alumno === actual.legajo) : CONS);
export async function listaConsultas(dictadoId = null) {
  await espera(150);
  return { lista: mias().filter((q) => !dictadoId || q.dictado_id === dictadoId).sort((a, b) => b.ultima_en.localeCompare(a.ultima_en)).map(verConsulta) };
}
export async function mensajesConsulta(id) { await espera(100); return { lista: [...(mias().find((q) => q.id === id)?.mensajes ?? [])] }; }
export async function nuevaConsulta(dictadoId, asunto, texto, claseId = null) {
  if (!texto?.trim()) return { error: 'Escribí tu consulta' };
  const ahora = new Date().toISOString();
  CONS.push({ id: ++idMsj, dictado_id: dictadoId, alumno: actual.legajo, clase_id: claseId, asunto: (asunto?.trim() || texto.trim()).slice(0, 120),
    creada_en: ahora, ultima_en: ahora, ultimo_autor: 'alumno', leida_alumno: true, leida_docente: false,
    mensajes: [{ id: ++idMsj, autor: 'alumno', texto: texto.trim(), creado_en: ahora }] });
  return { data: idMsj - 1 };
}
export async function responderConsulta(id, texto) {
  if (!texto?.trim()) return { error: 'Escribí un mensaje' };
  const q = mias().find((x) => x.id === id); const autor = actual.perfil.rol === 'alumno' ? 'alumno' : 'docente';
  const ahora = new Date().toISOString();
  q.mensajes.push({ id: ++idMsj, autor, texto: texto.trim(), creado_en: ahora });
  Object.assign(q, { ultima_en: ahora, ultimo_autor: autor, leida_alumno: autor === 'alumno', leida_docente: autor === 'docente' });
  return { data: idMsj };
}
export async function marcarConsultaLeida(id) {
  const q = mias().find((x) => x.id === id); if (!q) return {};
  if (actual.perfil.rol === 'alumno') q.leida_alumno = true; else q.leida_docente = true; return {};
}

// ── Modo prueba, examen y borrados (demo) ──
const MODO = { prueba: false };
export async function modoPrueba() { return MODO.prueba; }
export async function fijarModoPrueba(activo) { MODO.prueba = Boolean(activo); return { data: null }; }
export async function marcarExamen(id, examen) { ENC.find((e) => e.id === id).es_examen = Boolean(examen); return { data: null }; }
export async function resetearConsultas(dictadoId) {
  let n = 0; for (let i = CONS.length - 1; i >= 0; i--) if (CONS[i].dictado_id === dictadoId) { CONS.splice(i, 1); n++; }
  return { data: n };
}
export async function eliminarClase(id) {
  const c = CLASES.find((x) => x.id === id);
  const hay = c.actividades.some((a) => Object.keys(a.entregas ?? {}).length);
  if (hay && !MODO.prueba) return { error: 'La clase tiene trabajos o consultas de alumnos: no se puede eliminar. Despublicala o corregila.' };
  CLASES.splice(CLASES.indexOf(c), 1); return {};
}

// Libro de temas y feriados: en el demo no hacen nada (solo para que compile).
export async function marcarFeriado() { return {}; }
export async function libroDelDictado() { return { lista: [], filas: [] }; }
export async function guardarTemaLibro() { return {}; }
export async function marcarFeriadoLibro() { return {}; }
export async function restaurarClaseLibro() { return {}; }
