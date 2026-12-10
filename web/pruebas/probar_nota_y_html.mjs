// 011: presentación HTML en el visor aislado, tarea con nota al visar y "Mis notas de trabajo" del alumno. Modo demo.
// Uso: npx vite build --mode demo && node pruebas/probar_nota_y_html.mjs
import { ir } from './ir.mjs';
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
const FOTO = new URL('./foto_carpeta_prueba.jpg', import.meta.url).pathname;
const srv = spawn('python3', ['-m', 'http.server', '4184', '-d', 'dist-demo'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1200));
const res = []; const errores = []; const ok = (c, n) => res.push([Boolean(c), n]);
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
p.on('pageerror', (e) => errores.push(e.message));
const entrar = async (u, c) => { await p.waitForSelector('#f-ingreso'); await p.fill('#usuario', u); await p.fill('#clave', c); await p.click('text=Entrar'); };
try {
  await p.goto('http://localhost:4184/');
  await entrar('203001', 'Inicial23');
  await p.waitForSelector('#f-clave'); await p.fill('#nueva', 'Mandarina27'); await p.fill('#repetida', 'Mandarina27'); await p.click('text=Guardar clave');
  await ir(p, 'clases'); await p.waitForSelector('#mis-clases .cuatri'); await p.click('#mis-clases .cuatri summary >> nth=0'); await p.click('#mis-clases .curso');
  await p.waitForSelector('text=Tarea para la carpeta');
  ok(await p.isVisible('.botones-mat a.mat-presentacion'), 'alumna: ve el botón de la presentación');
  ok(await p.isVisible('text=lleva nota'), 'alumna: la tarea avisa que lleva nota');
  // Visor HTML
  await p.click('[data-html]');
  await p.waitForSelector('.visor-html iframe');
  const f = p.frameLocator('.visor-html iframe');
  ok((await f.locator('#t').textContent()) === 'Presentación de prueba', 'visor: muestra la presentación (no el código)');
  await f.locator('button').click();
  ok((await f.locator('#t').textContent()) === 'Funciona', 'visor: los botones de la presentación funcionan');
  ok((await p.locator('.visor-html iframe').getAttribute('sandbox')) === 'allow-scripts', 'visor: marco aislado (sin acceso a la sesión)');
  await p.screenshot({ path: '/tmp/visor.png' });
  await p.click('.visor-barra button');
  ok((await p.locator('.visor-html').count()) === 0, 'visor: se cierra');
  // Entrega
  await p.setInputFiles('.tarea input[type=file]', FOTO);
  await p.waitForSelector('.fotos img');
  await p.click('.entregar');
  await p.waitForSelector('.tarea-cab >> text=Entregada');
  await p.click('#btn-salir');
  // Docente: visar exige nota
  await entrar('docente@demo', 'Docente2027');
  await ir(p, 'materias'); await p.click('.curso >> nth=0');
  await p.click('text=Clase 1 · Oferta y demanda de la mandarina');
  await p.waitForSelector('.fila-entrega');
  ok(await p.isVisible('text=Lleva nota'), 'docente: la tarea avisa que lleva nota');
  await p.click('.fila-entrega:not([disabled])');
  await p.waitForSelector('.nota-visar');
  await p.click('text=Visar ✓');
  ok((await p.locator('.detalle .error').textContent()).includes('1 a 10'), 'docente: sin nota no deja visar');
  await p.fill('.nota-visar', '11'); await p.click('text=Visar ✓');
  ok(await p.isVisible('.detalle .error'), 'docente: nota fuera de rango no deja visar');
  await p.fill('.nota-visar', '8,5'); await p.click('text=Visar ✓');
  await p.waitForSelector('.fila-entrega >> text=Visada');
  await p.click('.fila-entrega:not([disabled])');
  ok(await p.isVisible('.detalle >> text=nota 8,5'), 'docente: el historial muestra la nota');
  await p.screenshot({ path: '/tmp/visar.png', fullPage: true });
  await p.click('#btn-salir');
  // Alumna: ve la nota en la tarea y en Mis notas de trabajo
  await entrar('203001', 'Mandarina27');
  await ir(p, 'notas'); await p.waitForSelector('#mi-progreso .resumen-notas');
  ok((await p.locator('.bloque-nota .titulo-nota b').first().textContent()) === '8,5', 'alumna: en Mi progreso ve su Carpeta (8,5) armada con la tarea');
  ok(await p.isHidden('.resumen-notas .mis-trabajos'), 'alumna: el detalle arranca cerrado (resumen)');
  await p.click('.resumen-notas .detalle-notas summary');
  ok(await p.isVisible('.resumen-notas .mis-trabajos >> text=Clase 1'), 'alumna: al desplegar ve cada nota con su clase');
  await p.screenshot({ path: '/tmp/mis_trabajos.png', fullPage: true });
  await ir(p, 'clases'); await p.click('#mis-clases .cuatri summary >> nth=0'); await p.click('#mis-clases .curso');
  await p.waitForSelector('.nota-trabajo');
  ok((await p.locator('.nota-trabajo').textContent()).includes('8,5'), 'alumna: ve la nota en la devolución');
} catch (e) { ok(false, 'excepción: ' + e.message.split('\n')[0]); }
for (const [c, n] of res) console.log((c ? 'OK    ' : 'FALLA ') + n);
console.log(`${res.filter((x) => x[0]).length}/${res.length} pruebas OK`); console.log(res.every((x) => x[0]) ? 'TODO OK' : 'HAY FALLAS');
console.log('Errores de pagina: ' + (errores.length ? errores.join(' | ') : 'ninguno'));
await b.close(); srv.kill();
