// 018: material de tipo Video (link de YouTube): el docente lo agrega y el alumno lo ve en el visor del aula. Modo demo.
// Uso: npx vite build --mode demo && node pruebas/probar_video.mjs
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
const srv = spawn('python3', ['-m', 'http.server', '4186', '-d', 'dist-demo'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1200));
const res = []; const errores = []; const ok = (c, n) => res.push([Boolean(c), n]);
const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
p.on('pageerror', (e) => errores.push(e.message));
await p.route(/youtube/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>video</p>' }));
const entrar = async (u, c) => { await p.waitForSelector('#f-ingreso'); await p.fill('#usuario', u); await p.fill('#clave', c); await p.click('text=Entrar'); };
try {
  await p.goto('http://localhost:4186/');
  await entrar('docente@demo', 'Docente2027');
  await p.waitForSelector('.curso'); await p.click('.curso >> nth=0');
  await p.click('text=Clase 1 · Oferta y demanda de la mandarina');
  await p.waitForSelector('#tipo');
  ok(await p.isHidden('#form-video'), 'docente: el formulario de video arranca oculto');
  await p.selectOption('#tipo', 'video');
  ok(await p.isVisible('#form-video') && await p.isHidden('#subir-archivo'), 'docente: al elegir Video aparece el campo del link');
  await p.fill('#url-video', 'https://www.google.com/algo');
  await p.click('text=Agregar video');
  ok((await p.locator('#err').textContent()).includes('YouTube'), 'docente: rechaza un link que no es de YouTube');
  await p.fill('#url-video', 'https://youtu.be/dQw4w9WgXcQ?si=abc');
  await p.fill('#titulo-video', 'Introducción a la clase 1');
  await p.click('text=Agregar video');
  await p.waitForSelector('.botones-mat a.mat-video');
  ok(await p.isVisible('.botones-mat a.mat-video >> text=Video'), 'docente: aparece el botón Video en el material');
  const orden = await p.locator('.botones-mat a strong').allTextContents();
  ok(orden.indexOf('Video') > orden.indexOf('Presentación'), 'docente: Video va después de Presentación');
  await p.click('.botones-mat a.mat-video');
  await p.waitForSelector('.visor-video iframe');
  ok((await p.locator('.visor-video iframe').getAttribute('src')).startsWith('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'), 'visor: embebe el video correcto');
  ok((await p.locator('.visor-barra strong').textContent()) === 'Introducción a la clase 1', 'visor: muestra el título');
  await p.screenshot({ path: '/tmp/video_docente.png' });
  await p.click('.visor-barra button');
  ok((await p.locator('.visor-video').count()) === 0, 'visor: se cierra');
  await p.screenshot({ path: '/tmp/material_docente.png', fullPage: true });
  await p.click('#btn-salir');
  // Alumna
  await entrar('203001', 'Inicial23');
  await p.waitForSelector('#f-clave'); await p.fill('#nueva', 'Mandarina27'); await p.fill('#repetida', 'Mandarina27'); await p.click('text=Guardar clave');
  await p.waitForSelector('#mis-clases .cuatri'); await p.click('#mis-clases .cuatri summary >> nth=0'); await p.click('#mis-clases .curso');
  await p.waitForSelector('.botones-mat');
  ok(await p.isVisible('.botones-mat a.mat-video'), 'alumna: ve el botón Video');
  await p.screenshot({ path: '/tmp/material_alumna.png' });
  await p.click('.botones-mat a.mat-video');
  await p.waitForSelector('.visor-video iframe');
  ok(true, 'alumna: el video se abre dentro del aula');
  await p.screenshot({ path: '/tmp/video_alumna.png' });
} catch (e) { ok(false, 'excepción: ' + e.message.split('\n')[0]); }
for (const [c, n] of res) console.log(c ? 'ok   ' : 'FALLA', n);
console.log(`${res.filter((x) => x[0]).length}/${res.length} pruebas OK`);
console.log(res.every((x) => x[0]) ? 'TODO OK' : 'HAY FALLAS');
console.log('Errores de pagina:', errores.length ? errores.join(' | ') : 'ninguno');
await b.close(); srv.kill();
