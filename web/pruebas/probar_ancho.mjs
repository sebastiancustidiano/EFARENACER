// Recorre las pantallas en anchos de celular y reporta lo que se sale del costado.
// Uso: npx vite build --mode demo && node pruebas/probar_ancho.mjs [ancho]
import { ir } from './ir.mjs';
import { chromium, devices } from 'playwright';
import { spawn } from 'node:child_process';
const ANCHOS = process.argv[2] ? [Number(process.argv[2])] : [360, 390];
const srv = spawn('python3', ['-m', 'http.server', '4185', '-d', 'dist-demo'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1200));
const b = await chromium.launch();
const fallas = [];
async function revisar(p, nombre, ancho) {
  await p.waitForTimeout(400);
  const r = await p.evaluate(() => {
    const W = document.documentElement.clientWidth;
    const malos = [];
    for (const el of document.querySelectorAll('body *')) {
      const x = el.getBoundingClientRect();
      if (x.width && x.right > W + 1 && getComputedStyle(el).position !== 'fixed') {
        const id = el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : '');
        malos.push(`${id} (${Math.round(x.right - W)}px de más)`);
      }
    }
    return { sw: document.documentElement.scrollWidth, W, malos: [...new Set(malos)].slice(0, 8) };
  });
  const ok = r.sw <= r.W + 1;
  console.log(`${ok ? 'OK   ' : 'FALLA'} [${ancho}] ${nombre}${ok ? '' : ` → ancho ${r.sw} > ${r.W}: ${r.malos.join(' | ')}`}`);
  if (!ok) { fallas.push(nombre); await p.screenshot({ path: `/tmp/ancho_${ancho}_${nombre.replace(/\W+/g, '_')}.png`, fullPage: true }); }
}
for (const ancho of ANCHOS) {
  const ctx = await b.newContext({ viewport: { width: ancho, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: devices['Pixel 5'].userAgent });
  const p = await ctx.newPage();
  const entrar = async (u, c) => { await p.waitForSelector('#f-ingreso'); await p.fill('#usuario', u); await p.fill('#clave', c); await p.click('text=Entrar'); };
  await p.goto('http://localhost:4185/');
  await revisar(p, 'ingreso', ancho);
  await entrar('202801', 'Mandioca28');
  await ir(p, 'clases'); await p.waitForSelector('#mis-clases .cuatri'); await p.click('#mis-clases .cuatri summary >> nth=0'); 
  await revisar(p, 'alumno mis clases', ancho);
  for (const v of ['encuentros', 'consultas', 'notas', 'datos']) { await ir(p, v); await revisar(p, `alumno ${v}`, ancho); }
  await p.click('#btn-inicio'); await p.waitForSelector('.accesos2'); await revisar(p, 'alumno inicio', ancho); await ir(p, 'clases');
  await p.click('#mis-clases .curso >> nth=0'); await p.waitForSelector('.tarea');
  await revisar(p, 'alumno clase', ancho);
  await p.click('.duda summary'); await p.waitForSelector('.nueva-consulta');
  await revisar(p, 'alumno consulta desde clase', ancho);
  await p.click('#volver'); await p.waitForSelector('#mis-clases .cuatri');
  await p.waitForTimeout(1500); await p.click('#btn-salir');
  await entrar('docente@demo', 'Docente2027');
  await ir(p, 'calendario');
  await p.waitForSelector('#calendario .encuentros li');
  await revisar(p, 'docente calendario', ancho);
  await p.click('#calendario [data-mover]'); await revisar(p, 'docente cambiar fecha encuentro', ancho);
  await p.locator('#calendario [data-cancelar]').click({ force: true });
  await ir(p, 'materias'); await p.click('.curso >> nth=0'); await p.waitForSelector('#tab-consultas');
  await p.waitForSelector('.lista .curso');
  await revisar(p, 'docente clases', ancho);
  await p.click('text=Clase 1 · Oferta y demanda de la mandarina'); await p.waitForSelector('.tarea');
  await revisar(p, 'docente clase publicada', ancho);
  await p.click('#volver'); await p.waitForSelector('text=Clase 2'); await p.click('text=Clase 2 · Controles de precios'); await p.waitForSelector('#programar');
  await revisar(p, 'docente clase borrador', ancho);
  await p.click('#programar button'); await p.waitForSelector('.estado-clase.prog');
  await revisar(p, 'docente clase programada', ancho);
  await p.click('#volver'); await p.waitForSelector('#tab-alumnos'); await p.click('#tab-alumnos'); await p.waitForTimeout(800);
  await revisar(p, 'docente alumnos', ancho);
  await p.click('#tab-notas'); await p.waitForSelector('.planilla details');
  await p.locator('.planilla summary').first().click();
  await revisar(p, 'docente notas', ancho);
  await p.click('[data-vista=anual]'); await p.waitForTimeout(800);
  await revisar(p, 'docente notas anual', ancho);
  await p.click('#tab-consultas'); await p.waitForSelector('#consultas .consulta');
  await revisar(p, 'docente consultas', ancho);
  await p.click('#consultas .consulta'); await p.waitForSelector('.responder');
  await revisar(p, 'docente hilo', ancho);
  await ctx.close();
}
await b.close(); srv.kill();
console.log(fallas.length ? `\n${fallas.length} pantallas se salen del ancho` : '\nTODO OK');
