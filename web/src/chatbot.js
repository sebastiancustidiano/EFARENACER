// Chatbot del aula (modo A: árbol de opciones, SIN IA, decisión 29/11).
// El alumno toca botones; las respuestas salen de datos que ya puede ver (sus clases, entregas, prácticas,
// consultas y notas). No escribe nada en la base ni ve nada que no vea en el resto del aula.
import { clasesAlumno, listaConsultas, misTrabajos, misNotas, encuentros } from './sesion.js';
import { h, num, fechaHora } from './util.js';

// Irũ (guaraní): compañero, socio; el que acompaña. Nombre elegido por Seba (29/11).
const NOMBRE = 'Irũ';
const CARA = `${import.meta.env.BASE_URL}iru.webp`; // rostro del personaje (dibujo elegido por Seba, 29/11)
let estado = null; // { rol, acciones, datos, pila }

export function iniciarChat(rol, acciones) {
  quitarChat();
  estado = { rol, acciones, datos: null, pila: [] };
  // Lanzador: botón con la foto + una ✕ chica para esconder a Irũ. Se vuelve a mostrar tocando el logo de la EFA.
  const lanzador = document.createElement('div');
  lanzador.id = 'chat-lanzador';
  const btn = document.createElement('button');
  btn.id = 'chat-boton'; btn.type = 'button'; btn.setAttribute('aria-label', 'Abrir a Irũ, la ayuda del aula');
  btn.innerHTML = `<img src="${CARA}" width="60" height="60" alt=""><b>${NOMBRE}</b>`;
  const panel = document.createElement('section');
  panel.id = 'chat-panel'; panel.hidden = true; panel.setAttribute('aria-label', 'Ayuda del aula');
  panel.innerHTML = `<header><img src="${CARA}" width="46" height="46" alt=""><strong>${NOMBRE}</strong><small>tu compañero del aula</small><button type="button" class="chat-cerrar" aria-label="Cerrar">✕</button></header>
    <div class="chat-cuerpo" aria-live="polite"></div><nav class="chat-nav"></nav>`;
  const ocultarBtn = document.createElement('button');
  ocultarBtn.id = 'chat-ocultar'; ocultarBtn.type = 'button'; ocultarBtn.textContent = '✕';
  ocultarBtn.setAttribute('aria-label', 'Esconder a Irũ (vuelve tocando el logo de la EFA)');
  lanzador.append(btn, ocultarBtn);
  document.body.append(lanzador, panel);
  btn.onclick = abrir;
  ocultarBtn.onclick = esconder;
  panel.querySelector('.chat-cerrar').onclick = cerrar;
  const logo = document.querySelector('.barra .marca');
  if (logo) { logo.classList.add('llama-iru'); logo.onclick = mostrarDeNuevo; logo.title = 'Mostrar a Irũ'; }
  lanzador.hidden = leerOculto();
}
const leerOculto = () => { try { return localStorage.getItem('iru-oculto') === '1'; } catch { return false; } };
const guardarOculto = (v) => { try { v ? localStorage.setItem('iru-oculto', '1') : localStorage.removeItem('iru-oculto'); } catch { /* sin almacenamiento */ } };
function esconder() {
  guardarOculto(true);
  document.getElementById('chat-lanzador').hidden = true;
  document.getElementById('chat-panel').hidden = true;
  aviso('Irũ se fue a tomar un mate 🧉. Tocá el logo de la EFA (arriba) para llamarlo de nuevo.');
}
function mostrarDeNuevo() {
  if (!estado) return;
  const l = document.getElementById('chat-lanzador');
  if (l.hidden) { guardarOculto(false); l.hidden = false; aviso('¡Irũ volvió!'); }
  else abrir();
}
function aviso(texto) {
  document.getElementById('chat-aviso')?.remove();
  const a = document.createElement('div');
  a.id = 'chat-aviso'; a.setAttribute('role', 'status'); a.textContent = texto;
  document.body.appendChild(a);
  setTimeout(() => a.remove(), 4000);
}
export function quitarChat() {
  document.getElementById('chat-lanzador')?.remove();
  document.getElementById('chat-aviso')?.remove();
  const logo = document.querySelector('.barra .marca');
  if (logo) { logo.classList.remove('llama-iru'); logo.onclick = null; logo.removeAttribute('title'); }
  document.getElementById('chat-panel')?.remove();
  estado = null;
}

// Abre a Irũ desde afuera (tarjeta de acceso del inicio).
export function abrirIru() { if (estado && document.getElementById('chat-panel')) abrir(); }

async function abrir() {
  const panel = document.getElementById('chat-panel');
  panel.hidden = false; document.getElementById('chat-lanzador').hidden = true;
  estado.pila = [];
  estado.datos = null; // siempre datos frescos al abrir
  ir(estado.rol === 'alumno' ? 'inicio' : 'docente');
}
function cerrar() {
  document.getElementById('chat-panel').hidden = true;
  document.getElementById('chat-lanzador').hidden = leerOculto();
}

async function cargar() {
  if (estado.datos) return estado.datos;
  const [c, q, t, n, e] = await Promise.all([clasesAlumno(), listaConsultas(), misTrabajos(), misNotas(), encuentros()]);
  const clases = c.clases ?? [];
  const acts = clases.flatMap((cl) => cl.actividades.map((a) => ({ ...a, clase: cl })));
  estado.datos = { clases, acts, consultas: q.lista ?? [], trabajos: t.lista ?? [], notas: n.notas ?? [], encuentros: e.lista ?? [], error: c.error };
  return estado.datos;
}

// ---------- Navegación ----------
function ir(nodo, arg) {
  const actual = estado.pila.at(-1);
  if (!actual || actual.nodo !== nodo || actual.arg !== arg) estado.pila.push({ nodo, arg });
  pintar();
}
function volver() { estado.pila.pop(); if (!estado.pila.length) estado.pila.push({ nodo: estado.rol === 'alumno' ? 'inicio' : 'docente' }); pintar(); }
async function pintar() {
  const { nodo, arg } = estado.pila.at(-1);
  const cuerpo = document.querySelector('#chat-panel .chat-cuerpo');
  const nav = document.querySelector('#chat-panel .chat-nav');
  cuerpo.innerHTML = '<p class="espera">Buscando…</p>';
  const r = await NODOS[nodo](arg);
  if (!estado || estado.pila.at(-1)?.nodo !== nodo) return;
  cuerpo.innerHTML = `<div class="chat-burbuja">${r.texto}</div>${r.opciones?.length ? `<div class="chat-opciones">${r.opciones.map((o, i) =>
    `<button type="button" class="chat-op ${o.clase ?? ''}" data-i="${i}">${o.txt}</button>`).join('')}</div>` : ''}`;
  cuerpo.querySelectorAll('.chat-op').forEach((b) => b.addEventListener('click', () => r.opciones[b.dataset.i].fn()));
  if (r.buscador) r.buscador(cuerpo);
  const raiz = estado.rol === 'alumno' ? 'inicio' : 'docente';
  nav.innerHTML = estado.pila.length > 1
    ? '<button type="button" data-n="volver">⟵ Volver</button><button type="button" data-n="inicio">🏠 Inicio</button>' : '';
  nav.querySelector('[data-n=volver]')?.addEventListener('click', volver);
  nav.querySelector('[data-n=inicio]')?.addEventListener('click', () => { estado.pila = []; ir(raiz); });
  cuerpo.scrollTop = 0;
}

// ---------- Utilidades de datos ----------
const ahora = () => new Date();
const diasHasta = (iso) => Math.ceil((new Date(iso) - ahora()) / 86400000);
const cuando = (iso) => {
  if (!iso) return 'sin fecha de entrega';
  const d = diasHasta(iso);
  if (d < 0) return `venció el ${fechaHora(iso)}`;
  if (d === 0) return `vence hoy (${fechaHora(iso)})`;
  if (d === 1) return `vence mañana (${fechaHora(iso)})`;
  return `vence el ${fechaHora(iso)} · faltan ${d} días`;
};
const mejorNota = (a) => (a.intentos?.length ? Math.max(...a.intentos.map((i) => Number(i.nota))) : null);
function pendientes(acts) {
  const out = [];
  for (const a of acts) {
    if (a.tipo === 'practica') {
      if (a.intentos?.length) continue;
      const vencida = a.vence_en && new Date(a.vence_en) < ahora() && a.cuenta_nota;
      out.push({ a, que: 'Práctica sin hacer', vencida, cerrada: vencida });
    } else {
      const e = a.entregas?.[0]?.estado;
      if (e === 'entregada' || e === 'visada') continue;
      const vencida = a.vence_en && new Date(a.vence_en) < ahora();
      out.push({ a, que: e === 'rehacer' ? 'El profe te pidió que la rehagas' : e === 'borrador' ? 'Empezada, falta tocar Entregar' : 'Tarea de carpeta sin entregar', vencida });
    }
  }
  return out.sort((x, y) => (x.a.vence_en ?? '9999') < (y.a.vence_en ?? '9999') ? -1 : 1);
}
const abrirClase = (cl) => ({ txt: `Abrir la clase ${h(cl.numero)}`, fn: () => { cerrar(); estado.acciones.abrirClase(cl.id); } });
const irA = (txt, selector, despues) => ({ txt, fn: () => { cerrar(); estado.acciones.irAInicio(selector, despues); } });
const opcion = (txt, nodo, arg) => ({ txt, fn: () => ir(nodo, arg) });
// Ir a "Mis clases" y desplegar el cuatrimestre que más importa (el que tiene pendientes o el que tiene clases).
const aMisClases = (txt = '📚 Ir a Mis clases') => irA(txt, '#mis-clases', async () => {
  for (let i = 0; i < 50 && !document.querySelector('#mis-clases .cuatri, #mis-clases .lista, #mis-clases .vacio'); i++) await new Promise((r) => setTimeout(r, 100));
  const cs = [...document.querySelectorAll('#mis-clases .cuatri')];
  const cual = cs.find((d) => d.querySelector('.chip.alerta')) ?? cs.find((d) => d.querySelector('.curso')) ?? cs[0];
  if (cual) cual.open = true;
});
// Docente: un botón por curso para abrir directo una pestaña.
const aCursos = (pestania, etiqueta) => (estado.acciones.cursos ?? []).map((nombre, i) => ({
  txt: `${etiqueta} · ${h(nombre)}`, fn: () => { cerrar(); estado.acciones.abrirCurso(i, pestania); } }));

// ---------- Árbol del alumno ----------
const NODOS = {
  async inicio() {
    const d = await cargar();
    const pend = pendientes(d.acts);
    const nuevas = d.consultas.filter((q) => !q.leida_alumno).length;
    const avisos = [];
    if (pend.length) avisos.push(`Tenés <b>${pend.length}</b> cosa${pend.length > 1 ? 's' : ''} para hacer${pend.some((p) => p.vencida) ? ', <b class="rojo">algunas vencidas</b>' : ''}.`);
    else if (d.acts.length) avisos.push('¡Estás al día con todo lo publicado! 🎉');
    if (nuevas) avisos.push(`El profe te respondió <b>${nuevas}</b> consulta${nuevas > 1 ? 's' : ''}. 📩`);
    return {
      texto: `<p>¡Hola! Soy <b>${NOMBRE}</b>, tu compañero del aula. ¿Qué necesitás?</p>${avisos.map((x) => `<p>${x}</p>`).join('')}`,
      opciones: [
        opcion('📋 ¿Qué me falta entregar?', 'faltan'),
        opcion('✅ ¿Qué ya entregué?', 'entregas'),
        opcion(`💬 ¿El profe me respondió?${nuevas ? ` <span class="chat-globo">${nuevas}</span>` : ''}`, 'consultas'),
        opcion('📊 ¿Qué nota tengo?', 'notas'),
        opcion('🔎 Buscar una clase', 'buscar'),
        opcion('📅 ¿Cuándo vuelvo a la escuela?', 'encuentro'),
        opcion('🛟 ¿Cómo hago…?', 'ayuda'),
      ],
    };
  },

  async faltan() {
    const d = await cargar();
    const pend = pendientes(d.acts);
    if (!d.acts.length) return { texto: '<p>Todavía no hay clases publicadas. Cuando el profe publique una, te aviso acá qué tenés que hacer.</p>' };
    if (!pend.length) return { texto: '<p><b>¡Estás al día!</b> Entregaste todas las tareas y hiciste todas las prácticas publicadas. 🎉</p><p>Si el profe te pide rehacer algo, va a aparecer acá.</p>' };
    const fila = (p) => `<li class="${p.vencida ? 'rojo' : ''}"><b>${h(p.a.titulo)}</b><br><small>Clase ${h(p.a.clase.numero)} · ${h(p.que)} · ${h(cuando(p.a.vence_en))}${p.cerrada ? ' · ya no se puede hacer: consultale al profe' : ''}</small></li>`;
    const venc = pend.filter((p) => p.vencida), resto = pend.filter((p) => !p.vencida);
    const clases = [...new Map(pend.map((p) => [p.a.clase.id, p.a.clase])).values()].sort((x, y) => x.numero - y.numero);
    return {
      texto: `${resto.length ? `<p>Te falta:</p><ul class="chat-lista">${resto.map(fila).join('')}</ul>` : ''}
        ${venc.length ? `<p class="rojo"><b>Vencidas:</b></p><ul class="chat-lista">${venc.map(fila).join('')}</ul>
        <p><small>Las tareas de carpeta vencidas todavía se pueden entregar: quedan "fuera de término".</small></p>` : ''}`,
      opciones: clases.map(abrirClase),
    };
  },

  async entregas() {
    const d = await cargar();
    const hechas = d.acts.filter((a) => (a.tipo === 'practica' ? a.intentos?.length : ['entregada', 'visada', 'rehacer'].includes(a.entregas?.[0]?.estado)));
    if (!hechas.length) return { texto: '<p>Todavía no entregaste nada. Mirá <b>¿Qué me falta entregar?</b> para empezar.</p>', opciones: [opcion('📋 ¿Qué me falta entregar?', 'faltan')] };
    const est = (a) => {
      if (a.tipo === 'practica') return `Práctica hecha · tu mejor nota: <b>${num(mejorNota(a))}</b>`;
      const e = a.entregas[0].estado;
      return e === 'visada' ? 'Tarea <b>visada ✓</b> por el profe' : e === 'entregada' ? 'Tarea entregada · el profe todavía no la revisó' : '<span class="rojo">El profe te pidió que la rehagas</span>';
    };
    const porClase = [...new Map(hechas.map((a) => [a.clase.id, a.clase])).values()].sort((x, y) => x.numero - y.numero);
    return {
      texto: porClase.map((cl) => `<p><b>Clase ${h(cl.numero)} · ${h(cl.titulo)}</b></p><ul class="chat-lista">${hechas.filter((a) => a.clase.id === cl.id)
        .map((a) => `<li>${h(a.titulo)}<br><small>${est(a)}</small></li>`).join('')}</ul>`).join(''),
      opciones: [aMisClases(), opcion('📊 Ver mis notas', 'notas'), opcion('📋 ¿Qué me falta?', 'faltan')],
    };
  },

  async consultas() {
    const d = await cargar();
    const qs = d.consultas;
    const nuevaOp = irA('✍️ Escribirle al profe', '#consultas', () => document.querySelector('#consultas .wa-fila')?.click());
    if (!qs.length) return { texto: '<p>No le hiciste ninguna consulta al profe todavía.</p><p>Si tenés una duda con una clase o una tarea, escribile: <b>la consulta la ve solo él</b>.</p>', opciones: [nuevaOp] };
    const nuevas = qs.filter((q) => !q.leida_alumno), esperando = qs.filter((q) => q.leida_alumno && q.ultimo_autor === 'alumno');
    const linea = (q) => `<li><b>${h(q.asunto)}</b>${q.clases ? `<br><small>Clase ${h(q.clases.numero)}</small>` : ''}</li>`;
    return {
      texto: `${nuevas.length ? `<p>📩 <b>Sí, el profe te respondió ${nuevas.length === 1 ? 'una consulta' : `${nuevas.length} consultas`}:</b></p><ul class="chat-lista">${nuevas.map(linea).join('')}</ul>` : '<p>No tenés respuestas nuevas.</p>'}
        ${esperando.length ? `<p>⏳ Esperando que el profe responda:</p><ul class="chat-lista">${esperando.map(linea).join('')}</ul>` : ''}`,
      opciones: [irA('📨 Ver mis consultas', '#consultas'), nuevaOp],
    };
  },

  async notas() {
    const d = await cargar();
    const t = d.trabajos;
    const prom = (xs) => (xs.length ? num(xs.reduce((s, x) => s + Number(x.nota), 0) / xs.length) : '—');
    const periodos = [...new Set(t.map((x) => x.periodo))];
    const pub = d.notas.filter((n) => n.promedio !== null);
    if (!t.length && !pub.length) return { texto: '<p>Todavía no tenés notas. Aparecen cuando hacés una práctica o cuando el profe visa una tarea con nota.</p>', opciones: [opcion('📋 ¿Qué me falta entregar?', 'faltan')] };
    return {
      texto: periodos.map((p) => {
        const xs = t.filter((x) => x.periodo === p);
        const car = xs.filter((x) => x.tipo === 'carpeta' || x.tipo === 'tarea'), tr = xs.filter((x) => !(x.tipo === 'carpeta' || x.tipo === 'tarea'));
        return `<p><b>${h(p)}</b> (hasta ahora)</p><ul class="chat-lista"><li>Carpeta: <b>${prom(car)}</b> <small>(${car.length} tarea${car.length === 1 ? '' : 's'})</small></li>
          <li>Trabajo: <b>${prom(tr)}</b> <small>(${tr.length} nota${tr.length === 1 ? '' : 's'})</small></li></ul>`;
      }).join('') + (pub.length ? `<p>Notas que publicó el profe:</p><ul class="chat-lista">${pub.map((n) => `<li>${h(n.periodo)}: <b>${h(n.promedio)}</b></li>`).join('')}</ul>` : '<p><small>La nota del cuatrimestre aparece cuando el profe la publica (suma también Examen).</small></p>'),
      opciones: [irA('📊 Ver el detalle en Mi progreso', '#mi-progreso')],
    };
  },

  async buscar() {
    const d = await cargar();
    if (!d.clases.length) return { texto: '<p>Todavía no hay clases publicadas.</p>' };
    const orden = [...d.clases].sort((x, y) => x.numero - y.numero);
    return {
      texto: '<p>Tocá el número de clase o escribí una palabra del tema:</p><input class="chat-buscar" type="search" placeholder="Ej.: costo de oportunidad, mercado…" aria-label="Buscar clase">',
      opciones: orden.map((cl) => ({ txt: `Clase ${h(cl.numero)} · ${h(cl.titulo)}`, clase: 'chat-op-clase', fn: () => { cerrar(); estado.acciones.abrirClase(cl.id); } })),
      buscador: (cuerpo) => {
        const inp = cuerpo.querySelector('.chat-buscar');
        const norm = (s) => (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
        inp.addEventListener('input', () => {
          const q = norm(inp.value.trim());
          cuerpo.querySelectorAll('.chat-op-clase').forEach((b, i) => {
            const cl = orden[i];
            b.hidden = q && !norm(`${cl.titulo} ${cl.tema} ${cl.actividades.map((a) => a.titulo).join(' ')}`).includes(q);
          });
        });
      },
    };
  },

  async encuentro() {
    const d = await cargar();
    const hoy = new Date().toISOString().slice(0, 10);
    const prox = d.encuentros.find((e) => e.fecha >= hoy);
    if (!prox) return { texto: '<p>Todavía no está cargada la fecha del próximo encuentro. Preguntale al profe.</p>' };
    const f = new Date(`${prox.fecha}T12:00:00`).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
    const dd = diasHasta(`${prox.fecha}T06:00:00-03:00`);
    const examen = d.encuentros.find((e) => e.fecha >= hoy && e.es_examen);
    const fx = examen && new Date(`${examen.fecha}T12:00:00`).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
    return { texto: `<p>${prox.es_examen ? '📝' : '📅'} Próximo encuentro en la escuela: <b>${h(f)}</b>${dd > 0 ? ` (faltan ${dd} días)` : ''}.${prox.es_examen ? ' <b>¡Ese día es examen!</b>' : ''}</p><p>Las tareas de la estadía vencen ese día a las 6:00.</p>${examen && examen !== prox ? `<p>📝 El próximo examen es el <b>${h(fx)}</b>.</p>` : ''}`,
      opciones: [opcion('📋 ¿Qué tengo que llevar hecho?', 'faltan'), aMisClases()] };
  },

  async ayuda() {
    return {
      texto: '<p>¿Con qué necesitás ayuda?</p>',
      opciones: [
        opcion('📷 ¿Cómo entrego una tarea de carpeta?', 'h_foto'),
        opcion('📝 ¿Cómo hago una práctica?', 'h_practica'),
        opcion('📚 Me faltó una clase, ¿cómo la recupero?', 'h_falte'),
        opcion('🖥️ ¿Cómo veo la presentación de la clase?', 'h_presentacion'),
        opcion('📵 No tengo señal o no puedo sacar fotos', 'h_senal'),
        opcion('🗒️ ¿Cómo se arma mi nota?', 'h_nota'),
        opcion('📲 Instalar el aula en el celular', 'h_instalar'),
        opcion('🔑 Mi clave', 'h_clave'),
        opcion('🙈 ¿Cómo escondo a Irũ?', 'h_esconder'),
      ],
    };
  },
  async h_foto() {
    return { texto: `<ol class="chat-pasos"><li>Resolvé la tarea <b>en tu carpeta</b>, con letra clara y el título que pide.</li>
      <li>Entrá a la clase y buscá la tarea. Tocá <b>📷 Sacar o elegir foto</b> (hasta 3 fotos, derechas y con luz).</li>
      <li>Si querés, dejale un comentario al profe.</li><li>Tocá <b>Entregar</b>. Si no tocás Entregar, el profe no la ve.</li></ol>
      <p>Después el profe la <b>visa ✓</b> (con nota) o te pide que la <b>rehagas</b>: lo ves en la misma tarea.</p>`,
      opciones: [opcion('📋 ¿Qué me falta entregar?', 'faltan'), aMisClases()] };
  },
  async h_practica() {
    return { texto: `<ol class="chat-pasos"><li>Leé el apunte de la clase.</li><li>En la clase, tocá <b>Empezar</b> en la práctica.</li>
      <li>Respondé todo y tocá <b>Enviar</b>: se corrige sola y te muestra qué acertaste.</li></ol>
      <p>Las <b>autoevaluaciones</b> las podés repetir las veces que quieras. Las <b>prácticas integradoras</b> tienen pocos intentos: leé bien antes. Siempre vale tu <b>mejor</b> intento.</p>`,
      opciones: [opcion('📋 ¿Qué prácticas me faltan?', 'faltan'), aMisClases()] };
  },
  async h_falte() {
    return { texto: `<p>¡Tranqui! Todas las clases publicadas quedan en <b>Mis clases</b>, adentro del botón de su cuatrimestre (tocalo para desplegarlo). Para ponerte al día:</p>
      <ol class="chat-pasos"><li>Abrí la clase que te faltó.</li><li>Leé el apunte y mirá la presentación.</li><li>Hacé la autoevaluación y copiá en tu carpeta lo que se vio.</li>
      <li>Hacé la tarea y entregala con foto. Si ya venció, igual se acepta: queda "fuera de término".</li></ol>
      <p>Si una práctica con nota ya se cerró, mandale una consulta al profe.</p>`,
      opciones: [aMisClases(), opcion('🔎 Buscar la clase', 'buscar'), opcion('📋 Ver lo que me falta', 'faltan')] };
  },
  async h_senal() {
    return { texto: `<p>No pasa nada: <b>lo importante es tu carpeta</b>.</p><ul class="chat-lista"><li>Hacé las tareas igual en la carpeta.</li>
      <li>Cuando tengas señal (en la escuela, en el pueblo), sacá las fotos y entregá. Se aceptan aunque estén fuera de término.</li>
      <li>Si no podés sacar fotos, llevá la carpeta al encuentro y mostrásela al profe: él te puede poner la nota a mano.</li>
      <li>Avisale por una consulta o en clase.</li></ul>` ,
      opciones: [irA('✍️ Avisarle al profe', '#consultas', () => document.querySelector('#consultas .wa-fila')?.click())] };
  },
  async h_nota() {
    return { texto: `<p>Cada cuatrimestre tenés 3 notas y la del cuatrimestre es el promedio:</p><ul class="chat-lista">
      <li><b>Carpeta:</b> promedio de las notas de las tareas de carpeta que el profe visa. Si no pudiste mandar fotos, el profe puede ponerte la nota mirando tu carpeta.</li>
      <li><b>Trabajo:</b> promedio de tus autoevaluaciones y prácticas integradoras (vale tu mejor intento) y de los trabajos que el profe califica en clase, como una exposición o un TP en papel.</li>
      <li><b>Examen:</b> la prueba escrita en la escuela.</li></ul><p>Aprobás con <b>7</b>.</p>`,
      opciones: [opcion('📊 ¿Qué nota tengo?', 'notas'), irA('📊 Ver Mi progreso', '#mi-progreso')] };
  },
  async h_presentacion() {
    return { texto: `<ol class="chat-pasos"><li>Entrá a la clase (en <b>Mis clases</b>, dentro de su cuatrimestre).</li>
      <li>En <b>Material</b>, tocá la que dice <b>Presentación · interactiva</b>.</li>
      <li>Se abre adentro del aula: pasá con las flechas o deslizando el dedo. Tiene preguntas y juegos.</li>
      <li>Para salir, tocá <b>✕ Cerrar</b> arriba.</li></ol><p>El <b>Apunte</b> se abre en PDF: lo podés descargar y leer sin señal.</p>`,
      opciones: [aMisClases(), opcion('🔎 Buscar la clase', 'buscar')] };
  },
  async h_esconder() {
    return { texto: '<p>Tocá la <b>✕</b> chiquita que tengo arriba a la izquierda del botón y me voy a tomar un mate 🧉.</p><p>Para llamarme de nuevo, tocá el <b>logo de la EFA</b> arriba de todo.</p>',
      opciones: [{ txt: '🙈 Esconderme ahora', fn: esconder }] };
  },
  async h_instalar() {
    return { texto: `<p><b>Android:</b> tocá el botón <b>Instalar app</b> arriba, o en Chrome el menú ⋮ → <b>Instalar aplicación</b>.</p>
      <p><b>iPhone:</b> en Safari tocá Compartir (□↑) → <b>Agregar a inicio</b>.</p><p>Queda un ícono con el emblema de la EFA, como cualquier app.</p>`,
      opciones: document.getElementById('btn-instalar')?.hidden === false ? [{ txt: '📲 Instalar ahora', fn: () => { cerrar(); document.getElementById('btn-instalar').click(); } }] : [] };
  },
  async h_clave() {
    return { texto: '<p>Tu usuario es tu <b>número de legajo</b>.</p><p>Para cambiar la clave tocá <b>Cambiar mi clave</b> (abajo en el inicio).</p><p>Si te olvidaste la clave, pedile al profe que te la reinicie: te da una nueva en un papelito.</p>',
      opciones: [{ txt: '🔑 Cambiar mi clave ahora', fn: () => { cerrar(); estado.acciones.irAInicio('#cambiar', () => document.getElementById('cambiar')?.click()); } }] };
  },

  // ---------- Docente: guía rápida (sin datos) ----------
  async docente() {
    return { texto: `<p>Soy ${NOMBRE}. Guía rápida del aula para el profe. ¿Qué querés hacer?</p>`, opciones: [
      opcion('📎 Subir material a una clase', 'd_material'), opcion('📅 Publicar o programar una clase', 'd_publicar'),
      opcion('✅ Visar tareas y poner nota', 'd_visar'), opcion('📊 Notas del cuatrimestre', 'd_notas'),
      opcion('📝 Calificar un trabajo hecho en clase', 'd_trabajos'), opcion('👥 Alumnos y claves', 'd_alumnos'),
      opcion('💬 Consultas de los alumnos', 'd_consultas'),
      ...(estado.acciones.esAdmin ? [irA('📅 Calendario de encuentros', '#calendario')] : []), opcion('🙈 Esconder a Irũ', 'h_esconder')] };
  },
  async d_material() { return { texto: '<p>Entrá al curso → la clase → elegí el tipo (Apunte, Presentación, Guía docente) <b>antes</b> de elegir el archivo y tocá <b>Subir archivo</b>. Acepta PDF, imagen o HTML: subí el apunte en PDF, no en Word.</p><p>Las presentaciones HTML se ven adentro del aula, con sus juegos. La guía docente no la ven los alumnos.</p>', opciones: aCursos('clases', '📚 Clases') }; },
  async d_publicar() { return { texto: '<p>En la clase: <b>Publicar ahora</b>, o elegí un encuentro y tocá <b>Programar</b> (se abre sola ese día a las 6:00). Las fechas de encuentro se cargan en el calendario del inicio; ahí también marcás con <b>Examen</b> el encuentro de la prueba. En cada tarea podés poner que venza el próximo encuentro.</p><p>Para volver a cargar una clase, abajo de todo está <b>Eliminar esta clase</b>. Si los alumnos ya trabajaron en ella, solo se puede con el <b>modo prueba</b> prendido.</p>', opciones: [...aCursos('clases', '📚 Clases'), ...(estado.acciones.esAdmin ? [irA('📅 Calendario de encuentros', '#calendario')] : [])] }; },
  async d_visar() { return { texto: '<p>En la clase, cada tarea muestra quién entregó. Tocá al alumno → mirá las fotos → poné la nota (1 a 10) y <b>Visar ✓</b>, o <b>Pedir que rehaga</b> con un comentario. La nota va a la Carpeta del alumno.</p>', opciones: aCursos('clases', '✅ Clases para visar') }; },
  async d_notas() { return { texto: `<p>Pestaña <b>Notas</b> del curso → elegí el cuatrimestre → tocá al alumno:</p><ul class="chat-lista">
      <li><b>Carpeta:</b> se arma sola con las notas de las tareas visadas. Si cargás <b>Carpeta a mano</b>, reemplaza a la automática; vaciala para volver a la automática.</li>
      <li><b>Examen:</b> la nota de la prueba en papel.</li>
      <li><b>Trabajo:</b> se arma solo con autoevaluaciones, prácticas y los trabajos que cargues a mano.</li></ul>
      <p>Nota = (Carpeta + Examen + Trabajo) ÷ 3. Tocá <b>Guardar notas</b> y después <b>Publicar</b> para que la vean (con <b>Ocultar</b> la sacás).</p>`,
      opciones: [...aCursos('notas', '📊 Notas'), opcion('📝 Calificar un trabajo hecho en clase', 'd_trabajos')] }; },
  async d_trabajos() { return { texto: `<p>Para una exposición, un TP en papel o un debate:</p><ol class="chat-pasos">
      <li>Pestaña <b>Notas</b> → <b>Trabajos del cuatrimestre</b>: escribí el nombre y tocá <b>Agregar</b>.</li>
      <li>Tocá cada alumno: aparece un campo con ese nombre <b>debajo de Examen</b>. Poné la nota (1 a 10).</li>
      <li>Tocá <b>Guardar notas</b>. La nota suma al promedio de Trabajo.</li></ol>
      <p>Se puede renombrar o eliminar (eliminar lo saca del promedio).</p>`, opciones: aCursos('notas', '📊 Notas') }; },
  async d_alumnos() { return { texto: '<p>Pestaña <b>Alumnos</b>: alta con lista, papelitos con clave, <b>Editar</b> para corregir nombre, reiniciar clave, dar de baja o eliminar. Con el <b>modo prueba</b> prendido (inicio) se puede eliminar aunque tenga actividad.</p>', opciones: aCursos('alumnos', '👥 Alumnos') }; },
  async d_consultas() { return { texto: '<p>Las consultas están en la pestaña <b>Consultas</b> de cada curso. El número en rojo es lo que tenés sin leer o sin responder. Cada consulta es privada entre vos y el alumno.</p><p>El administrador puede borrar todas las consultas del curso con el botón de abajo de la lista.</p>', opciones: aCursos('consultas', '💬 Consultas') }; },
};
