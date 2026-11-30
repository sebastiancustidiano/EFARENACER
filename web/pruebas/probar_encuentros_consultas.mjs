// Encuentros, desbloqueo programado y consultas al profe. Modo demo.
// Uso: npx vite build --mode demo && node pruebas/probar_encuentros_consultas.mjs
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
const srv = spawn('python3', ['-m', 'http.server', '4184', '-d', 'dist-demo'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1200));
const res = []; const errores = []; const ok = (c, n) => res.push([Boolean(c), n]);
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
p.on('pageerror', (e) => errores.push(e.message));
const entrar = async (u, c) => { await p.waitForSelector('#f-ingreso'); await p.fill('#usuario', u); await p.fill('#clave', c); await p.click('text=Entrar'); };
try {
  await p.goto('http://localhost:4184/');
  // ── Alumna ──
  await entrar('203001', 'Inicial23');
  await p.waitForSelector('#f-clave'); await p.fill('#nueva', 'Mandarina27'); await p.fill('#repetida', 'Mandarina27'); await p.click('text=Guardar clave');
  await p.waitForSelector('.proximo');
  ok((await p.textContent('.proximo')).includes('Próximo encuentro'), 'alumna: ve el próximo encuentro');
  await p.waitForSelector('#consultas .consulta');
  ok(await p.isVisible('#consultas >> text=Respuesta nueva'), 'alumna: ve que el profe le respondió');
  await p.screenshot({ path: '/tmp/c1_alumna_inicio.png', fullPage: true });
  await p.click('#consultas .consulta');
  await p.waitForSelector('.msj.otro');
  ok((await p.textContent('.msj.otro')).includes('equilibrio'), 'alumna: lee la respuesta del profe');
  await p.fill('.responder textarea', 'Gracias profe, ahora entendí.'); await p.click('.responder button');
  await p.waitForFunction(() => document.querySelectorAll('.msj').length === 3);
  ok(true, 'alumna: repregunta en el mismo hilo');
  await p.screenshot({ path: '/tmp/c2_hilo.png', fullPage: true });
  await p.click('#volver-consultas'); await p.waitForSelector('#nueva-consulta');
  ok(await p.isVisible('#consultas >> text=Esperando respuesta'), 'alumna: queda esperando respuesta');
  await p.click('#nueva-consulta');
  await p.fill('.nueva-consulta textarea', 'No sé cómo hacer el gráfico de la tarea.'); await p.click('.nueva-consulta button.btn');
  await p.waitForSelector('.hilo');
  ok(await p.isVisible('.hilo >> text=No sé cómo hacer el gráfico'), 'alumna: crea una consulta nueva');
  await p.click('#volver-consultas');
  await p.waitForFunction(() => document.querySelectorAll('#consultas .consulta').length === 2);
  // consulta desde la clase
  await p.waitForSelector('#mis-clases .cuatri'); await p.click('#mis-clases .cuatri summary >> nth=0'); await p.click('#mis-clases .curso');
  await p.waitForSelector('.duda'); await p.click('.duda summary');
  await p.waitForSelector('.nueva-consulta');
  ok(await p.isVisible('.nueva-consulta >> text=Clase 1'), 'alumna: consulta ligada a la clase');
  await p.fill('.nueva-consulta textarea', '¿El precio sostén es lo mismo que el mínimo?'); await p.click('.nueva-consulta button.btn');
  await p.waitForSelector('.duda .hilo');
  ok((await p.locator('.duda #volver-consultas').count()) === 0, 'alumna: dentro de la clase el hilo queda abierto');
  await p.click('#btn-salir');
  // ── Docente ──
  await entrar('docente@demo', 'Docente2027');
  await p.waitForSelector('[data-pend="1"]:not([hidden])');
  ok((await p.textContent('[data-pend="1"]')).includes('consultas'), 'docente: ve consultas pendientes en el curso');
  await p.waitForSelector('#calendario .encuentros li');
  const n0 = await p.locator('#calendario .encuentros li').count();
  await p.fill('#nuevo-encuentro input', new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10)); await p.click('#nuevo-encuentro button');
  await p.waitForFunction((n) => document.querySelectorAll('#calendario .encuentros li').length === n + 1, n0);
  ok(true, 'docente: agrega un encuentro al calendario');
  await p.screenshot({ path: '/tmp/c3_docente_inicio.png', fullPage: true });
  await p.click('.curso >> nth=0');
  await p.waitForSelector('#tab-consultas');
  await p.waitForSelector('[data-globo]:not([hidden])');
  ok(Number(await p.textContent('[data-globo]')) === 4, 'docente: la pestaña muestra 4 consultas pendientes');
  await p.click('#tab-consultas');
  await p.waitForSelector('#consultas .consulta');
  await p.click('#consultas .consulta >> text=No puedo subir la foto');
  await p.waitForSelector('.responder');
  await p.fill('.responder textarea', 'Probá desde la cámara y no desde la galería.'); await p.click('.responder button');
  await p.waitForFunction(() => document.querySelectorAll('.msj').length === 2);
  await p.waitForFunction(() => document.querySelector('[data-globo]')?.textContent === '3');
  ok(true, 'docente: responde y baja el contador a 3');
  await p.screenshot({ path: '/tmp/c4_docente_hilo.png', fullPage: true });
  // programar clase 2 (borrador)
  await p.click('#tab-clases'); await p.waitForSelector('text=Clase 2 · Controles de precios');
  await p.click('text=Clase 2 · Controles de precios');
  await p.waitForSelector('#programar');
  await p.click('#programar button');
  await p.waitForSelector('.estado-clase.prog');
  ok((await p.textContent('.estado-clase')).includes('se abre sola'), 'docente: programa la clase para el encuentro');
  await p.waitForSelector('[data-vence]');
  await p.click('[data-vence]:not([data-vence=""])');
  await p.waitForSelector('.tarea >> text=Vence el');
  ok(true, 'docente: la tarea vence el próximo encuentro');
  await p.screenshot({ path: '/tmp/c5_programada.png', fullPage: true });
  await p.click('#volver'); await p.waitForSelector('text=Clase 2 · Controles de precios');
  ok(await p.isVisible('.chip.info >> text=Se abre el'), 'docente: la lista muestra cuándo se abre');
  // reprogramar a otro encuentro
  await p.click('text=Clase 2 · Controles de precios'); await p.waitForSelector('#programar');
  ok((await p.textContent('#programar')).includes('Pasarla a otro encuentro'), 'docente: una clase programada se puede pasar a otro encuentro');
  const opciones = await p.locator('#programar option').evaluateAll((os) => os.map((o) => o.value));
  await p.selectOption('#programar select', opciones[1]); await p.click('#programar button');
  await p.waitForFunction((f) => document.querySelector('.volanta')?.textContent && document.querySelector('#programar select')?.value === f, opciones[1]);
  ok(true, 'docente: la reprograma');
  // corregir la fecha de una clase publicada
  await p.click('#volver'); await p.waitForSelector('text=Clase 1 · Oferta y demanda de la mandarina');
  await p.click('text=Clase 1 · Oferta y demanda de la mandarina'); await p.waitForSelector('#fecha-clase');
  await p.fill('#fecha-clase input', '2027-03-16'); await p.click('#fecha-clase button');
  await p.waitForSelector('.volanta >> text=16 mar');
  ok(true, 'docente: corrige la fecha de una clase publicada');
  // mover el encuentro donde quedó programada la clase 2
  await p.click('#volver'); await p.waitForSelector('#tab-clases'); await p.click('#volver');
  await p.waitForSelector('#calendario .encuentros li');
  const li = p.locator(`#calendario li[data-fecha="${opciones[1]}"]`);
  await li.locator('[data-mover]').click();
  await p.fill(`#calendario li form input`, '2027-11-15'); await p.click('#calendario li form >> text=Guardar');
  await p.waitForSelector('#calendario .ok-texto');
  ok((await p.textContent('#calendario .ok-texto')).includes('1 clase programada'), 'docente: cambiar la fecha del encuentro arrastra la clase programada');
  await p.screenshot({ path: '/tmp/c6_calendario.png', fullPage: true });
} catch (e) { res.push([false, 'excepción: ' + e.message.split('\n')[0]]); await p.screenshot({ path: '/tmp/c_error.png', fullPage: true }); }
await b.close(); srv.kill();
for (const [c, n] of res) console.log(c ? 'OK   ' : 'FALLA', n);
console.log(`${res.filter((r) => r[0]).length}/${res.length} pruebas OK`); console.log('Errores de pagina:', errores.length ? errores : 'ninguno');
process.exit(res.every((r) => r[0]) && !errores.length ? 0 : 1);
