// Flujo completo de la Etapa 2a en el MODO DEMOSTRACIÓN (sin base): alumno entrega con foto, docente corrige y publica.
// Uso: npx vite build --mode demo && node pruebas/probar_demo_2a.mjs
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const CAPTURAS = new URL('./capturas/', import.meta.url).pathname; mkdirSync(CAPTURAS, { recursive: true });
const FOTO = new URL('./foto_carpeta_prueba.jpg', import.meta.url).pathname;
const srv = spawn('python3', ['-m', 'http.server', '4181', '-d', 'dist-demo'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1200));
const resultados = []; const errores = [];
const ok = (c, n) => resultados.push([Boolean(c), n]);
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
p.on('pageerror', (e) => errores.push(e.message));
const entrar = async (u, c) => { await p.waitForSelector('#f-ingreso'); await p.fill('#usuario', u); await p.fill('#clave', c); await p.click('text=Entrar'); };
try {
  await p.goto('http://localhost:4181/');
  // Alumna: primer ingreso y clases
  await entrar('203001', 'Inicial23');
  await p.waitForSelector('#f-clave'); await p.fill('#nueva', 'Mandarina27'); await p.fill('#repetida', 'Mandarina27'); await p.click('text=Guardar clave');
  await p.waitForSelector('text=Clase 1 · Oferta y demanda de la mandarina');
  ok((await p.locator('#mis-clases .curso').count()) === 1, 'alumna: ve solo la clase publicada');
  ok(await p.isVisible('.mi-foto .avatar.ini'), 'alumna: sin foto muestra sus iniciales');
  await p.setInputFiles('.mi-foto input[type=file]', FOTO);
  await p.waitForSelector('.mi-foto img.avatar');
  ok(await p.isVisible('text=Quitar'), 'alumna: sube su foto de perfil');
  ok(await p.isVisible('#mis-clases >> text=Pendiente'), 'alumna: la tarea figura Pendiente');
  await p.screenshot({ path: CAPTURAS + '11_alumna_clases.png', fullPage: true });
  await p.click('#mis-clases .curso');
  await p.waitForSelector('text=Tarea para la carpeta');
  ok(await p.isVisible('text=Apunte · Oferta y demanda'), 'alumna: ve el apunte');
  ok((await p.locator('text=Guía docente').count()) === 0, 'alumna: no ve la guía docente');
  ok(await p.isDisabled('.entregar'), 'alumna: no puede entregar sin foto');
  await p.screenshot({ path: CAPTURAS + '12_clase_alumna.png', fullPage: true });
  await p.setInputFiles('.tarea input[type=file]', FOTO);
  await p.waitForSelector('.fotos img');
  ok(await p.isVisible('text=(1/3)'), 'alumna: subió una foto (1/3)');
  ok(await p.isEnabled('.entregar'), 'alumna: con foto puede entregar');
  await p.fill('.tarea textarea', 'Hice el gráfico con regla');
  await p.screenshot({ path: CAPTURAS + '13_foto_subida.png', fullPage: true });
  await p.click('.entregar');
  await p.waitForSelector('.tarea-cab >> text=Entregada');
  ok((await p.locator('.tarea input[type=file]').count()) === 0, 'alumna: entregada ya no deja subir fotos');
  await p.click('#btn-salir');
  // Docente
  await entrar('docente@demo', 'Docente2027');
  await p.waitForSelector('text=Hola, Sebastián');
  await p.click('.curso >> nth=0');
  await p.waitForSelector('text=Clase 1 · Oferta y demanda de la mandarina');
  ok(await p.isVisible('text=1 para corregir'), 'docente: ve que hay 1 entrega para corregir');
  ok(await p.isVisible('text=Borrador'), 'docente: ve la clase 2 en borrador');
  await p.screenshot({ path: CAPTURAS + '14_docente_clases.png', fullPage: true });
  await p.click('#tab-alumnos');
  await p.waitForSelector('.alumnos li');
  ok((await p.locator('.alumnos img.avatar').count()) === 1, 'docente: ve la foto de la alumna en la lista');
  await p.screenshot({ path: CAPTURAS + '17_docente_fotos.png', fullPage: true });
  await p.click('#tab-clases');
  await p.click('text=Clase 1 · Oferta y demanda de la mandarina');
  await p.waitForSelector('.fila-entrega');
  ok((await p.locator('.fila-entrega img.avatar').count()) === 1, 'docente: ve la foto en las entregas');
  ok(await p.isVisible('text=Guía docente · Clase 1'), 'docente: ve la guía docente');
  await p.click('.fila-entrega:not([disabled])');
  await p.waitForSelector('.detalle .fotos img');
  ok(await p.isVisible('text=Hice el gráfico con regla'), 'docente: ve el comentario de la alumna');
  await p.fill('.detalle textarea', 'Falta marcar el equilibrio');
  await p.screenshot({ path: CAPTURAS + '15_docente_corrige.png', fullPage: true });
  await p.click('text=Pedir que rehaga');
  await p.waitForSelector('.fila-entrega >> text=Para rehacer');
  ok(true, 'docente: pide rehacer');
  await p.click('text=Volver a las clases');
  await p.click('text=Clase 2 · Controles de precios');
  await p.click('#publicar');
  await p.waitForSelector('text=✓ Publicada');
  ok(true, 'docente: publica la clase 2');
  await p.click('#btn-salir');
  // Alumna ve la devolución y la clase nueva
  await entrar('203001', 'Mandarina27');
  await p.waitForSelector('#mis-clases .curso >> nth=1');
  ok((await p.locator('#mis-clases .curso').count()) === 2, 'alumna: ve la clase recién publicada');
  await p.click('text=Clase 1 · Oferta y demanda de la mandarina');
  await p.waitForSelector('text=El profe te pide que lo rehagas');
  ok(await p.isVisible('text=Falta marcar el equilibrio'), 'alumna: ve el comentario del profe');
  ok((await p.locator('.tarea input[type=file]').count()) === 1, 'alumna: puede volver a subir fotos para rehacer');
  await p.screenshot({ path: CAPTURAS + '16_alumna_rehacer.png', fullPage: true });
} catch (e) { ok(false, 'excepción: ' + e.message.split('\n')[0]); }
finally { await b.close(); srv.kill(); }
for (const [c, n] of resultados) console.log(c ? 'OK   ' : 'FALLA', n);
const f = resultados.filter(([c]) => !c).length;
console.log(`\n${resultados.length - f}/${resultados.length} pruebas OK`); console.log(f ? 'HAY FALLAS' : 'TODO OK');
console.log('Errores de pagina:', errores.length ? errores.join(' | ') : 'ninguno');
process.exit(f || errores.length ? 1 : 0);
