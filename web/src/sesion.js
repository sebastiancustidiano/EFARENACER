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
  const { data: perfil, error } = await sb.from('perfiles').select('nombre, apellido, rol, foto_ruta').eq('user_id', userId).maybeSingle();
  if (error || !perfil) return { error: 'No encontramos tu perfil. Avisale al profe.' };
  if (perfil.rol === 'alumno') {
    const { data: al } = await sb.from('alumnos').select('legajo').eq('user_id', userId).maybeSingle();
    const { data: ins } = await sb
      .from('inscripciones')
      .select('estado, cursos(nombre, dictados(id, materias(nombre)), ciclos_lectivos(anio))')
      .order('fecha_alta', { ascending: false });
    const actual = (ins ?? []).find((i) => i.estado === 'regular') ?? (ins ?? [])[0];
    return {
      perfil, legajo: al?.legajo,
      curso: actual?.cursos?.nombre,
      materias: (actual?.cursos?.dictados ?? []).map((d) => d.materias?.nombre).filter(Boolean),
      dictados: (actual?.cursos?.dictados ?? []).map((d) => ({ id: d.id, materia: d.materias?.nombre })),
    };
  }
  const { data: dictados } = await sb
    .from('dictados')
    .select('id, cursos(id, nombre, anio_curso), materias(nombre)')
    .order('id');
  const { data: doc } = await sb.from('docentes').select('es_admin').eq('user_id', userId).maybeSingle();
  return { perfil, esAdmin: Boolean(doc?.es_admin), dictados: dictados ?? [] };
}

// Alumnos inscriptos en un curso (RLS: el admin ve todos; el docente, los de sus cursos).
export async function alumnosDelCurso(cursoId) {
  const { data, error } = await sb
    .from('inscripciones')
    .select('estado, alumnos(id, legajo, activo, perfiles(nombre, apellido, foto_ruta))')
    .eq('curso_id', cursoId);
  if (error) return { error: 'No se pudo leer la lista de alumnos.' };
  const lista = (data ?? []).map((i) => ({
    id: i.alumnos?.id, legajo: i.alumnos?.legajo, activo: i.alumnos?.activo, estado: i.estado,
    nombre: i.alumnos?.perfiles?.nombre, apellido: i.alumnos?.perfiles?.apellido, foto_ruta: i.alumnos?.perfiles?.foto_ruta,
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
// Elimina alumnos cargados por error (sin actividad). Devuelve { eliminados: [ids], errores: [{id, error}] }.
export const eliminarAlumnos = (ids) => llamarAdmin({ accion: 'eliminar_alumnos', alumnos: ids });
export const resetearClave = (legajo) => llamarAdmin({ accion: 'resetear_clave', legajo });

// =================== Etapa 2a: clases y tareas ===================
const rpc = async (fn, args) => {
  const { data, error } = await sb.rpc(fn, args);
  if (error) return { error: limpiarError(error.message) };
  return { data };
};
const limpiarError = (m) => (m ?? 'No se pudo completar.').replace(/^.*?:\s*(?=[A-ZÁÉÍÓÚ])/, '');

// Alumno: clases publicadas de su curso, con el estado de sus tareas (RLS filtra todo).
export async function clasesAlumno() {
  const { data, error } = await sb.from('clases')
    .select('id, numero, fecha, titulo, tema, actividades(id, tipo, titulo, vence_en, cuenta_nota, periodo_id, entregas(estado), intentos(nota))')
    .order('numero', { ascending: false });
  return error ? { error: 'No se pudieron leer las clases.' } : { clases: data ?? [] };
}

// Clase completa (alumno o docente). Las entregas que vuelven dependen de RLS.
export async function claseCompleta(id) {
  const { data, error } = await sb.from('clases')
    .select(`id, dictado_id, numero, fecha, titulo, tema, objetivos, contenido, estado, desbloquear_el,
      recursos(id, tipo, titulo, ruta, peso, orden),
      actividades(id, tipo, titulo, consigna, vence_en, fotos_max, orden, cuenta_nota, intentos_max, mostrar_correccion,
        entregas(id, estado, entregada_en, fuera_de_termino, comentario_alumno,
          entrega_fotos(id, ruta), devoluciones(resultado, comentario, fecha, nota)),
        items(id, orden, tipo, enunciado, opciones, puntaje),
        intentos(id, numero, nota, entregado_en, alumno_id))`)
    .eq('id', id).maybeSingle();
  if (error || !data) return { error: 'No se pudo abrir la clase.' };
  data.recursos?.sort((a, b) => a.orden - b.orden);
  data.actividades?.sort((a, b) => a.orden - b.orden);
  data.actividades?.forEach((a) => { a.items?.sort((x, y) => x.orden - y.orden); a.intentos?.sort((x, y) => x.numero - y.numero); });
  return { clase: data };
}

export async function urlsFirmadas(bucket, rutas) {
  if (!rutas.length) return {};
  const { data } = await sb.storage.from(bucket).createSignedUrls(rutas, 3600);
  return Object.fromEntries((data ?? []).filter((d) => d.signedUrl).map((d) => [d.path, d.signedUrl]));
}

export const abrirEntrega = (actividadId) => rpc('mi_entrega', { p_actividad: actividadId });

export async function subirFoto(entregaId, archivo) {
  const { comprimirImagen } = await import('./util.js');
  let blob;
  try { blob = await comprimirImagen(archivo); } catch { return { error: 'No se pudo leer la foto. Probá con otra.' }; }
  const { data: { session } } = await sb.auth.getSession();
  const ruta = `${session.user.id}/${entregaId}/${crypto.randomUUID()}.jpg`;
  const up = await sb.storage.from('carpetas').upload(ruta, blob, { contentType: 'image/jpeg' });
  if (up.error) return { error: /network|fetch/i.test(up.error.message) ? 'Sin conexión: probá de nuevo cuando tengas señal.' : 'No se pudo subir la foto.' };
  const r = await rpc('registrar_foto', { p_entrega: entregaId, p_ruta: ruta, p_peso: blob.size });
  if (r.error) await sb.storage.from('carpetas').remove([ruta]);
  return r;
}

export async function quitarFoto(fotoId) {
  const r = await rpc('quitar_foto', { p_foto: fotoId });
  if (!r.error && r.data) await sb.storage.from('carpetas').remove([r.data]);
  return r;
}

export const entregarTarea = (entregaId, comentario) => rpc('entregar', { p_entrega: entregaId, p_comentario: comentario || null });

// Docente
export async function clasesDelDictado(dictadoId) {
  const { data, error } = await sb.from('clases')
    .select('id, numero, fecha, titulo, tema, objetivos, contenido, estado, desbloquear_el, actividades(id, tipo, titulo, entregas(estado))')
    .eq('dictado_id', dictadoId).order('numero', { ascending: false });
  return error ? { error: 'No se pudieron leer las clases.' } : { clases: data ?? [] };
}

export async function publicarClase(id, publicar) {
  const { error } = await sb.from('clases').update({ estado: publicar ? 'publicada' : 'borrador' }).eq('id', id);
  return error ? { error: 'No se pudo cambiar el estado de la clase.' } : {};
}

export async function subirMaterial(clase, archivo, tipo) {
  if (archivo.size > 20 * 1024 * 1024) return { error: 'El archivo pesa más de 20 MB. Achicalo o dividilo.' };
  const limpio = archivo.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_').slice(-80);
  const ruta = `${clase.dictado_id}/${clase.id}/${Date.now()}-${limpio}`;
  const up = await sb.storage.from('material').upload(ruta, archivo, { contentType: archivo.type || 'application/octet-stream' });
  if (up.error) return { error: 'No se pudo subir el archivo (¿es PDF, imagen o HTML?).' };
  const titulo = archivo.name.replace(/\.[^.]+$/, '');
  const { error } = await sb.from('recursos').insert({ clase_id: clase.id, tipo, titulo, ruta, peso: archivo.size });
  if (error) { await sb.storage.from('material').remove([ruta]); return { error: 'No se pudo registrar el material.' }; }
  return {};
}

export async function agregarVideo(clase, url, titulo) {
  const { idYoutube } = await import('./util.js');
  const id = idYoutube(url);
  if (!id) return { error: 'Ese link no es de un video de YouTube. Copialo desde el botón Compartir del video.' };
  // La ruta es única en la tabla: se le agrega la clase para poder usar el mismo video en otra clase.
  const ruta = `https://www.youtube.com/watch?v=${id}&clase=${clase.id}`;
  const { error } = await sb.from('recursos').insert({ clase_id: clase.id, tipo: 'video', titulo: (titulo || '').trim() || 'Video de la clase', ruta, peso: 0 });
  if (error) return { error: /duplicate|unique/i.test(error.message) ? 'Ese video ya está en esta clase.' : 'No se pudo agregar el video.' };
  return {};
}

export async function quitarMaterial(recurso) {
  const { error } = await sb.from('recursos').delete().eq('id', recurso.id);
  if (error) return { error: 'No se pudo quitar el material.' };
  if (recurso.tipo !== 'video') await sb.storage.from('material').remove([recurso.ruta]);
  return {};
}

export async function entregasDeActividad(actividadId) {
  const { data, error } = await sb.from('entregas')
    .select('id, estado, entregada_en, fuera_de_termino, comentario_alumno, alumnos(legajo), entrega_fotos(id, ruta), devoluciones(resultado, comentario, fecha, nota)')
    .eq('actividad_id', actividadId);
  return error ? { error: 'No se pudieron leer las entregas.' } : { entregas: data ?? [] };
}

export const devolverEntrega = (entregaId, resultado, comentario, nota = null) =>
  rpc('devolver', { p_entrega: entregaId, p_resultado: resultado, p_comentario: comentario || null, p_nota: nota });

// =================== Foto de perfil ===================
export async function subirFotoPerfil(archivo) {
  const { miniaturaCuadrada } = await import('./util.js');
  let blob; try { blob = await miniaturaCuadrada(archivo); } catch { return { error: 'No se pudo leer la foto. Probá con otra.' }; }
  const { data: { session } } = await sb.auth.getSession();
  const ruta = `${session.user.id}/${crypto.randomUUID()}.jpg`;
  const up = await sb.storage.from('perfiles').upload(ruta, blob, { contentType: 'image/jpeg' });
  if (up.error) return { error: 'No se pudo subir la foto.' };
  const r = await rpc('registrar_foto_perfil', { p_ruta: ruta });
  if (r.error) { await sb.storage.from('perfiles').remove([ruta]); return r; }
  if (r.data) await sb.storage.from('perfiles').remove([r.data]); // borra la foto anterior
  return { ruta };
}

export async function quitarFotoPerfil() {
  const r = await rpc('quitar_foto_perfil', {});
  if (!r.error && r.data) await sb.storage.from('perfiles').remove([r.data]);
  return r;
}

// Limpieza de fotos de alumnos dados de baja o egresados (solo admin; no bloquea la pantalla).
export function limpiarFotosBajas() {
  sb.functions.invoke('admin-usuarios', { body: { accion: 'limpiar_fotos' } }).catch(() => {});
}

// =================== Práctica ===================
export const rendirPractica = (actividadId, respuestas) => rpc('rendir_practica', { p_actividad: actividadId, p_respuestas: respuestas });
export const detalleIntento = (intentoId) => rpc('detalle_intento', { p_intento: intentoId });

// Claves de una práctica (solo docente; RLS devuelve vacío a un alumno)
export async function clavesDePractica(itemIds) {
  if (!itemIds.length) return {};
  const { data } = await sb.from('items_clave').select('item_id, correcta, explicacion').in('item_id', itemIds);
  return Object.fromEntries((data ?? []).map((k) => [k.item_id, k]));
}

// =================== Notas ===================
export async function periodosDelDictado(dictadoId) {
  const { data } = await sb.from('dictados').select('cursos(ciclos_lectivos(periodos(id, orden, nombre, fecha_inicio, fecha_fin)))').eq('id', dictadoId).maybeSingle();
  return (data?.cursos?.ciclos_lectivos?.periodos ?? []).sort((a, b) => a.orden - b.orden);
}
export async function planillaPeriodo(dictadoId, periodoId) {
  const { data, error } = await sb.rpc('planilla', { p_dictado: dictadoId, p_periodo: periodoId });
  return error ? { error: 'No se pudo leer la planilla.' } : { filas: data ?? [] };
}
export async function planillaAnual(dictadoId) {
  const { data, error } = await sb.rpc('planilla_anual', { p_dictado: dictadoId });
  return error ? { error: 'No se pudo leer el resumen anual.' } : { filas: data ?? [] };
}
export async function trabajosDelPeriodo(dictadoId, periodoId) {
  const { data: t } = await sb.from('trabajos_calificables').select('id, titulo').eq('dictado_id', dictadoId).eq('periodo_id', periodoId).is('eliminado_en', null).order('id');
  const ids = (t ?? []).map((x) => x.id);
  const { data: n } = ids.length ? await sb.from('notas_trabajo').select('trabajo_id, alumno_id, nota, fecha').in('trabajo_id', ids).order('fecha', { ascending: false }) : { data: [] };
  const ultima = {};
  for (const x of n ?? []) { const k = `${x.trabajo_id}-${x.alumno_id}`; if (!(k in ultima)) ultima[k] = x.nota; }
  return { trabajos: t ?? [], notas: ultima };
}
export async function estaPublicado(dictadoId, periodoId) {
  const { data } = await sb.from('publicaciones_notas').select('publicada').eq('dictado_id', dictadoId).eq('periodo_id', periodoId).maybeSingle();
  return Boolean(data?.publicada);
}
// Carpeta a mano (opcional: reemplaza a la automática), examen y observación del cuatrimestre.
export const guardarNotaPeriodo = (d, p, alumno, carpeta, examen, observacion) =>
  rpc('guardar_nota_periodo', { p_dictado: d, p_periodo: p, p_alumno: alumno, p_carpeta: carpeta, p_examen: examen, p_observacion: observacion || null });
export const crearTrabajo = (d, p, titulo) => rpc('crear_trabajo', { p_dictado: d, p_periodo: p, p_titulo: titulo });
export const renombrarTrabajo = (trabajo, titulo) => rpc('renombrar_trabajo', { p_trabajo: trabajo, p_titulo: titulo });
export const eliminarTrabajo = (trabajo) => rpc('eliminar_trabajo', { p_trabajo: trabajo });
export const guardarNotaTrabajo = (trabajo, alumno, nota) => rpc('guardar_nota_trabajo', { p_trabajo: trabajo, p_alumno: alumno, p_nota: nota });
export const guardarExamenFinal = (d, alumno, instancia, nota) => rpc('guardar_examen_final', { p_dictado: d, p_alumno: alumno, p_instancia: instancia, p_nota: nota });
export const publicarNotas = (d, p, publicar) => rpc('publicar_notas', { p_dictado: d, p_periodo: p, p_publicar: publicar });
// Cada nota de trabajo del alumno (prácticas, tareas visadas con nota y trabajos cargados a mano), apenas existe.
export async function misTrabajos() {
  const { data, error } = await sb.rpc('mis_trabajos');
  return error ? { error: 'No se pudieron leer tus trabajos.' } : { lista: data ?? [] };
}

export async function misNotas() {
  const { data, error } = await sb.rpc('mis_notas');
  return error ? { error: 'No se pudieron leer tus notas.' } : { notas: data ?? [] };
}

// =================== Encuentros y desbloqueo programado ===================
export async function encuentros() {
  const { data, error } = await sb.from('encuentros').select('id, fecha, es_examen, es_feriado').order('fecha');
  return error ? { error: 'No se pudo leer el calendario.', lista: [] } : { lista: data ?? [] };
}
export const agregarEncuentro = (fecha) => rpc('agregar_encuentro', { p_fecha: fecha });
export const quitarEncuentro = (id) => rpc('quitar_encuentro', { p_encuentro: id });
export const programarClase = (id, fecha) => rpc('programar_clase', { p_clase: id, p_fecha: fecha });
export const moverEncuentro = (id, fecha) => rpc('mover_encuentro', { p_encuentro: id, p_fecha: fecha });
export const marcarExamen = (id, examen) => rpc('marcar_examen', { p_encuentro: id, p_examen: examen });
export const marcarFeriado = (id, feriado) => rpc('marcar_feriado', { p_encuentro: id, p_feriado: feriado });

// =================== Modo prueba y borrados (013) ===================
export async function modoPrueba() {
  const { data } = await sb.from('configuracion').select('modo_prueba').maybeSingle();
  return Boolean(data?.modo_prueba);
}
export const fijarModoPrueba = (activo) => rpc('fijar_modo_prueba', { p_activo: activo });
export const resetearConsultas = (dictadoId) => rpc('resetear_consultas', { p_dictado: dictadoId });
// Borra la clase con todo lo suyo. La base devuelve las rutas del material para sacarlas del almacenamiento.
export async function eliminarClase(id) {
  const r = await rpc('eliminar_clase', { p_clase: id });
  if (r.error) return r;
  if (r.data?.length) await sb.storage.from('material').remove(r.data);
  limpiarFotosBajas(); // fotos de carpeta que quedaron en la cola (solo admin; si no, quedan para la próxima)
  return {};
}
export async function fijarFechaClase(id, fecha) {
  const { error } = await sb.from('clases').update({ fecha: fecha || null }).eq('id', id);
  return error ? { error: 'No se pudo cambiar la fecha de la clase.' } : {};
}
export async function fijarVencimiento(actividadId, iso) {
  const { error } = await sb.from('actividades').update({ vence_en: iso }).eq('id', actividadId);
  return error ? { error: 'No se pudo cambiar el vencimiento.' } : {};
}

// =================== Consultas al profe ===================
const CAMPOS_CONSULTA = `id, dictado_id, clase_id, asunto, creada_en, ultima_en, ultimo_autor, leida_alumno, leida_docente,
  alumnos(legajo, perfiles(nombre, apellido, foto_ruta)), dictados(materias(nombre), cursos(nombre)), clases(numero, titulo)`;
// Alumno: las suyas. Docente: las de sus materias (o de un dictado). RLS filtra.
export async function listaConsultas(dictadoId = null) {
  let q = sb.from('consultas').select(CAMPOS_CONSULTA).order('ultima_en', { ascending: false });
  if (dictadoId) q = q.eq('dictado_id', dictadoId);
  const { data, error } = await q;
  return error ? { error: 'No se pudieron leer las consultas.', lista: [] } : { lista: data ?? [] };
}
export async function mensajesConsulta(id) {
  const { data, error } = await sb.from('mensajes_consulta').select('id, autor, texto, creado_en').eq('consulta_id', id).order('id');
  return error ? { error: 'No se pudieron leer los mensajes.', lista: [] } : { lista: data ?? [] };
}
export const nuevaConsulta = (dictadoId, asunto, texto, claseId = null) =>
  rpc('nueva_consulta', { p_dictado: dictadoId, p_asunto: asunto, p_texto: texto, p_clase: claseId });
export const responderConsulta = (id, texto) => rpc('responder_consulta', { p_consulta: id, p_texto: texto });
export const marcarConsultaLeida = (id) => rpc('marcar_consulta_leida', { p_consulta: id });

// =================== Corregir y dar de baja alumnos (admin) ===================
export const corregirAlumno = (id, apellido, nombre) => rpc('corregir_alumno', { p_alumno: id, p_apellido: apellido, p_nombre: nombre });
export const bajaAlumno = (id, baja) => rpc('baja_alumno', { p_alumno: id, p_baja: baja });

// Libro de temas (016): una fila por hora cátedra. Solo el docente del dictado.
export async function libroDelDictado(dictadoId) {
  const { data, error } = await sb.from('libro_temas')
    .select('id, clase_id, fecha, hora_catedra, titulo, descripcion, modalidad')
    .eq('dictado_id', dictadoId).order('fecha', { ascending: false }).order('hora_catedra', { ascending: true });
  return error ? { error: 'No se pudo leer el libro de temas.' } : { lista: data ?? [] };
}

export async function guardarTemaLibro(dictadoId, tema) {
  const fila = { dictado_id: dictadoId, clase_id: tema.clase_id ?? null, fecha: tema.fecha, hora_catedra: tema.hora_catedra,
    titulo: tema.titulo.trim(), descripcion: (tema.descripcion ?? '').trim(), modalidad: tema.modalidad };
  const q = tema.id ? sb.from('libro_temas').update(fila).eq('id', tema.id) : sb.from('libro_temas').insert(fila);
  const { error } = await q;
  if (!error) return {};
  return { error: error.code === '23505' ? 'Ya hay un tema cargado para esa fecha y hora cátedra.' : 'No se pudo guardar el tema.' };
}

// Feriado: carga las 3 horas cátedra del día como feriado. Si ya había temas cargados para esa fecha, no los pisa.
export async function marcarFeriadoLibro(dictadoId, fecha, claseId = null) {
  const filas = [1, 2, 3].map((hora) => ({ dictado_id: dictadoId, clase_id: claseId, fecha, hora_catedra: hora,
    titulo: 'Feriado', descripcion: 'No se dictó clase.', modalidad: 'feriado' }));
  const { error } = await sb.from('libro_temas').upsert(filas, { onConflict: 'dictado_id,fecha,hora_catedra' });
  return error ? { error: 'No se pudo cargar el feriado en el libro.' } : {};
}

// Quita lo guardado a mano (o el feriado) de una clase: el libro vuelve a armarse solo desde el apunte.
export async function restaurarClaseLibro(dictadoId, claseId) {
  const { error } = await sb.from('libro_temas').delete().eq('dictado_id', dictadoId).eq('clase_id', claseId);
  return error ? { error: 'No se pudo restaurar la clase.' } : {};
}

export async function borrarTemaLibro(id) {
  const { error } = await sb.from('libro_temas').delete().eq('id', id);
  return error ? { error: 'No se pudo borrar el tema.' } : {};
}
