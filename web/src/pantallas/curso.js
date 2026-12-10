import { alumnosDelCurso, altaAlumnos, resetearClave, clasesDelDictado, urlsFirmadas, limpiarFotosBajas, corregirAlumno, bajaAlumno, eliminarAlumnos } from '../sesion.js';
import { h, parsearLista, fechaCorta, avatar } from '../util.js';
import { pantallaNotas } from './notas.js';
import { pantallaLibro } from './libro.js';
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

export function pantallaCurso(raiz, { dictadoId, curso, materia, esAdmin, pestania, alCambiarPestania, alAbrirClase }, alVolver) {
  const encabezado = `<h1>${h(curso.nombre)}</h1><p class="materia">${h(materia)}</p>`;
  const pestanias = (activa) => `<div class="pestanias" role="tablist">
      <button role="tab" id="tab-clases" aria-selected="${activa === 'clases'}">Clases</button>
      <button role="tab" id="tab-alumnos" aria-selected="${activa === 'alumnos'}">Alumnos</button>
      <button role="tab" id="tab-notas" aria-selected="${activa === 'notas'}">Notas</button>
      <button role="tab" id="tab-libro" aria-selected="${activa === 'libro'}">Libro</button>
      <button role="tab" id="tab-consultas" aria-selected="${activa === 'consultas'}">Consultas<b class="globo" data-globo hidden></b></button></div>`;
  const titulo = encabezado;
  // Cada pestaña toma un turno; si el docente cambia de pestaña mientras algo carga, la carga vieja no pisa la nueva.
  let turno = 0;
  const activarPestanias = () => {
    raiz.querySelectorAll('.pestanias [id^="tab-"]').forEach((t) => t.addEventListener('click', () => alCambiarPestania(t.id.slice(4))));
    raiz.querySelector('#tab-clases')?.addEventListener('click', clases);
    raiz.querySelector('#tab-alumnos')?.addEventListener('click', () => lista());
    raiz.querySelector('#tab-notas')?.addEventListener('click', notas);
    raiz.querySelector('#tab-libro')?.addEventListener('click', libro);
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
    panelConsultas(raiz.querySelector('#consultas'), { rol: 'docente', dictadoId, esAdmin, alCambiar: globo });
  }

  function notas() {
    ++turno;
    raiz.innerHTML = `<section class="tarjeta">${encabezado}${pestanias('notas')}<div id="notas"></div>
      <button class="btn sec" id="volver">Volver</button></section>`;
    activarPestanias();
    raiz.querySelector('#volver').addEventListener('click', alVolver);
    pantallaNotas(raiz.querySelector('#notas'), { dictadoId, curso, materia });
  }

  function libro() {
    ++turno;
    raiz.innerHTML = `<section class="tarjeta">${encabezado}${pestanias('libro')}<div id="libro"></div>
      <button class="btn sec" id="volver">Volver</button></section>`;
    activarPestanias();
    raiz.querySelector('#volver').addEventListener('click', alVolver);
    pantallaLibro(raiz.querySelector('#libro'), { dictadoId, curso, materia });
  }

  async function clases() {
    const mio = ++turno;
    raiz.innerHTML = `<section class="tarjeta">${encabezado}${pestanias('clases')}<p class="espera">Cargando clases…</p></section>`;
    const cargando = raiz.firstElementChild;
    activarPestanias();
    const r = await clasesDelDictado(dictadoId);
    if (mio !== turno || !cargando.isConnected) return; // cambió de pestaña o se fue al inicio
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
      alAbrirClase(cl[b.dataset.i].id)));
  }

  async function lista(modo = '', aviso = '') {
    const mio = ++turno;
    raiz.innerHTML = `<section class="tarjeta">${titulo}${pestanias('alumnos')}<p class="espera">Cargando alumnos…</p></section>`;
    const cargando = raiz.firstElementChild;
    const r = await alumnosDelCurso(curso.id);
    const filas = r.lista ?? [];
    const fotos = await urlsFirmadas('perfiles', filas.map((a) => a.foto_ruta).filter(Boolean));
    if (mio !== turno || !cargando.isConnected) return; // cambió de pestaña o se fue al inicio
    if (esAdmin) limpiarFotosBajas();
    const borrar = modo === 'borrar';
    raiz.innerHTML = `
      <section class="tarjeta">
        ${titulo}${pestanias('alumnos')}
        ${r.error ? `<p class="error">${h(r.error)}</p>` : ''}
        ${aviso ? `<p class="ok-texto">${aviso}</p>` : ''}
        <h2>Alumnos (${filas.filter((a) => a.activo).length}${filas.some((a) => !a.activo) ? ` + ${filas.filter((a) => !a.activo).length} de baja` : ''})</h2>
        ${borrar ? '<p class="aviso"><b>Eliminar alumnos.</b> Marcá los que querés borrar. Se borran del todo, con su usuario. Si el alumno tiene actividad (tareas, prácticas, notas o consultas), solo se puede con el <b>modo prueba</b> prendido (pantalla de inicio) y se borra también todo lo que hizo; si no, dalo de baja.</p>' : ''}
        ${filas.length ? `<ul class="alumnos">${filas.map((a, i) => `
          <li class="${a.activo ? '' : 'inactivo'}" data-i="${i}">
            ${borrar ? `<input type="checkbox" class="marca-borrar" value="${a.id}" aria-label="Eliminar a ${h(a.apellido)}, ${h(a.nombre)}">` : ''}
            ${avatar(fotos[a.foto_ruta], a.nombre, a.apellido)}
            <div class="crece"><strong>${h(a.apellido)}, ${h(a.nombre)}</strong><span>Legajo ${h(a.legajo)}${a.activo ? '' : ' · dado de baja'}</span></div>
            ${esAdmin && !borrar ? '<button class="btn-chico" data-editar>Editar</button>' : ''}
            <div class="panel-alumno" hidden></div>
          </li>`).join('')}</ul>`
          : '<div class="vacio"><p>Todavía no hay alumnos en este curso.</p></div>'}
        <p class="error" id="err-alumnos" hidden></p>
        <div id="reseteo"></div>
        ${esAdmin && borrar ? '<button class="btn" id="borrar-sel" disabled>Eliminar seleccionados</button><button class="btn sec" id="cancelar-borrar">Cancelar</button>' : ''}
        ${esAdmin && !borrar ? '<button class="btn" id="alta">Dar de alta alumnos</button>' : ''}
        ${esAdmin && !borrar && filas.length ? '<button class="btn sec" id="modo-borrar">Eliminar alumnos</button>' : ''}
        ${borrar ? '' : '<button class="btn sec" id="volver">Volver</button>'}
      </section>`;
    raiz.querySelector('#volver')?.addEventListener('click', alVolver);
    activarPestanias();
    const err = raiz.querySelector('#err-alumnos');
    const mostrarError = (m) => { err.textContent = m; err.hidden = false; err.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
    raiz.querySelector('#alta')?.addEventListener('click', formularioAlta);
    raiz.querySelector('#modo-borrar')?.addEventListener('click', () => lista('borrar'));
    raiz.querySelector('#cancelar-borrar')?.addEventListener('click', () => lista());
    raiz.querySelectorAll('[data-editar]').forEach((b) => b.addEventListener('click', () => panelAlumno(b.closest('li'), filas[b.closest('li').dataset.i], mostrarError)));

    // Eliminación de varios a la vez (con confirmación de dos toques)
    const btnSel = raiz.querySelector('#borrar-sel');
    if (btnSel) {
      const marcados = () => [...raiz.querySelectorAll('.marca-borrar:checked')].map((x) => Number(x.value));
      raiz.querySelectorAll('.marca-borrar').forEach((x) => x.addEventListener('change', () => {
        const n = marcados().length; btnSel.disabled = !n; delete btnSel.dataset.seguro;
        btnSel.textContent = n ? `Eliminar ${n} alumno${n > 1 ? 's' : ''}` : 'Eliminar seleccionados';
      }));
      btnSel.addEventListener('click', async () => {
        const ids = marcados(); if (!ids.length) return;
        if (!btnSel.dataset.seguro) { btnSel.dataset.seguro = '1'; btnSel.textContent = `¿Seguro? Se borran ${ids.length} del todo. Tocá otra vez`; return; }
        btnSel.disabled = true; btnSel.textContent = 'Eliminando…';
        const x = await eliminarAlumnos(ids);
        if (x.error) { btnSel.disabled = false; delete btnSel.dataset.seguro; btnSel.textContent = `Eliminar ${ids.length}`; return mostrarError(x.error); }
        const nombreDe = (id) => { const a = filas.find((f) => f.id === id); return a ? `${a.apellido}, ${a.nombre}` : `#${id}`; };
        const msj = `${x.eliminados.length} eliminado${x.eliminados.length === 1 ? '' : 's'}.`
          + (x.errores.length ? ` No se eliminaron: ${x.errores.map((e) => `${h(nombreDe(e.id))} (${h(e.error.replace(/^.*?No se puede eliminar: /, ''))})`).join('; ')}.` : '');
        lista('', msj);
      });
    }
  }

  // Panel de un alumno: corregir nombre, reiniciar clave, baja/reactivar, eliminar.
  function panelAlumno(li, a, mostrarError) {
    const panel = li.querySelector('.panel-alumno');
    if (!panel.hidden) { panel.hidden = true; return; }
    raiz.querySelectorAll('.panel-alumno').forEach((p) => { p.hidden = true; });
    panel.hidden = false;
    panel.innerHTML = `
      <form class="corregir">
        <label>Apellido<input name="apellido" value="${h(a.apellido)}" maxlength="80" autocomplete="off"></label>
        <label>Nombre<input name="nombre" value="${h(a.nombre)}" maxlength="80" autocomplete="off"></label>
        <button class="btn-chico">Guardar nombre</button>
      </form>
      <div class="acciones-alumno">
        ${a.activo ? `<button class="btn-chico" data-legajo="${h(a.legajo)}">Reiniciar clave</button>` : ''}
        <button class="btn-chico" data-baja>${a.activo ? 'Dar de baja' : 'Reactivar'}</button>
        <button class="btn-chico" data-eliminar>Eliminar alumno</button>
      </div>
      <p class="nota">${a.activo ? '<b>Dar de baja</b>: deja de figurar en las planillas y no puede usar el aula; se guarda todo lo que hizo. <b>Eliminar</b>: lo borra del todo; si tiene actividad, solo en modo prueba.' : 'Dado de baja: tocá <b>Reactivar</b> para que vuelva al curso con todo su historial.'}</p>`;
    panel.querySelector('.corregir').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = ev.target; const x = await corregirAlumno(a.id, f.apellido.value, f.nombre.value);
      x.error ? mostrarError(x.error) : lista('', `Corregido: ${h(f.apellido.value.trim())}, ${h(f.nombre.value.trim())}.`);
    });
    panel.querySelector('[data-legajo]')?.addEventListener('click', (ev) => pedirReseteo(ev.currentTarget));
    const dosToques = (b, texto, accion) => b.addEventListener('click', async () => {
      if (!b.dataset.seguro) { b.dataset.seguro = '1'; b.textContent = texto; return; }
      b.disabled = true; await accion();
    });
    dosToques(panel.querySelector('[data-baja]'), a.activo ? '¿Seguro? Tocá otra vez para darlo de baja' : '¿Reactivar? Tocá otra vez', async () => {
      const x = await bajaAlumno(a.id, a.activo);
      x.error ? mostrarError(x.error) : lista('', `${h(a.apellido)}, ${h(a.nombre)}: ${a.activo ? 'dado de baja' : 'reactivado'}.`);
    });
    dosToques(panel.querySelector('[data-eliminar]'), '¿Seguro? Se borra del todo. Tocá otra vez', async () => {
      const x = await eliminarAlumnos([a.id]);
      if (x.error) { const be = panel.querySelector('[data-eliminar]'); delete be.dataset.seguro; be.disabled = false; be.textContent = 'Eliminar alumno'; return mostrarError(x.error); }
      if (x.errores?.length) {
        const be = panel.querySelector('[data-eliminar]');
        delete be.dataset.seguro; be.disabled = false; be.textContent = 'Eliminar alumno';
        return mostrarError(x.errores[0].error);
      }
      lista('', `${h(a.apellido)}, ${h(a.nombre)}: eliminado.`);
    });
  }

  // Dos toques para confirmar (sin ventanas emergentes).
  async function pedirReseteo(boton) {
    if (!boton.dataset.seguro) {
      raiz.querySelectorAll('[data-legajo][data-seguro]').forEach((o) => { delete o.dataset.seguro; o.textContent = 'Reiniciar clave'; });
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
    caja.querySelector('#listo-clave').addEventListener('click', () => lista());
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
    raiz.querySelector('#cancelar').addEventListener('click', () => lista());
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
    raiz.querySelector('#listo').addEventListener('click', () => lista());
  }

  ({ alumnos: () => lista(), notas, libro, consultas }[pestania] ?? clases)();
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
