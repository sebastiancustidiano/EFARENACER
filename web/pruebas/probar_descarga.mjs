// 016 + 1/12: el material PDF se abre en el visor del aula (con botón Descargar nativo), sin abrir pestañas. Modo demo.
// Necesita dist-demo/prueba.pdf (se genera solo si falta).
// Uso: npx vite build --mode demo && node pruebas/probar_descarga.mjs
import { ir } from './ir.mjs';
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
if (!existsSync('dist-demo/prueba.pdf')) writeFileSync('dist-demo/prueba.pdf', '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');
const srv = spawn('python3', ['-m', 'http.server', '4185', '-d', 'dist-demo'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1200));
const res = []; const errores = []; const ok = (c, n) => res.push([Boolean(c), n]);
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
const p = await ctx.newPage();
p.on('pageerror', (e) => errores.push(e.message));
let pestañas = 0; ctx.on('page', () => pestañas++);
const entrar = async (u, c) => { await p.waitForSelector('#f-ingreso'); await p.fill('#usuario', u); await p.fill('#clave', c); await p.click('text=Entrar'); };
try {
  await p.goto('http://localhost:4185/');
  await entrar('203001', 'Inicial23');
  await p.waitForSelector('#f-clave'); await p.fill('#nueva', 'Mandarina27'); await p.fill('#repetida', 'Mandarina27'); await p.click('text=Guardar clave');
  await ir(p, 'clases'); await p.waitForSelector('#mis-clases .cuatri'); await p.click('#mis-clases .cuatri summary >> nth=0'); await p.click('#mis-clases .curso');
  await p.waitForSelector('[data-archivo]');
  for (const vez of [1, 2]) {
    await p.click('[data-archivo]'); await p.waitForSelector('.visor-pdf canvas', { timeout: 20000 });
    const href = await p.locator('.visor-pdf a').getAttribute('href');
    ok(/download=Apunte/.test(href), `toque ${vez}: el PDF se ve en el aula y Descargar trae el nombre (${decodeURIComponent(href)})`);
    await p.click('.visor-pdf button');
  }
  // Alumna sube foto y entrega; la foto se ve dentro del aula
  await p.setInputFiles('.tarea input[type=file]', new URL('./foto_carpeta_prueba.jpg', import.meta.url).pathname);
  await p.waitForSelector('.fotos img');
  await p.click('[data-ver-foto]'); await p.waitForSelector('.visor-foto img');
  ok(await p.isVisible('.visor-foto'), 'alumna: la foto se abre dentro del aula'); await p.click('.visor-foto button');
  await p.click('.entregar'); await p.waitForSelector('.tarea-cab >> text=Entregada');
  await p.click('#btn-salir');
  // Docente: material y fotos
  await entrar('docente@demo', 'Docente2027');
  await p.waitForSelector('text=Hola, Sebastián'); await ir(p, 'materias'); await p.click('.curso >> nth=0');
  await p.click('text=Clase 1 · Oferta y demanda de la mandarina');
  await p.waitForSelector('[data-archivo]');
  for (const [i, nombre] of [[0, 'Apunte'], [1, 'Guia'], [0, 'Apunte']]) {
    await p.locator('[data-archivo]').nth(i).click(); await p.waitForSelector('.visor-pdf canvas', { timeout: 20000 });
    const href = await p.locator('.visor-pdf a').getAttribute('href');
    ok(href.includes('download=' + nombre), `docente: abre ${nombre} en el visor (${decodeURIComponent(href)})`);
    await p.click('.visor-pdf button');
  }
  await p.click('.fila-entrega:not([disabled])'); await p.waitForSelector('.detalle .fotos img');
  for (const vez of [1, 2]) {
    await p.click('.detalle [data-ver-foto]'); await p.waitForSelector('.visor-foto img');
    ok(await p.locator('.visor-foto img').evaluate((i) => i.complete && i.naturalWidth > 0), `docente: toque ${vez}, la foto se ve dentro del aula`);
    await p.click('.visor-foto button');
  }
  ok(pestañas === 0, 'no abre pestañas nuevas');
} catch (e) { errores.push(e.message); }
await b.close(); srv.kill();
for (const [c, n] of res) console.log(c ? 'OK ' : 'MAL', n);
console.log(errores.length ? 'errores: ' + errores.join(' | ') : 'sin errores', `${res.filter((r) => r[0]).length}/${res.length}`);
