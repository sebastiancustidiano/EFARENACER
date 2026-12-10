// Recorre las pantallas en anchos de tablet y PC: nada se sale del costado y el contenido aprovecha el ancho.
// Uso: npx vite build --mode demo && node pruebas/probar_pc.mjs [carpeta para capturas] [tema: claro|oscuro]
import { ir } from './ir.mjs';
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const DIR = process.argv[2]; const TEMA = process.argv[3] ?? 'claro';
if (DIR) mkdirSync(DIR, { recursive: true });
const srv = spawn('python3', ['-m', 'http.server', '4186', '-d', 'dist-demo'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1200));
const b = await chromium.launch();
const fallas = [];
for (const ancho of [768, 1024, 1366, 1920]) {
  const ctx = await b.newContext({ viewport: { width: ancho, height: ancho > 1400 ? 1000 : 768 }, colorScheme: TEMA === 'oscuro' ? 'dark' : 'light' });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => fallas.push(`error JS: ${e.message}`));
  const revisar = async (nombre) => {
    await p.waitForTimeout(400);
    const r = await p.evaluate(() => {
      const W = document.documentElement.clientWidth; const m = document.querySelector('main').getBoundingClientRect();
      return { W, sw: document.documentElement.scrollWidth, main: Math.round(m.width) };
    });
    const minimo = Math.min(ancho - 20, 1100);
    const ok = r.sw <= r.W + 1 && r.main >= minimo;
    console.log(`${ok ? 'OK   ' : 'FALLA'} [${ancho}] ${nombre} · contenido ${r.main}px${r.sw > r.W + 1 ? ` · se sale: ${r.sw}` : ''}`);
    if (!ok) fallas.push(`${ancho} ${nombre}`);
    if (DIR) await p.screenshot({ path: `${DIR}/${ancho}_${nombre.replace(/\W+/g, '_')}.png`, fullPage: true });
  };
  const entrar = async (u, c) => { await p.waitForSelector('#f-ingreso'); await p.fill('#usuario', u); await p.fill('#clave', c); await p.click('text=Entrar'); };
  await p.goto('http://localhost:4186/');
  await p.waitForSelector('#f-ingreso'); await revisar('ingreso');
  await entrar('202801', 'Mandioca28');
  await ir(p, 'clases'); await p.waitForSelector('#mis-clases .cuatri'); await p.click('#mis-clases .cuatri summary >> nth=0'); await revisar('alumno mis clases');
  for (const v of ['encuentros', 'consultas', 'notas', 'datos']) { await p.click('[data-vista]:not([hidden]) .volver-inicio'); await ir(p, v); await revisar(`alumno ${v}`); }
  await p.click('#btn-inicio'); await p.waitForSelector('.accesos2'); await revisar('alumno inicio'); await ir(p, 'clases');
  await p.click('#mis-clases .curso >> nth=0'); await p.waitForSelector('.tarea'); await revisar('alumno clase');
  await p.click('#volver'); await p.waitForSelector('#mis-clases .cuatri');
  await p.waitForTimeout(1500); await p.click('#btn-salir'); // la demo falla si se sale mientras carga el inicio
  await entrar('docente@demo', 'Docente2027');
  await p.waitForSelector('.accesos2'); await revisar('docente inicio');
  await ir(p, 'calendario'); await p.waitForSelector('#calendario .encuentros li'); await revisar('docente calendario');
  await ir(p, 'prueba'); await revisar('docente modo prueba'); await ir(p, 'consultas'); await revisar('docente consultas por curso');
  await ir(p, 'materias'); await revisar('docente materias');
  await ir(p, 'materias'); await p.click('.curso >> nth=0'); await p.waitForSelector('.lista .curso'); await revisar('docente clases');
  await p.click('text=Clase 1 · Oferta y demanda de la mandarina'); await p.waitForSelector('.tarea'); await revisar('docente clase publicada');
  await p.click('#volver'); await p.click('text=Clase 2 · Controles de precios'); await p.waitForSelector('#programar'); await revisar('docente clase borrador');
  await p.click('#volver'); await p.click('#tab-alumnos'); await p.waitForSelector('.alumnos li');
  await p.click('[data-editar] >> nth=0'); await revisar('docente alumnos');
  await p.click('#tab-notas'); await p.waitForSelector('.planilla details'); await p.locator('.planilla summary').first().click(); await revisar('docente notas');
  await p.click('[data-vista=anual]'); await p.waitForSelector('.fila-anual'); await revisar('docente notas anual');
  await p.click('#tab-libro'); await p.waitForSelector('.grupo-libro'); await revisar('docente libro');
  await p.click('#tab-consultas'); await p.waitForSelector('#consultas .consulta'); await revisar('docente consultas');
  await p.click('#consultas .consulta >> nth=0'); await p.waitForSelector('.responder'); await revisar('docente chat');
  await ctx.close();
}
await b.close(); srv.kill();
console.log(fallas.length ? `\n${fallas.length} FALLAS:\n${fallas.join('\n')}` : '\nTODO OK');
process.exit(fallas.length ? 1 : 0);
