// Chatbot del aula (sin IA): árbol de opciones con datos del alumno; guía para el docente. Modo demo.
// Uso: npx vite build --mode demo && node pruebas/probar_chatbot.mjs
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
const srv = spawn('python3', ['-m', 'http.server', '4185', '-d', 'dist-demo'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1200));
const res = []; const errores = []; const ok = (c, n) => res.push([Boolean(c), n]);
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2 })).newPage();
p.on('pageerror', (e) => errores.push(e.message));
const entrar = async (u, c) => { await p.waitForSelector('#f-ingreso'); await p.fill('#usuario', u); await p.fill('#clave', c); await p.click('text=Entrar'); };
const burbuja = () => p.locator('.chat-burbuja').textContent();
const op = (t) => p.click(`.chat-op:has-text("${t}")`);
try {
  await p.goto('http://localhost:4185/');
  ok((await p.locator('#chat-boton').count()) === 0, 'sin sesión no hay chatbot');
  await entrar('203001', 'Inicial23');
  await p.waitForSelector('#f-clave');
  ok((await p.locator('#chat-boton').count()) === 0, 'durante el cambio de clave obligatorio no hay chatbot');
  await p.fill('#nueva', 'Mandarina27'); await p.fill('#repetida', 'Mandarina27'); await p.click('text=Guardar clave');
  await p.waitForSelector('#mis-clases .cuatri');
  await p.click('#chat-boton');
  await p.waitForSelector('.chat-op');
  ok((await burbuja()).includes('para hacer'), 'inicio: avisa cuántas cosas tiene para hacer');
  await p.screenshot({ path: '/tmp/chat_inicio.png' });
  await op('¿Qué me falta entregar?');
  await p.waitForSelector('.chat-lista');
  const t = await burbuja();
  ok(t.includes('Tarea para la carpeta') && t.includes('Práctica sin hacer'), 'faltan: lista la tarea y la práctica pendientes');
  await p.screenshot({ path: '/tmp/chat_faltan.png' });
  await op('Abrir la clase 1');
  await p.waitForSelector('.clase h1');
  ok((await p.locator('.clase h1').textContent()).includes('Oferta y demanda'), 'faltan: "Abrir la clase" abre la clase');
  ok(await p.isHidden('#chat-panel'), 'al abrir la clase el panel se cierra');
  await p.click('#chat-boton'); await p.waitForSelector('.chat-op');
  await op('¿El profe me respondió?'); await p.waitForSelector('.chat-op:has-text("consulta")');
  ok((await burbuja()).length > 10, 'consultas: responde');
  await p.click('.chat-nav [data-n=inicio]'); await p.waitForSelector('.chat-op:has-text("Buscar")');
  await op('Buscar una clase'); await p.waitForSelector('.chat-buscar');
  await p.fill('.chat-buscar', 'zzz'); ok((await p.locator('.chat-op-clase:visible').count()) === 0, 'buscar: filtra (sin coincidencias)');
  await p.fill('.chat-buscar', 'mandarina'); ok((await p.locator('.chat-op-clase:visible').count()) === 1, 'buscar: encuentra por tema');
  await p.click('.chat-nav [data-n=volver]'); await p.waitForSelector('.chat-op:has-text("Cómo hago")');
  await op('Cómo hago'); await op('Me faltó una clase');
  ok((await burbuja()).includes('fuera de término'), 'ayuda: me faltó una clase');
  await p.click('.chat-nav [data-n=volver]'); await op('Mi clave'); await op('Cambiar mi clave ahora');
  await p.waitForSelector('#f-clave'); ok(true, 'ayuda: lleva a cambiar la clave');
  const ancho = await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  ok(ancho, 'nada se sale del ancho a 360 px');
  // Esconder y volver a llamar desde el logo
  await p.click('.chat-nav [data-n=inicio]').catch(() => {});
  if (await p.isVisible('#chat-panel')) await p.click('.chat-cerrar');
  await p.click('text=Volver'); await p.waitForSelector('#mis-clases');
  await p.click('#chat-ocultar');
  ok(await p.isHidden('#chat-lanzador') && await p.isVisible('#chat-aviso'), 'la ✕ esconde a Irũ y avisa cómo volver a llamarlo');
  await p.waitForTimeout(1500); await p.click('#btn-salir');
  await entrar('203001', 'Mandarina27'); await p.waitForSelector('#mis-clases .cuatri');
  ok(await p.isHidden('#chat-lanzador'), 'sigue escondido al volver a entrar (queda guardado en el celular)');
  await p.click('.barra .marca');
  ok(await p.isVisible('#chat-boton'), 'tocar el logo de la EFA lo vuelve a mostrar');
  await p.click('.barra .marca'); await p.waitForSelector('.chat-op');
  ok(await p.isVisible('#chat-panel'), 'con Irũ visible, el logo abre el chat');
  await p.click('.chat-cerrar');
  await p.waitForTimeout(1500); // la demo falla si se sale mientras el inicio sigue cargando (en la base real no pasa)
  await p.click('#btn-salir');
  ok((await p.locator('#chat-boton').count()) === 0, 'al salir desaparece el chatbot');
  // Alumno con tarea visada
  await entrar('202801', 'Mandioca28'); await p.waitForSelector('#mis-clases');
  await p.click('#chat-boton'); await p.waitForSelector('.chat-op');
  await op('¿Qué ya entregué?'); await p.waitForSelector('.chat-lista');
  ok((await burbuja()).includes('visada'), 'entregas: muestra la tarea visada');
  await p.click('.chat-nav [data-n=inicio]'); await op('¿Qué nota tengo?'); await p.waitForSelector('.chat-burbuja p');
  ok((await burbuja()).length > 10, 'notas: responde');
  await p.click('.chat-nav [data-n=inicio]'); await op('¿Cuándo vuelvo'); await p.waitForSelector('.chat-burbuja p');
  ok((await burbuja()).includes('Próximo encuentro'), 'encuentro: dice cuándo es el próximo');
  await p.click('.chat-cerrar'); await p.click('#btn-salir');
  // Docente
  await entrar('docente@demo', 'Docente2027'); await p.waitForSelector('text=Hola, Sebastián');
  await p.click('#chat-boton'); await p.waitForSelector('.chat-op');
  ok((await burbuja()).includes('profe'), 'docente: ve la guía rápida');
  await op('Visar tareas'); ok((await burbuja()).includes('Visar'), 'docente: explica cómo visar con nota');
} catch (e) { ok(false, 'excepción: ' + e.message.split('\n')[0]); }
for (const [c, n] of res) console.log((c ? 'OK    ' : 'FALLA ') + n);
console.log(`${res.filter((x) => x[0]).length}/${res.length} pruebas OK`); console.log(res.every((x) => x[0]) ? 'TODO OK' : 'HAY FALLAS');
console.log('Errores de pagina: ' + (errores.length ? errores.join(' | ') : 'ninguno'));
await b.close(); srv.kill();
