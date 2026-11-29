import { alumnosDelCurso, altaAlumnos, resetearClave, clasesDelDictado, urlsFirmadas, limpiarFotosBajas } from '../sesion.js';
import { h, parsearLista, fechaCorta, avatar } from '../util.js';
import { pantallaClaseDocente } from './clase-docente.js';
import { pantallaNotas } from './notas.js';
import { panelConsultas, pendientesDocente } from './consultas.js';
import { listaConsultas } from '../sesion.js';

const urlAula = () => new URL(import.meta.env.BASE_URL, location.href).href.replace(/[?#].*$/, '');

// Papelitos para recortar y entregar en mano. Se imprimen; las claves no se guardan en ningún lado.
function papelitos(creados, curso) {
  return `<div class="papelitos">${creados.map((a) => `
    <div class="papelito">
      <strong>E.F.A. “Renacer” · Aula virtual</strong>
      <span>${h(a.apellido)}, ${h(a.nombre)} · ${h(curso)}</span>
      <div class="dato"><span>Usuario (legajo)</span><b>${h(a.legajo)}</b></div>
      <div class="dato"><span>Clave inicial</span><b class="clave">${h(a.clave)}</b></div>
      <small>Entrá en ${h(urlAula())} · Al entrar te va a pedir una clave nueva.</small>
    </div>`).join('')}</div>`;
}

export function pantallaCurso(raiz, { dictadoId, curso, materia, esAdmin }, alVolver) {
  const encabezado = `<h1>${h(curso.nombre)}</h1><p class="materia">${h(materia)}</p>`;
  const pestanias = (activa) => `<div class="pestanias" role="tablist">
      <button role="tab" id="tab-clases" aria-selected="${activa === 'clases'}">Clases</button>
      <button role="tab" id="tab-alumnos" aria-selected="${activa === 'alumnos'}">Alumnos</button>
      <button role="tab" id="tab-notas" aria-selected="${activa === 'notas'}">Notas</button>
      <button role="tab" id="tab-consultas" aria-selected="${activa === 'consultas'}">Consultas<b class="globo" data-globo hidden></b></button></div>`;
  const titulo = encabezado;
  // Cada pestaña toma un turno; si el docente cambia de pestaña mientras algo carga, la carga vieja no pisa la nueva.
  let turno = 0;
  const activarPestanias = () => {
    raiz.querySelector('#tab-clases')?.addEventListener('click', clases);
    raiz.querySelector('#tab-alumnos')?.addEventListener('click', lista);
    raiz.querySelector('#tab-notas')?.addEventListener('click', notas);
    raiz.querySelector('#tab-consultas')?.addEventListener('click', consultas);
    globo();
  };
  // Cantidad de consultas pendientes en la pestaña
  async function globo() {
    const { lista } = await listaConsultas(dictadoId);
    const b = raiz.querySelector('[data-globo]'); if (!b) return;
    const n = pendientesDocente(lista); b.hidden = !n; b.textContent = n;
  }

  function consultas() {
    ++turno;
    raiz.innerHTML = `<section class="tarjeta">${encabezado}${pestanias('consultas')}<div id="consultas"></div>
      <button class="btn sec" id="volver">Volver</button></section>`;
    activarPestanias();
    raiz.querySelector('#volver').addEventListener('click', alVolver);
    panelConsultas(raiz.querySelector('#consultas'), { rol: 'docente', dictadoId, alCambiar: globo });
  }

  function notas() {
    ++turno;
    raiz.innerHTML = `<section class="tarjeta">${encabezado}${pestanias('notas')}<div id="notas"></div>
      <button class="btn sec" id="volver">Volver</button></section>`;
    activarPestanias();
    raiz.querySelector('#volver').addEventListener('click', alVolver);
    pantallaNotas(raiz.querySelector('#notas'), { dictadoId, curso, materia });
  }

  async function clases() {
    const mio = ++turno;
    raiz.innerHTML = `<section class="tarjeta">${encabezado}${pestanias('clases')}<p class="espera">Cargando clases…</p></section>`;
    activarPestanias();
    const r = await clasesDelDictado(dictadoId);
    if (mio !== turno) return;
    const cl = r.clases ?? [];
    raiz.innerHTML = `
      <section class="tarjeta">
        ${encabezado}${pestanias('clases')}
        ${r.error ? `<p class="error">${h(r.error)}</p>` : ''}
        ${cl.length ? `<ul class="lista">${cl.map((c, i) => {
          const ents = c.actividades.flatMap((a) => a.entregas ?? []);
          const porCorregir = ents.filter((e) => e.estado === 'entregada').length;
          return `<li><button class="curso" data-i="${i}">
            <strong>Clase ${h(c.numero)} · ${h(c.titulo)}</strong>
            <span>${c.fecha ? h(fechaCorta(c.fecha)) + ' · ' : ''}${chipEstado(c)}
            ${porCorregir ? ` <em class="chip info">${porCorregir} para corregir</em>` : ''}</span><i aria-hidden="true">›</i></button></li>`;
        }).join('')}</ul>`
          : '<div class="vacio"><p><strong>Todavía no hay clases cargadas.</strong></p><p>Pasame el material de la clase en el chat y la cargo como borrador para que la revises y la publiques.</p></div>'}
        <button class="btn sec" id="volver">Volver</button>
      </section>`;
    activarPestanias();
    raiz.querySelector('#volver').addEventListener('click', alVolver);
    raiz.querySelectorAll('.curso').forEach((b) => b.addEventListener('click', () =>
      pantallaClaseDocente(raiz, { claseId: cl[b.dataset.i].id, curso }, clases)));
  }

  async function lista() {
    const mio = ++turno;
    raiz.innerHTML = `<section class="tarjeta">${titulo}${pestanias('alumnos')}<p class="espera">Cargando alumnos…</p></section>`;
    const r = await alumnosDelCurso(curso.id);
    const filas = r.lista ?? [];
    const fotos = await urlsFirmadas('perfiles', filas.map((a) => a.foto_ruta).filter(Boolean));
    if (mio !== turno) return;
    if (esAdmin) limpiarFotosBajas();
    raiz.innerHTML = `
      <section class="tarjeta">
        ${titulo}${pestanias('alumnos')}
        ${r.error ? `<p class="error">${h(r.error)}</p>` : ''}
        <h2>Alumnos (${filas.length})</h2>
        ${filas.length ? `<ul class="alumnos">${filas.map((a) => `
          <li class="${a.activo ? '' : 'inactivo'}">
            ${avatar(fotos[a.foto_ruta], a.nombre, a.apellido)}
            <div class="crece"><strong>${h(a.apellido)}, ${h(a.nombre)}</strong><span>Legajo ${h(a.legajo)}${a.activo ? '' : ' · dado de baja'}</span></div>
            ${esAdmin && a.activo ? `<button class="btn-chico" data-legajo="${h(a.legajo)}">Reiniciar clave</button>` : ''}
          </li>`).join('')}</ul>`
          : '<div class="vacio"><p>Todavía no hay alumnos en este curso.</p></div>'}
        <div id="reseteo"></div>
        ${esAdmin ? '<button class="btn" id="alta">Dar de alta alumnos</button>' : ''}
        <button class="btn sec" id="volver">Volver</button>
      </section>`;
    raiz.querySelector('#volver').addEventListener('click', alVolver);
    activarPestanias();
    raiz.querySelector('#alta')?.addEventListener('click', formularioAlta);
    raiz.querySelectorAll('[data-legajo]').forEach((b) => b.addEventListener('click', () => pedirReseteo(b)));
  }

  // Dos toques para confirmar (sin ventanas emergentes).
  async function pedirReseteo(boton) {
    if (!boton.dataset.seguro) {
      raiz.querySelectorAll('[data-seguro]').forEach((o) => { delete o.dataset.seguro; o.textContent = 'Reiniciar clave'; });
      boton.dataset.seguro = '1';
      boton.textContent = '¿Seguro? Tocá otra vez';
      return;
    }
    boton.disabled = true; boton.textContent = 'Generando…';
    const r = await resetearClave(boton.dataset.legajo);
    const caja = raiz.querySelector('#reseteo');
    if (r?.error) {
      caja.innerHTML = `<p class="error">${h(r.error)}</p>`;
      boton.disabled = false; delete boton.dataset.seguro; boton.textContent = 'Reiniciar clave';
      return;
    }
    const li = boton.closest('li');
    const [apellido, nombre] = li.querySelector('strong').textContent.split(', ');
    caja.innerHTML = `
      <div class="resultado">
        <p class="aviso">Clave nueva para ${h(apellido)}, ${h(nombre)}. <b>Se muestra una sola vez:</b> imprimila o anotala ahora.</p>
        ${papelitos([{ legajo: r.legajo, apellido, nombre, clave: r.clave }], curso.nombre)}
        <p class="nota">Si el alumno tenía el aula abierta, se le cierra la sesión y tiene que entrar con esta clave.</p>
        <button class="btn sec" id="imprimir">Imprimir</button>
        <button class="btn" id="listo-clave">Listo, ya la anoté</button>
      </div>`;
    caja.querySelector('#imprimir').addEventListener('click', () => window.print());
    caja.querySelector('#listo-clave').addEventListener('click', lista);
    boton.remove();
    caja.scrollIntoView({ behavior: 'smooth' });
  }

  function formularioAlta() {
    ++turno;
    raiz.innerHTML = `
      <section class="tarjeta">
        ${titulo}
        <h2>Dar de alta alumnos</h2>
        <p class="sub">Uno por línea, <b>primero el apellido</b>, coma, y después el nombre: <b>Pérez, Ana María</b>. También podés copiar las dos columnas de Excel y pegarlas acá.</p>
        <label for="texto">Lista de alumnos</label>
        <textarea id="texto" rows="8" placeholder="Pérez, Ana María&#10;Gómez, Juan Ignacio"></textarea>
        <div id="previa"></div>
        <button class="btn" id="revisar">Revisar lista</button>
        <button class="btn sec" id="cancelar">Cancelar</button>
      </section>`;
    const texto = raiz.querySelector('#texto');
    raiz.querySelector('#cancelar').addEventListener('click', lista);
    raiz.querySelector('#revisar').addEventListener('click', () => revisar(texto.value));
    texto.focus();
  }

  function revisar(valor) {
    const filas = parsearLista(valor);
    const malas = filas.filter((f) => f.error);
    const previa = raiz.querySelector('#previa');
    if (!filas.length) { previa.innerHTML = '<p class="error">La lista está vacía.</p>'; return; }
    previa.innerHTML = `
      <h2>Revisión (${filas.length})</h2>
      <ol class="revision">${filas.map((f) => `<li class="${f.error ? 'mal' : ''}">
        ${f.error ? `<span>${h(f.linea)}</span><em>${h(f.error)}</em>` : `<span>Apellido: <b>${h(f.apellido)}</b> · Nombre: <b>${h(f.nombre)}</b></span>`}
      </li>`).join('')}</ol>
      ${malas.length
        ? `<p class="error">Corregí ${malas.length === 1 ? 'la línea marcada' : `las ${malas.length} líneas marcadas`} y tocá "Revisar lista" de nuevo.</p>`
        : `<p class="aviso">Se van a crear <b>${filas.length}</b> cuenta${filas.length > 1 ? 's' : ''} en <b>${h(curso.nombre)}</b>. Cada alumno recibe un legajo nuevo y una clave inicial que se muestra <b>una sola vez</b>.</p>
           <button class="btn" id="crear">Crear ${filas.length} cuenta${filas.length > 1 ? 's' : ''}</button>`}`;
    raiz.querySelector('#crear')?.addEventListener('click', () => crear(filas));
  }

  async function crear(filas) {
    const btn = raiz.querySelector('#crear');
    btn.disabled = true; btn.textContent = 'Creando cuentas…';
    const r = await altaAlumnos(curso.id, filas.map(({ apellido, nombre }) => ({ apellido, nombre })));
    if (r?.error) { btn.disabled = false; btn.textContent = 'Reintentar'; raiz.querySelector('#previa').insertAdjacentHTML('beforeend', `<p class="error">${h(r.error)}</p>`); return; }
    const creados = r.creados ?? [], errores = r.errores ?? [];
    raiz.innerHTML = `
      <section class="tarjeta">
        ${titulo}
        <h2>Cuentas creadas: ${creados.length}</h2>
        ${errores.length ? `<p class="error">No se pudieron crear ${errores.length}: ${errores.map((e) => `${h(e.apellido)}, ${h(e.nombre)} (${h(e.error)})`).join('; ')}</p>` : ''}
        ${creados.length ? `<p class="aviso"><b>Las claves se muestran una sola vez.</b> Imprimí los papelitos ahora, recortalos y entregalos en mano. Si se pierde uno, usá "Reiniciar clave".</p>
          ${papelitos(creados, curso.nombre)}
          <button class="btn" id="imprimir">Imprimir papelitos</button>` : ''}
        <button class="btn sec" id="listo">Ya los imprimí, volver a la lista</button>
      </section>`;
    raiz.querySelector('#imprimir')?.addEventListener('click', () => window.print());
    raiz.querySelector('#listo').addEventListener('click', lista);
  }

  clases();
}

// Estado de la clase para el docente: publicada, programada (abre sola) o borrador.
export function chipEstado(c) {
  if (c.estado === 'publicada') return '<em class="chip ok">Publicada</em>';
  if (c.estado === 'programada') {
    const abierta = new Date(c.desbloquear_el) <= new Date();
    return abierta ? '<em class="chip ok">Abierta (programada)</em>'
      : `<em class="chip info">Se abre el ${h(new Date(c.desbloquear_el).toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric' }))}</em>`;
  }
  return '<em class="chip neutro">Borrador</em>';
}
