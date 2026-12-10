// 10/12: cada tarjeta abre su pantalla y el botón Atrás del celular vuelve a la anterior. Modo demo.
import { ir } from './ir.mjs';
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
const srv = spawn('python3', ['-m', 'http.server', '4188', '-d', 'dist-demo'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1200));
const res = []; const errores = []; const ok = (c, n) => res.push([Boolean(c), n]);
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 360, height: 760 } })).newPage();
p.on('pageerror', (e) => errores.push(e.message));
const entrar = async (u, c) => { await p.waitForSelector('#f-ingreso'); await p.fill('#usuario', u); await p.fill('#clave', c); await p.click('text=Entrar'); await p.waitForSelector('.accesos2'); };
const atras = async () => { await p.evaluate(() => history.back()); await p.waitForTimeout(700); };
try {
  await p.goto('http://localhost:4188/');
  await entrar('202801', 'Mandioca28');
  ok((await p.locator('main > :visible').count()) === 2, 'inicio: solo la portada y los botones');
  for (const v of ['clases', 'encuentros', 'consultas', 'notas', 'datos']) {
    await ir(p, v);
    ok(await p.isHidden('.accesos2') && (await p.locator('main > .vista:visible').count()) === 1, `${v}: abre sola, en su pantalla`);
    await atras(); ok(await p.isVisible('.accesos2'), `${v}: Atrás vuelve al inicio`);
  }
  await ir(p, 'clases'); await p.click('#mis-clases .cuatri summary >> nth=0'); await p.click('#mis-clases .curso'); await p.waitForSelector('.clase h1');
  await p.click('#chat-boton'); await p.waitForSelector('.chat-op'); await atras();
  ok(await p.isHidden('#chat-panel') && await p.isVisible('.clase h1'), 'con Irũ abierto, Atrás solo lo cierra');
  await p.evaluate(() => document.querySelector('#volver').click()); await p.waitForSelector('#mis-clases .cuatri');
  ok(true, 'Volver desde la clase deja en Mis clases');
  await atras(); ok(await p.isVisible('.accesos2'), 'y Atrás, en el inicio (sin pasos repetidos)');
  await p.waitForTimeout(1000); await p.click('#btn-salir');
  await entrar('docente@demo', 'Docente2027');
  await ir(p, 'consultas'); await p.click('[data-vista=consultas] .curso >> nth=0'); await p.waitForSelector('#tab-consultas[aria-selected=true]');
  ok(true, 'docente: Consultas → curso abre directo en Consultas');
  await atras(); ok(await p.isVisible('[data-vista=consultas] h1'), 'docente: Atrás vuelve a la lista de consultas');
  await ir(p, 'materias'); await p.click('.materia-card >> nth=0'); await p.click('text=Clase 1 · Oferta'); await p.waitForSelector('[data-html]');
  await p.click('[data-html]'); await p.waitForSelector('.visor-html iframe'); await atras();
  ok((await p.locator('.visor-html').count()) === 0 && await p.isVisible('#eliminar-clase'), 'docente: con la presentación abierta, Atrás solo la cierra');
  await atras(); await p.waitForSelector('text=Clase 2 · Controles'); ok(await p.isVisible('#tab-clases'), 'docente: Atrás de la clase al curso');
  await p.click('#tab-notas'); await p.waitForSelector('.planilla'); await p.click('#btn-inicio'); await p.waitForSelector('.accesos2');
  ok(await p.evaluate(() => history.state.n === 0), 'el logo vuelve al inicio sin dejar pantallas atrás');
  // Celular compartido: otro usuario no cae en pantallas del anterior
  await ir(p, 'materias'); await p.click('.materia-card >> nth=0'); await p.waitForSelector('.lista .curso'); await p.waitForTimeout(800);
  await p.click('#btn-salir'); await entrar('202801', 'Mandioca28'); await atras();
  ok(await p.isVisible('.accesos2') && await p.isVisible('text=Hola, Bruno'), 'otro usuario en el mismo celular: Atrás no abre lo del anterior');
} catch (e) { ok(false, 'excepción: ' + e.message.split('\n')[0]); await p.screenshot({ path: '/tmp/atras_error.png' }); }
for (const [c, n] of res) console.log((c ? 'OK    ' : 'FALLA ') + n);
console.log(`${res.filter((x) => x[0]).length}/${res.length} pruebas OK`); console.log(res.every((x) => x[0]) ? 'TODO OK' : 'HAY FALLAS');
console.log('Errores de pagina: ' + (errores.length ? errores.join(' | ') : 'ninguno'));
await b.close(); srv.kill();
process.exit(res.every((x) => x[0]) && !errores.length ? 0 : 1);
