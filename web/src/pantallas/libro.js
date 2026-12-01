import { libroDelDictado, guardarTemaLibro, clasesDelDictado, marcarFeriadoLibro, restaurarClaseLibro, encuentros } from '../sesion.js';
import { h, fechaCorta } from '../util.js';

const MODALIDADES = { 'teorico': 'Teórico', 'practico': 'Práctico', 'teorico-practico': 'Teórico-práctico', 'feriado': 'Feriado' };
const HORAS = 3;

// Texto plano: saca negritas, cursivas y viñetas del markdown.
const plano = (t) => t.replace(/\*\*|\*|__|_/g, '').replace(/^\s*-\s+/gm, '').replace(/\s+/g, ' ').trim();
// Primera oración (o un recorte) de un texto.
const resumir = (t, max = 180) => {
  const p = plano(t);
  const o = p.match(/^.+?[.!?](?=\s|$)/)?.[0] ?? p;
  return o.length > max ? o.slice(0, max - 1).trimEnd() + '…' : o;
};

const recortar = (t, max) => (t.length > max ? t.slice(0, max - 1).replace(/\s+\S*$/, '') + '…' : t);
// Resumen de una sección: si arranca con una lista, nombra sus ítems en negrita; si no, su primera oración.
function resumenSeccion(texto) {
  const lineas = texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lineas.length) return '';
  if (/^-\s/.test(lineas[0])) {
    const items = lineas.filter((l) => /^-\s/.test(l)).map((l) => plano(l.match(/\*\*(.+?)\*\*/)?.[1] ?? l).replace(/[:.]$/, ''));
    return (recortar(items.join(', '), 140) + '.').replace(/([?!.])\.$/, '$1');
  }
  return resumir(lineas.join(' '), 140);
}

// Secciones del apunte: cada subtítulo (## o ###) con el texto que tiene debajo.
function secciones(contenido) {
  const out = []; let actual = null;
  for (const linea of (contenido ?? '').split(/\r?\n/)) {
    const m = linea.match(/^#{1,3}\s+(.+?)\s*$/);
    if (m) { actual = { titulo: plano(m[1]), texto: '' }; out.push(actual); }
    else if (actual) actual.texto += linea + '\n';
  }
  // Los subtítulos de organización (pregunta del ciclo, repaso, estadía…) no son temas: su texto pasa al tema siguiente.
  const temas = []; let arrastre = '';
  for (const s of out) {
    // "Qué vimos hoy" es el tema central: se nombra con su primer concepto en negrita (ej.: "La economía").
    if (/^qu[ée] vimos hoy$/i.test(s.titulo)) {
      const clave = s.texto.match(/\*\*(.+?)\*\*/)?.[1];
      if (clave) { temas.push({ titulo: clave.charAt(0).toUpperCase() + clave.slice(1), texto: s.texto }); continue; }
    }
    if (NO_TEMA.test(s.titulo)) { if (/^qu[ée] vimos/i.test(s.titulo)) arrastre += s.texto; continue; }
    temas.push({ titulo: s.titulo, texto: arrastre + s.texto }); arrastre = '';
  }
  return temas;
}
const NO_TEMA = /^(la pregunta del ciclo|pregunta del ciclo|qu[ée] vimos hoy|para repasar|para el fin de semana|estad[ií]a.*|tarea.*|actividades?|cierre|introducci[oó]n)$/i;

// Arma las 3 horas cátedra de una clase a partir de su apunte y sus actividades.
export function horasDeClase(c) {
  const secs = secciones(c.contenido);
  const acts = (c.actividades ?? []).map((a) => a.titulo).filter(Boolean);
  const grupos = Array.from({ length: HORAS }, () => []);
  if (secs.length) {
    // Reparte los subtítulos en orden, lo más parejo posible.
    secs.forEach((s, i) => grupos[Math.min(HORAS - 1, Math.floor(i * HORAS / secs.length))].push(s));
  }
  return grupos.map((g, i) => {
    const ultima = i === HORAS - 1;
    let titulo = g.map((s) => s.titulo).join(' · ');
    // Una oración: la idea principal del primer tema de la hora (si es una lista, sus ítems).
    let descripcion = g.length ? resumenSeccion(g[0].texto) : '';
    if (!titulo) titulo = i === 0 ? (c.titulo ?? 'Clase') : 'Continuación del tema';
    if (!descripcion && i === 0) descripcion = resumir(c.objetivos ?? '');
    if (ultima && acts.length) descripcion = [descripcion, `Actividades: ${acts.join('; ')}.`].filter(Boolean).join(' ');
    return { hora_catedra: i + 1, titulo, descripcion, modalidad: ultima && acts.length ? 'teorico-practico' : 'teorico' };
  });
}

// Libro de temas: por cada clase (semana), 3 filas (una por hora cátedra) armadas desde el apunte.
// Lo que se edita a mano o el feriado se guarda en la base y reemplaza a lo automático.
export async function pantallaLibro(caja, { dictadoId, curso, materia }) {
  caja.innerHTML = '<p class="espera">Armando el libro de temas…</p>';
  const [lib, cl, enc] = await Promise.all([libroDelDictado(dictadoId), clasesDelDictado(dictadoId), encuentros()]);
  if (!caja.isConnected) return;
  if (lib.error || cl.error) { caja.innerHTML = `<p class="error">${h(lib.error || cl.error)}</p>`; return; }
  const feriadosCal = new Set((enc.lista ?? []).filter((e) => e.es_feriado).map((e) => e.fecha));
  const clases = (cl.clases ?? []).slice().sort((a, b) => a.numero - b.numero);
  const hoy = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' });

  const armar = (c) => {
    const guardadas = lib.lista.filter((t) => t.clase_id === c.id);
    const feriado = guardadas.some((t) => t.modalidad === 'feriado') || (c.fecha && feriadosCal.has(c.fecha));
    if (feriado) return { feriado: true, aMano: guardadas.length > 0, horas: [1, 2, 3].map((n) => ({ hora_catedra: n, titulo: 'Feriado', descripcion: 'No se dictó clase.', modalidad: 'feriado' })) };
    const auto = horasDeClase(c);
    const horas = auto.map((a) => guardadas.find((t) => t.hora_catedra === a.hora_catedra) ?? a);
    return { feriado: false, aMano: guardadas.length > 0, horas };
  };
  const libro = clases.map((c) => ({ c, ...armar(c) }));

  const textoClase = ({ c, horas }) => [`Clase ${c.numero}${c.fecha ? ' · ' + fechaCorta(c.fecha) : ''} · ${c.titulo}`,
    ...horas.map((x) => `Hora ${x.hora_catedra} (${MODALIDADES[x.modalidad]}): ${x.titulo}${x.modalidad === 'feriado' ? '' : ' — ' + x.descripcion}`)].join('\n');

  caja.innerHTML = `
    <h2>Libro de temas</h2>
    <p class="nota">Cada clase son 3 horas cátedra. Los temas salen solos del apunte de la clase; si algo no coincide con lo que diste, tocá <b>Editar</b> en esa hora. Si esa semana fue feriado, tocá <b>Feriado</b>.</p>
    <p class="error" id="err-libro" hidden></p>
    ${libro.length ? libro.map((x, i) => `
      <section class="grupo-libro ${x.feriado ? 'es-feriado' : ''}" data-i="${i}">
        <h3>Clase ${h(x.c.numero)}${x.c.fecha ? ` · ${h(fechaCorta(x.c.fecha))}` : ''}<small>${h(x.c.titulo)}</small></h3>
        <table class="tabla-libro"><thead><tr><th>Hora</th><th>Temas</th><th>Qué se trabajó</th></tr></thead><tbody>
          ${x.horas.map((t) => `<tr data-hora="${t.hora_catedra}">
            <td>${t.hora_catedra}.ª</td>
            <td><strong>${h(t.titulo)}</strong><span class="chip ${t.modalidad === 'feriado' ? 'alerta' : t.modalidad === 'teorico' ? 'info' : 'ok'}">${MODALIDADES[t.modalidad]}</span></td>
            <td>${h(t.descripcion)}${x.feriado ? '' : ` <button class="btn-chico" data-editar>Editar</button>`}</td></tr>`).join('')}
        </tbody></table>
        <div class="en-linea acciones-libro">
          <button class="btn-chico" data-copiar>Copiar para el libro</button>
          ${x.feriado ? '' : '<button class="btn-chico" data-feriado>Feriado</button>'}
          ${x.aMano ? `<button class="btn-chico" data-restaurar>${x.feriado ? 'Quitar feriado' : 'Volver a lo automático'}</button>` : ''}
          ${x.feriado && !x.aMano ? '<small class="gris">Marcado como feriado en el calendario.</small>' : ''}
        </div>
      </section>`).join('') : '<div class="vacio"><p>Todavía no hay clases cargadas en este curso.</p></div>'}
    <p class="gris">${h(materia)} · ${h(curso.nombre)}</p>`;

  const err = caja.querySelector('#err-libro');
  const fallo = (m) => { err.textContent = m; err.hidden = false; err.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
  const recargar = () => pantallaLibro(caja, { dictadoId, curso, materia });

  caja.querySelectorAll('.grupo-libro').forEach((sec) => {
    const x = libro[Number(sec.dataset.i)];
    const fecha = x.c.fecha ?? hoy;
    sec.querySelector('[data-copiar]').addEventListener('click', async (ev) => {
      try { await navigator.clipboard.writeText(textoClase(x)); ev.target.textContent = '✓ Copiado'; }
      catch { fallo('No se pudo copiar automáticamente. Seleccioná el texto de la tabla y copialo a mano.'); }
    });
    sec.querySelector('[data-feriado]')?.addEventListener('click', async (ev) => {
      const b = ev.target;
      if (!b.dataset.seguro) { b.dataset.seguro = '1'; b.textContent = '¿Fue feriado? Tocá de nuevo'; return; }
      const r = await marcarFeriadoLibro(dictadoId, fecha, x.c.id); r.error ? fallo(r.error) : recargar();
    });
    sec.querySelector('[data-restaurar]')?.addEventListener('click', async () => {
      const r = await restaurarClaseLibro(dictadoId, x.c.id); r.error ? fallo(r.error) : recargar();
    });
    sec.querySelectorAll('[data-editar]').forEach((b) => b.addEventListener('click', () => {
      const tr = b.closest('tr'); const hora = Number(tr.dataset.hora);
      const t = x.horas.find((y) => y.hora_catedra === hora);
      tr.innerHTML = `<td>${hora}.ª</td><td colspan="2"><form class="tema-form">
        <label>Temas<input name="titulo" maxlength="200" value="${h(t.titulo)}" required></label>
        <label>Qué se trabajó<textarea name="descripcion" rows="3" maxlength="600">${h(t.descripcion)}</textarea></label>
        <fieldset class="modalidad">${['teorico', 'practico', 'teorico-practico'].map((v) => `<label><input type="radio" name="modalidad" value="${v}"${t.modalidad === v ? ' checked' : ''}> ${MODALIDADES[v]}</label>`).join('')}</fieldset>
        <div class="en-linea"><button class="btn-chico">Guardar</button><button type="button" class="btn-chico" data-cancelar>Cancelar</button></div></form></td>`;
      tr.querySelector('[data-cancelar]').onclick = recargar;
      tr.querySelector('form').addEventListener('submit', async (ev) => {
        ev.preventDefault(); const f = ev.target;
        const r = await guardarTemaLibro(dictadoId, { id: t.id ?? null, clase_id: x.c.id, fecha, hora_catedra: hora,
          titulo: f.titulo.value, descripcion: f.descripcion.value, modalidad: f.modalidad.value });
        r.error ? fallo(r.error) : recargar();
      });
    }));
  });
}
